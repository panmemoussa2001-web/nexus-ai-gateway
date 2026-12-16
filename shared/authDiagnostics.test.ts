import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker';
import type { D1Database, D1PreparedStatement } from './edgeHandler';
import { NodeSqliteAdapter } from '../server/sqliteStore';
import {
  createTransactionalEmailHooks,
  probeEmailProvider,
  resolveEmailReadiness,
} from '../server/emailService';
import {
  createTransactionalSmsHooks,
  probeSmsProvider,
  resolveSmsReadinessDetails,
} from './smsService';
import { NexusAuthService } from './authCore';
import { NexusControlCenterService } from './controlCenterService';

const TEST_SECRET = 'nexus-auth-diagnostics-test-secret-32-chars-ok';

function createD1MemoryShim(): { d1: D1Database; rawDb: DatabaseSync } {
  const rawDb = new DatabaseSync(':memory:');
  rawDb.exec('PRAGMA foreign_keys = ON;');
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    rawDb.exec(sql);
  }

  const d1: D1Database = {
    prepare(query: string): D1PreparedStatement {
      let boundValues: unknown[] = [];
      const stmtApi: D1PreparedStatement = {
        bind(...values: unknown[]): D1PreparedStatement {
          for (const val of values) {
            if (val === undefined) {
              throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported for value");
            }
          }
          boundValues = values;
          return stmtApi;
        },
        async first<T = Record<string, unknown>>(): Promise<T | null> {
          const stmt = rawDb.prepare(query);
          const row = stmt.get(...(boundValues as never[])) as T | undefined;
          return row ?? null;
        },
        async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
          const stmt = rawDb.prepare(query);
          const rows = stmt.all(...(boundValues as never[])) as T[];
          return { results: rows };
        },
        async run(): Promise<{ meta?: { changes?: number } }> {
          const stmt = rawDb.prepare(query);
          const result = stmt.run(...(boundValues as never[]));
          return { meta: { changes: Number(result.changes ?? 0) } };
        },
      };
      return stmtApi;
    },
  };

  return { d1, rawDb };
}

test('Resend email readiness, sandbox warning, live domain probe (200/403/restricted/network), and key redaction', async () => {
  const unconfigured = resolveEmailReadiness({});
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.provider, 'none');
  assert.equal(unconfigured.mailFromConfigured, false);

  const sandboxConfigured = resolveEmailReadiness({ resendApiKey: 're_secret_test_123456' });
  assert.equal(sandboxConfigured.configured, true);
  assert.equal(sandboxConfigured.provider, 'resend');
  assert.equal(sandboxConfigured.usingSandboxSender, true);
  assert.ok(sandboxConfigured.warning?.includes('onboarding@resend.dev'));

  const prodConfigured = resolveEmailReadiness({
    resendApiKey: 're_secret_test_123456',
    mailFrom: 'NEXUS AI GATEWAY <security@nexus-corp.sn>',
  });
  assert.equal(prodConfigured.usingSandboxSender, false);
  assert.equal(prodConfigured.senderDomain, 'nexus-corp.sn');

  // 1. Live probe HTTP 200 with verified domain matching MAIL_FROM
  const probeOk = await probeEmailProvider(
    {
      resendApiKey: 're_secret_test_123456',
      mailFrom: 'NEXUS AI GATEWAY <security@nexus-corp.sn>',
    },
    async () =>
      new Response(
        JSON.stringify({ data: [{ name: 'nexus-corp.sn', status: 'verified' }] }),
        { status: 200 }
      )
  );
  assert.equal(probeOk.status, 'operational');
  assert.equal(probeOk.senderDomainMatched, true);

  // 2. Live probe HTTP 401 invalid API key -> status 'error' & key never leaked
  const secretKey = 're_live_super_secret_key_999';
  const probeInvalid = await probeEmailProvider(
    { resendApiKey: secretKey, mailFrom: 'NEXUS <sec@nexus-corp.sn>' },
    async () =>
      new Response(
        JSON.stringify({ message: `API key ${secretKey} is invalid`, name: 'validation_error' }),
        { status: 401 }
      )
  );
  assert.equal(probeInvalid.status, 'error');
  assert.equal(probeInvalid.detail.includes(secretKey), false);
  assert.ok(probeInvalid.detail.includes('[REDACTED]'));

  // 3. Resend sending-only API key -> operational without false positive error
  const probeSendOnly = await probeEmailProvider(
    { resendApiKey: secretKey, mailFrom: 'NEXUS <sec@nexus-corp.sn>' },
    async () =>
      new Response(
        JSON.stringify({ message: 'This API key is restricted to only send emails', name: 'restricted_api_key' }),
        { status: 401 }
      )
  );
  assert.equal(probeSendOnly.status, 'operational');

  // 4. Failed Resend email send preserves channel='resend' and delivered=false
  const hooks = createTransactionalEmailHooks(
    { resendApiKey: secretKey, mailFrom: 'NEXUS <sec@nexus-corp.sn>' },
    async () =>
      new Response(
        JSON.stringify({ message: 'You can only send testing emails to your own email address.' }),
        { status: 403 }
      )
  );
  const sendRes = await hooks.sendVerificationEmail!({
    to: 'client@corp.sn',
    fullName: 'Awa Diop',
    code: '123456',
    expiresMinutes: 30,
  });
  assert.equal(sendRes.delivered, false);
  assert.equal(sendRes.channel, 'resend');
  assert.ok(sendRes.detail?.includes('403'));
});

test('SMS provider readiness, partial Twilio error, HTTPS webhook Bearer token, and Twilio live probe', async () => {
  const partial = resolveSmsReadinessDetails({ TWILIO_ACCOUNT_SID: 'AC123' });
  assert.equal(partial.configured, false);
  assert.equal(partial.twilioPartialConfig, true);
  assert.ok(partial.missingKeys.includes('TWILIO_AUTH_TOKEN'));

  const partialProbe = await probeSmsProvider({ TWILIO_ACCOUNT_SID: 'AC123' });
  assert.equal(partialProbe.status, 'error');

  // SSRF check rejects private IP SMS webhook
  const unsafeProbe = await probeSmsProvider({ SMS_WEBHOOK_URL: 'https://127.0.0.1/sms' });
  assert.equal(unsafeProbe.status, 'error');

  // HTTPS SMS webhook attaches Bearer SMS_WEBHOOK_AUTH_TOKEN
  let capturedAuth = '';
  const smsHooks = createTransactionalSmsHooks(
    {
      SMS_WEBHOOK_URL: 'https://sms-gateway.example.com/send',
      SMS_WEBHOOK_AUTH_TOKEN: 'wh_tok_secret_777',
    },
    async (_url, init) => {
      const hdrs = new Headers(init?.headers);
      capturedAuth = hdrs.get('authorization') || '';
      return new Response(JSON.stringify({ queued: true }), { status: 202 });
    }
  );
  assert.equal(smsHooks.isConfigured(), true);
  const smsSend = await smsHooks.sendVerificationSms({
    to: '+221771234567',
    fullName: 'Moussa Diallo',
    code: '654321',
    expiresMinutes: 30,
  });
  assert.equal(smsSend.delivered, true);
  assert.equal(capturedAuth, 'Bearer wh_tok_secret_777');

  // Twilio probe HTTP 200 vs HTTP 401
  const twOk = await probeSmsProvider(
    {
      TWILIO_ACCOUNT_SID: 'AC_TEST_1',
      TWILIO_AUTH_TOKEN: 'tw_tok_secret_1',
      TWILIO_FROM_NUMBER: '+15005550006',
    },
    async () => new Response(JSON.stringify({ sid: 'AC_TEST_1', status: 'active' }), { status: 200 })
  );
  assert.equal(twOk.status, 'operational');

  const twFail = await probeSmsProvider(
    {
      TWILIO_ACCOUNT_SID: 'AC_TEST_1',
      TWILIO_AUTH_TOKEN: 'tw_tok_secret_1',
      TWILIO_FROM_NUMBER: '+15005550006',
    },
    async () => new Response(JSON.stringify({ code: 20003, message: 'Authenticate' }), { status: 401 })
  );
  assert.equal(twFail.status, 'error');
  assert.ok(twFail.detail.includes('20003'));
});

test('Worker /api/owner/auth-diagnostics RBAC (401/403), honest unconfigured status, and 503 test-send without faking codes', async () => {
  const { d1, rawDb } = createD1MemoryShim();
  const originalFetch = globalThis.fetch;
  const capturedOtps: Record<string, string> = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === 'https://api.resend.com/emails') {
      const payload = JSON.parse(String(init?.body ?? '{}')) as { to?: string[]; text?: string };
      const recipient = (payload.to?.[0] ?? '').toLowerCase();
      const match = (payload.text ?? '').match(/\b(\d{6})\b/);
      if (recipient && match) capturedOtps[recipient] = match[1];
      return new Response(JSON.stringify({ id: 're-diag-1' }), { status: 200 });
    }
    return new Response(JSON.stringify({ message: 'Unexpected fetch' }), { status: 500 });
  }) as typeof fetch;

  try {
    const emailReadyEnv = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ADMIN_BOOTSTRAP_SECRET: 'claim-admin-secret-ok',
      RESEND_API_KEY: 're_test_diag_key',
      MAIL_FROM: 'NEXUS <security@nexus.sn>',
      ALLOW_DEV_MAIL_PREVIEW: 'false',
      ASSETS: { fetch: async () => new Response('ok') },
    };
    const noEmailEnv = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ADMIN_BOOTSTRAP_SECRET: 'claim-admin-secret-ok',
      ALLOW_DEV_MAIL_PREVIEW: 'false',
      ASSETS: { fetch: async () => new Response('ok') },
    };

    // 1. Unauthenticated -> 401
    const unauth = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/auth-diagnostics'),
      noEmailEnv
    );
    assert.equal(unauth.status, 401);

    // 2. Register owner + verify via Resend email OTP + claim admin
    const reg1 = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Admin Diag',
          email: 'admin-diag@nexus.sn',
          organization: 'NEXUS',
          password: 'AdminStrongPassword!2026',
        }),
      }),
      emailReadyEnv
    );
    const reg1Json = (await reg1.json()) as { verificationPreviewCode?: string };
    assert.equal(reg1Json.verificationPreviewCode, undefined);
    const ver1 = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin-diag@nexus.sn', code: capturedOtps['admin-diag@nexus.sn'] }),
      }),
      emailReadyEnv
    );
    const ver1Json = (await ver1.json()) as { sessionToken: string };
    const ownerHeaders = {
      Authorization: `Bearer ${ver1Json.sessionToken}`,
      'Content-Type': 'application/json',
    };

    await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/claim-admin', {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ adminSecret: 'claim-admin-secret-ok' }),
      }),
      emailReadyEnv
    );

    // 3. Register standard client -> 403 on diagnostics & test endpoints
    const reg2 = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Client Diag',
          email: 'client-diag@corp.sn',
          organization: 'Corp SN',
          password: 'ClientStrongPassword!2026',
        }),
      }),
      emailReadyEnv
    );
    const reg2Json = (await reg2.json()) as { verificationPreviewCode?: string };
    assert.equal(reg2Json.verificationPreviewCode, undefined);
    const ver2 = await worker.fetch(
      new Request('https://nexus.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'client-diag@corp.sn', code: capturedOtps['client-diag@corp.sn'] }),
      }),
      emailReadyEnv
    );
    const ver2Json = (await ver2.json()) as { sessionToken: string };
    const clientHeaders = {
      Authorization: `Bearer ${ver2Json.sessionToken}`,
      'Content-Type': 'application/json',
    };

    const clientForbidden = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/auth-diagnostics', { headers: clientHeaders }),
      noEmailEnv
    );
    assert.equal(clientForbidden.status, 403);

    const clientTestForbidden = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/auth-diagnostics/test', {
        method: 'POST',
        headers: clientHeaders,
        body: JSON.stringify({ channel: 'email', recipient: 'x@corp.sn' }),
      }),
      noEmailEnv
    );
    assert.equal(clientTestForbidden.status, 403);

    // 4a. With Resend configured & ZERO SMS vars -> overallStatus is 'operational'
    const diagOperationalRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/auth-diagnostics', { headers: ownerHeaders }),
      emailReadyEnv
    );
    assert.equal(diagOperationalRes.status, 200);
    const diagOperationalJson = (await diagOperationalRes.json()) as {
      diagnostics: {
        overallStatus: string;
        cloudflareSecretsCommands: string[];
      };
    };
    assert.equal(diagOperationalJson.diagnostics.overallStatus, 'operational');
    assert.equal(
      diagOperationalJson.diagnostics.cloudflareSecretsCommands.some((c) => c.includes('TWILIO_')),
      false
    );

    // 4b. When Resend is missing -> D1 & Auth operational, Email unconfigured, SMS disabled
    const diagRes = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/auth-diagnostics', { headers: ownerHeaders }),
      noEmailEnv
    );
    assert.equal(diagRes.status, 200);
    const diagJson = (await diagRes.json()) as {
      diagnostics: {
        runtime: string;
        databaseKind: string;
        overallStatus: string;
        services: Array<{ id: string; status: string; summary: string }>;
        metrics: { usersTotal: number; verifiedUsersTotal: number; activeSessions: number };
        cloudflareSecretsCommands: string[];
      };
    };
    assert.equal(diagJson.diagnostics.runtime, 'cloudflare_workers');
    assert.equal(diagJson.diagnostics.databaseKind, 'cloudflare-d1');
    assert.equal(diagJson.diagnostics.overallStatus, 'unconfigured');
    assert.equal(diagJson.diagnostics.metrics.usersTotal, 2);
    assert.equal(diagJson.diagnostics.metrics.verifiedUsersTotal, 2);
    assert.ok(diagJson.diagnostics.metrics.activeSessions >= 2);
    assert.ok(diagJson.diagnostics.cloudflareSecretsCommands.some((c) => c.includes('RESEND_API_KEY')));

    const byId = Object.fromEntries(diagJson.diagnostics.services.map((s) => [s.id, s]));
    assert.equal(byId.cloudflare_d1.status, 'operational');
    assert.equal(byId.auth_sessions.status, 'operational');
    assert.equal(byId.email_resend.status, 'unconfigured');
    assert.equal(byId.sms_provider.status, 'unconfigured');
    assert.match(byId.sms_provider.summary, /SMS indisponible/i);

    // 5. Real test-send returns 503 honestly when Resend unconfigured, and SMS channel returns SMS_VERIFICATION_DISABLED
    const emailTest503 = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/auth-diagnostics/test', {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ channel: 'email', recipient: 'probe@corp.sn' }),
      }),
      noEmailEnv
    );
    assert.equal(emailTest503.status, 503);

    const smsTestDisabled = await worker.fetch(
      new Request('https://nexus.workers.dev/api/owner/auth-diagnostics/test', {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ channel: 'sms', recipient: '+221771234567' }),
      }),
      emailReadyEnv
    );
    assert.equal(smsTestDisabled.status, 503);
    const smsTestJson = (await smsTestDisabled.json()) as { code?: string; error?: string };
    assert.equal(smsTestJson.code, 'SMS_VERIFICATION_DISABLED');
    assert.match(smsTestJson.error ?? '', /SMS indisponible/i);
  } finally {
    globalThis.fetch = originalFetch;
    rawDb.close();
  }
});

test('NexusControlCenterService diagnostics reports Resend live operational vs error state accurately', async () => {
  const adapter = new NodeSqliteAdapter(':memory:');
  try {
    let ownerOtp = '';
    const auth = new NexusAuthService(adapter, {
      sessionSecret: TEST_SECRET,
      allowPreviewCodes: false,
      adminBootstrapSecret: 'claim-sec',
      emailHooks: {
        sendVerificationEmail: async ({ code }) => {
          ownerOtp = code;
          return { delivered: true, channel: 'resend', detail: 'Mock Resend' };
        },
      },
    });
    const reg = await auth.registerUser({
      fullName: 'Owner Live Probe',
      email: 'owner-probe@nexus.sn',
      organization: 'NEXUS',
      password: 'OwnerPassword!2026',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    await auth.verifyEmail({ email: 'owner-probe@nexus.sn', code: ownerOtp });
    await auth.claimAdminRole(reg.user.id, 'claim-sec');

    const ccHealthy = new NexusControlCenterService(adapter, {
      smsEnv: {
        RESEND_API_KEY: 're_valid_123456',
        MAIL_FROM: 'NEXUS AI GATEWAY <security@nexus.sn>',
        ALLOW_DEV_MAIL_PREVIEW: 'false',
      },
      allowPreviewCodes: false,
      sessionSecretConfigured: true,
      fetchFn: async () =>
        new Response(JSON.stringify({ data: [{ name: 'nexus.sn', status: 'verified' }] }), {
          status: 200,
        }),
    });

    const resOk = await ccHealthy.getAuthServicesDiagnostics(reg.user.id, { probeExternal: true });
    assert.equal(resOk.ok, true);
    if (resOk.ok) {
      const emailSvc = resOk.diagnostics.services.find((s) => s.id === 'email_resend');
      assert.equal(emailSvc?.status, 'operational');
      assert.equal(emailSvc?.checkedLive, true);
    }

    const ccBroken = new NexusControlCenterService(adapter, {
      smsEnv: {
        RESEND_API_KEY: 're_revoked_123456',
        MAIL_FROM: 'NEXUS AI GATEWAY <security@nexus.sn>',
        ALLOW_DEV_MAIL_PREVIEW: 'false',
      },
      allowPreviewCodes: false,
      sessionSecretConfigured: true,
      fetchFn: async () =>
        new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 }),
    });

    const resErr = await ccBroken.getAuthServicesDiagnostics(reg.user.id, { probeExternal: true });
    assert.equal(resErr.ok, true);
    if (resErr.ok) {
      const emailSvc = resErr.diagnostics.services.find((s) => s.id === 'email_resend');
      assert.equal(emailSvc?.status, 'error');
      assert.equal(resErr.diagnostics.overallStatus, 'error');
    }
  } finally {
    adapter.close();
  }
});
