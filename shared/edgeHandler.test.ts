import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker';
import type { D1Database, D1PreparedStatement, EdgeEnv } from './edgeHandler';

function createSqliteD1Mock(applyMigrations: boolean): { d1: D1Database; rawDb: DatabaseSync } {
  const rawDb = new DatabaseSync(':memory:');
  rawDb.exec('PRAGMA foreign_keys = ON;');

  if (applyMigrations) {
    const migrationsDir = path.resolve(process.cwd(), 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((name) => name.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      rawDb.exec(sql);
    }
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

const TEST_SECRET = 'test-edge-session-secret-32-chars-minimum-value';

function installResendEmailCapture() {
  const originalFetch = globalThis.fetch;
  const latestCodeByEmail: Record<string, string> = {};
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === 'https://api.resend.com/emails') {
      const payload = JSON.parse(String(init?.body ?? '{}')) as {
        to?: string[];
        text?: string;
        html?: string;
      };
      const recipient = (payload.to?.[0] ?? '').toLowerCase();
      const bodyText = `${payload.text ?? ''} ${payload.html ?? ''}`;
      const match = bodyText.match(/\b(\d{6})\b/);
      if (recipient && match) {
        latestCodeByEmail[recipient] = match[1];
      }
      return new Response(JSON.stringify({ id: 're-mock-msg-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ message: 'Unexpected fetch in test' }), { status: 500 });
  }) as typeof fetch;
  return {
    latestCodeByEmail,
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}

test('Worker returns JSON 503 D1_NOT_BOUND when DB binding is missing', async () => {
  const req = new Request('https://nexus-ai-gateway.example.workers.dev/api/health');
  const res = await worker.fetch(req, {
    SESSION_SECRET: TEST_SECRET,
    ASSETS: { fetch: async () => new Response('ok') },
  });
  assert.equal(res.status, 503);
  const body = (await res.json()) as { code?: string };
  assert.equal(body.code, 'D1_NOT_BOUND');
});

test('Worker returns JSON 503 SESSION_SECRET_MISSING when SESSION_SECRET is unset or too short', async () => {
  const { d1, rawDb } = createSqliteD1Mock(true);
  try {
    const req = new Request('https://nexus-ai-gateway.example.workers.dev/api/health');
    const res = await worker.fetch(req, {
      DB: d1,
      SESSION_SECRET: 'short',
      ASSETS: { fetch: async () => new Response('ok') },
    });
    assert.equal(res.status, 503);
    const body = (await res.json()) as { code?: string };
    assert.equal(body.code, 'SESSION_SECRET_MISSING');
  } finally {
    rawDb.close();
  }
});

test('Worker returns JSON 503 D1_MIGRATIONS_PENDING instead of crashing when D1 tables are missing', async () => {
  const { d1, rawDb } = createSqliteD1Mock(false);
  try {
    const req = new Request('https://nexus-ai-gateway.example.workers.dev/api/health', {
      headers: { Origin: 'https://nexus-ai-gateway.example.workers.dev' },
    });
    const res = await worker.fetch(req, {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      ASSETS: { fetch: async () => new Response('ok') },
    });
    assert.equal(res.status, 503);
    assert.equal(
      res.headers.get('access-control-allow-origin'),
      'https://nexus-ai-gateway.example.workers.dev'
    );
    const body = (await res.json()) as { code?: string };
    assert.equal(body.code, 'D1_MIGRATIONS_PENDING');
  } finally {
    rawDb.close();
  }
});

test('Worker separates core auth tables (0001) from extended tables (0002..0005) in /api/health', async () => {
  const { d1, rawDb } = createSqliteD1Mock(false);
  try {
    const migrationsDir = path.resolve(process.cwd(), 'migrations');
    rawDb.exec(fs.readFileSync(path.join(migrationsDir, '0001_init.sql'), 'utf8'));

    // With only the 4 auth tables from 0001_init.sql, auth is operational (200) and optional tables are listed
    const health0001 = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/health'),
      {
        DB: d1,
        SESSION_SECRET: TEST_SECRET,
        ASSETS: { fetch: async () => new Response('ok') },
      }
    );
    assert.equal(health0001.status, 200);
    const body0001 = (await health0001.json()) as {
      ok: boolean;
      authSchemaReady: boolean;
      schemaVerified: boolean;
      tablesVerified: number;
      missingOptionalTables: string[];
    };
    assert.equal(body0001.ok, true);
    assert.equal(body0001.authSchemaReady, true);
    assert.equal(body0001.schemaVerified, false);
    assert.equal(body0001.tablesVerified, 4);
    assert.equal(body0001.missingOptionalTables.includes('admin_activity_logs'), true);

    // Apply 0002 and 0003: still partial until 0004/0005
    rawDb.exec(fs.readFileSync(path.join(migrationsDir, '0002_governance_tables.sql'), 'utf8'));
    rawDb.exec(fs.readFileSync(path.join(migrationsDir, '0003_saas_billing_wave.sql'), 'utf8'));
    const healthPartial = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/health'),
      {
        DB: d1,
        SESSION_SECRET: TEST_SECRET,
        ASSETS: { fetch: async () => new Response('ok') },
      }
    );
    assert.equal(healthPartial.status, 200);
    const bodyPartial = (await healthPartial.json()) as {
      schemaVerified: boolean;
      missingOptionalTables: string[];
    };
    assert.equal(bodyPartial.schemaVerified, false);
    assert.deepEqual(bodyPartial.missingOptionalTables, ['admin_activity_logs']);

    // Missing core auth table -> 503 D1_MIGRATIONS_PENDING
    rawDb.exec('DROP TABLE rate_limits;');
    const missingCoreRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/health'),
      {
        DB: d1,
        SESSION_SECRET: TEST_SECRET,
        ASSETS: { fetch: async () => new Response('ok') },
      }
    );
    assert.equal(missingCoreRes.status, 503);
    const missingCoreBody = (await missingCoreRes.json()) as {
      code?: string;
      error?: string;
      missingTables?: string[];
    };
    assert.equal(missingCoreBody.code, 'D1_MIGRATIONS_PENDING');
    assert.deepEqual(missingCoreBody.missingTables, ['rate_limits']);
    assert.match(missingCoreBody.error ?? '', /rate_limits/);

    // Missing core column (legacy users table without permissions_json) -> 503 listing missingColumns
    rawDb.exec('ALTER TABLE users DROP COLUMN permissions_json;');
    rawDb.exec(`
      CREATE TABLE rate_limits (
        bucket_key TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL DEFAULT 0,
        window_start_ms INTEGER NOT NULL,
        blocked_until_ms INTEGER NOT NULL DEFAULT 0
      );
    `);
    const missingColRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/health'),
      {
        DB: d1,
        SESSION_SECRET: TEST_SECRET,
        ASSETS: { fetch: async () => new Response('ok') },
      }
    );
    assert.equal(missingColRes.status, 503);
    const missingColBody = (await missingColRes.json()) as {
      code?: string;
      error?: string;
      missingColumns?: string[];
    };
    assert.equal(missingColBody.code, 'D1_MIGRATIONS_PENDING');
    assert.deepEqual(missingColBody.missingColumns, ['users.permissions_json']);
    assert.match(missingColBody.error ?? '', /users\.permissions_json/);

    // Auth route hitting missing column also returns exact missing detail instead of generic message
    const regColMissingRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Test User',
          email: 'test-col@nexus.sn',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      }),
      {
        DB: d1,
        SESSION_SECRET: TEST_SECRET,
        ASSETS: { fetch: async () => new Response('ok') },
      }
    );
    assert.equal(regColMissingRes.status, 503);
    const regColMissingBody = (await regColMissingRes.json()) as {
      code?: string;
      error?: string;
      missingColumns?: string[];
    };
    assert.equal(regColMissingBody.code, 'D1_MIGRATIONS_PENDING');
    assert.deepEqual(regColMissingBody.missingColumns, ['users.permissions_json']);
    assert.match(regColMissingBody.error ?? '', /users\.permissions_json/);
  } finally {
    rawDb.close();
  }
});

test('Worker Auth works end-to-end when ONLY 0001 tables (users, sessions, workspaces, rate_limits) exist', async () => {
  const { d1, rawDb } = createSqliteD1Mock(false);
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  rawDb.exec(fs.readFileSync(path.join(migrationsDir, '0001_init.sql'), 'utf8'));
  const resendCapture = installResendEmailCapture();

  const env: EdgeEnv & { ASSETS: { fetch(req: Request): Promise<Response> } } = {
    DB: d1,
    SESSION_SECRET: TEST_SECRET,
    RESEND_API_KEY: 're_test_mock_key',
    MAIL_FROM: 'NEXUS <security@nexus-test.sn>',
    ALLOW_DEV_MAIL_PREVIEW: 'true',
    APP_URL: 'https://nexus-ai-gateway.example.workers.dev',
    ASSETS: { fetch: async () => new Response('ok') },
  };

  try {
    // /api/plans degrades gracefully with billingSchemaReady: false instead of crashing
    const plansRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/plans'),
      env
    );
    assert.equal(plansRes.status, 200);
    const plansJson = (await plansRes.json()) as { billingSchemaReady: boolean; plans: unknown[] };
    assert.equal(plansJson.billingSchemaReady, false);
    assert.deepEqual(plansJson.plans, []);

    // 1. Register User A & User B on 0001-only D1
    const registerUser = async (fullName: string, email: string) => {
      const regRes = await worker.fetch(
        new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://nexus-ai-gateway.example.workers.dev',
          },
          body: JSON.stringify({
            fullName,
            email,
            organization: 'Org Test',
            password: 'StrongPassword1!',
            confirmPassword: 'StrongPassword1!',
          }),
        }),
        env
      );
      assert.equal(regRes.status, 201);
      const regBody = (await regRes.json()) as {
        verificationPreviewCode?: string;
        delivered?: boolean;
      };
      assert.equal(regBody.verificationPreviewCode, undefined);
      assert.equal(regBody.delivered, true);
      const otp = resendCapture.latestCodeByEmail[email.toLowerCase()];
      assert.match(otp ?? '', /^\d{6}$/);

      const verRes = await worker.fetch(
        new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/verify-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://nexus-ai-gateway.example.workers.dev',
          },
          body: JSON.stringify({ email, code: otp }),
        }),
        env
      );
      assert.equal(verRes.status, 200);
      const verBody = (await verRes.json()) as { sessionToken: string; sessionId: string };
      return verBody;
    };

    const userASession1 = await registerUser('Alice Client', 'alice@nexus-test.sn');
    const userBSession = await registerUser('Bob Client', 'bob@nexus-test.sn');

    // Duplicate email must be rejected (409)
    const dupRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          fullName: 'Alice Dup',
          email: 'alice@nexus-test.sn',
          password: 'StrongPassword1!',
          confirmPassword: 'StrongPassword1!',
        }),
      }),
      env
    );
    assert.equal(dupRes.status, 409);

    // 2. Login + session creation + billing/overview non-crashing
    const loginRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'alice@nexus-test.sn',
          password: 'StrongPassword1!',
          rememberMe: false,
        }),
      }),
      env
    );
    assert.equal(loginRes.status, 200);
    const aliceLogin = (await loginRes.json()) as { sessionToken: string; sessionId: string };
    assert.ok(aliceLogin.sessionToken);

    const billingRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/billing/overview', {
        headers: { Authorization: `Bearer ${aliceLogin.sessionToken}` },
      }),
      env
    );
    assert.equal(billingRes.status, 200);
    const billingJson = (await billingRes.json()) as { billingSchemaReady: boolean; overview: null };
    assert.equal(billingJson.billingSchemaReady, false);
    assert.equal(billingJson.overview, null);

    // 4. Data isolation between User A and User B
    const saveARes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/workspace', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aliceLogin.sessionToken}`,
        },
        body: JSON.stringify({
          agents: [
            {
              id: 'AG-ALICE-01',
              name: 'Alice Secret Agent',
              purpose: 'Private workflow',
              category: 'read_reporting',
              status: 'enabled',
              createdAt: new Date().toISOString(),
            },
          ],
          policy: {
            maxTransactionAmount: 9999,
            prohibitedCategories: ['data_deletion'],
            approvalRequiredCategories: ['financial_transaction'],
            allowedCategories: ['read_reporting'],
            agentPermissions: {},
          },
          approvals: [],
          auditLogs: [],
          settings: { appName: 'NEXUS AI GATEWAY', language: 'fr', theme: 'dark' },
        }),
      }),
      env
    );
    assert.equal(saveARes.status, 200);

    const wsBRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/workspace', {
        headers: { Authorization: `Bearer ${userBSession.sessionToken}` },
      }),
      env
    );
    assert.equal(wsBRes.status, 200);
    const wsBJson = (await wsBRes.json()) as { workspace: { agents: Array<{ id: string }> } };
    assert.equal(wsBJson.workspace.agents.length, 0);

    // User B cannot revoke User A's session
    const crossRevokeRes = await worker.fetch(
      new Request(
        `https://nexus-ai-gateway.example.workers.dev/api/auth/sessions/${encodeURIComponent(aliceLogin.sessionId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${userBSession.sessionToken}` },
        }
      ),
      env
    );
    assert.equal(crossRevokeRes.status, 404);

    // 3. Logout & session revocation
    const logoutRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${aliceLogin.sessionToken}` },
      }),
      env
    );
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/me', {
        headers: { Authorization: `Bearer ${aliceLogin.sessionToken}` },
      }),
      env
    );
    const meAfterJson = (await meAfterLogout.json()) as { user: null };
    assert.equal(meAfterJson.user, null);

    // Alice can still revoke her earlier session by ID
    const revokeOwnRes = await worker.fetch(
      new Request(
        `https://nexus-ai-gateway.example.workers.dev/api/auth/sessions/${encodeURIComponent(userASession1.sessionId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${userASession1.sessionToken}` },
        }
      ),
      env
    );
    assert.equal(revokeOwnRes.status, 200);

    // 5. Rate limiting persisted in rate_limits (5 bad attempts allowed to return 401, 6th returns 429 RATE_LIMITED)
    for (let i = 1; i <= 5; i += 1) {
      const failRes = await worker.fetch(
        new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '196.1.95.10',
          },
          body: JSON.stringify({ email: 'bob@nexus-test.sn', password: 'WrongPassword!' }),
        }),
        env
      );
      assert.equal(failRes.status, 401);
    }
    const blockedRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '196.1.95.10',
        },
        body: JSON.stringify({ email: 'bob@nexus-test.sn', password: 'StrongPassword1!' }),
      }),
      env
    );
    assert.equal(blockedRes.status, 429);
    const blockedBody = (await blockedRes.json()) as { code?: string };
    assert.equal(blockedBody.code, 'RATE_LIMITED');
  } finally {
    resendCapture.restore();
    rawDb.close();
  }
});

test('Worker Edge Auth, D1 persistence, cookie security, and static asset routing succeed end-to-end', async () => {
  const { d1, rawDb } = createSqliteD1Mock(true);
  const resendCapture = installResendEmailCapture();
  let assetsCalls = 0;
  const env: EdgeEnv & { ASSETS: { fetch(req: Request): Promise<Response> } } = {
    DB: d1,
    SESSION_SECRET: TEST_SECRET,
    RESEND_API_KEY: 're_test_mock_key',
    MAIL_FROM: 'NEXUS <security@nexus-test.sn>',
    ALLOW_DEV_MAIL_PREVIEW: 'true',
    APP_URL: 'https://nexus-ai-gateway.example.workers.dev',
    ASSETS: {
      fetch: async (req: Request) => {
        assetsCalls += 1;
        return new Response(`asset:${new URL(req.url).pathname}`, { status: 200 });
      },
    },
  };

  try {
    // 1. Static asset fallback for SPA route
    const pageRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/subscriptions'),
      env
    );
    assert.equal(pageRes.status, 200);
    assert.equal(await pageRes.text(), 'asset:/subscriptions');
    assert.equal(assetsCalls, 1);

    // 2. Health check must succeed without exposing secrets and verify schema
    const healthRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/health'),
      env
    );
    assert.equal(healthRes.status, 200);
    const healthText = await healthRes.text();
    assert.equal(healthText.includes(TEST_SECRET), false);
    const healthJson = JSON.parse(healthText) as {
      database: string;
      ok: boolean;
      schemaVerified: boolean;
      tablesVerified: number;
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.database, 'cloudflare-d1');
    assert.equal(healthJson.schemaVerified, true);
    assert.equal(healthJson.tablesVerified, 15);

    // 3. Plans endpoint returns canonical FCFA plans
    const plansRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/plans'),
      env
    );
    assert.equal(plansRes.status, 200);
    const plansData = (await plansRes.json()) as { plans: Array<{ code: string; monthlyPriceFcfa: number }> };
    assert.equal(plansData.plans.find((p) => p.code === 'STARTER')?.monthlyPriceFcfa, 5000);
    assert.equal(plansData.plans.find((p) => p.code === 'PRO')?.monthlyPriceFcfa, 10000);

    // 4. Register -> Verify Email -> Set-Cookie -> /api/auth/me -> Login -> Logout
    const regRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          fullName: 'Adama Watt',
          email: 'adama@example.sn',
          organization: 'NEXUS Dakar',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      }),
      env
    );
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as {
      requiresEmailVerification: boolean;
      verificationPreviewCode?: string;
    };
    assert.equal(regBody.requiresEmailVerification, true);
    assert.equal(regBody.verificationPreviewCode, undefined);
    const regOtp = resendCapture.latestCodeByEmail['adama@example.sn'];
    assert.match(regOtp ?? '', /^\d{6}$/);

    const verifyRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'adama@example.sn',
          code: regOtp,
        }),
      }),
      env
    );
    assert.equal(verifyRes.status, 200);
    const setCookie = verifyRes.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /^nexus_session=/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=None/);
    assert.match(setCookie, /Secure/);
    assert.match(setCookie, /Partitioned/);

    const cookiePair = setCookie.split(';')[0];
    const meRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/me', {
        headers: { Cookie: cookiePair },
      }),
      env
    );
    assert.equal(meRes.status, 200);
    const meData = (await meRes.json()) as { user: { email: string } | null };
    assert.equal(meData.user?.email, 'adama@example.sn');

    const logoutRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/logout', {
        method: 'POST',
        headers: {
          Cookie: cookiePair,
          'X-Requested-With': 'XMLHttpRequest',
        },
      }),
      env
    );
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie') ?? '', /Max-Age=0/);

    const meAfterLogout = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/me', {
        headers: { Cookie: cookiePair },
      }),
      env
    );
    const meAfterJson = (await meAfterLogout.json()) as { user: null };
    assert.equal(meAfterJson.user, null);

    // 5. Login failure (wrong password -> JSON 401) + persistent Remember Me login
    const badLoginRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'adama@example.sn',
          password: 'WrongPassword!',
          rememberMe: true,
        }),
      }),
      env
    );
    assert.equal(badLoginRes.status, 401);
    assert.match(badLoginRes.headers.get('content-type') ?? '', /application\/json/);

    const loginRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'adama@example.sn',
          password: 'Password123!',
          rememberMe: true,
        }),
      }),
      env
    );
    assert.equal(loginRes.status, 200);
    const loginCookie = loginRes.headers.get('set-cookie') ?? '';
    assert.match(loginCookie, /Max-Age=2592000/);
    assert.match(loginCookie, /HttpOnly/);
    assert.match(loginCookie, /SameSite=None/);
    assert.match(loginCookie, /Secure/);

    // 6. Forgot password -> Reset password -> Login with new password
    const forgotRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/forgot-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({ email: 'adama@example.sn' }),
      }),
      env
    );
    assert.equal(forgotRes.status, 200);
    const forgotJson = (await forgotRes.json()) as { resetPreviewCode?: string };
    assert.equal(forgotJson.resetPreviewCode, undefined);
    const resetOtp = resendCapture.latestCodeByEmail['adama@example.sn'];
    assert.match(resetOtp ?? '', /^\d{6}$/);

    const resetRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'adama@example.sn',
          code: resetOtp,
          newPassword: 'NewStrongPassword456!',
          confirmPassword: 'NewStrongPassword456!',
        }),
      }),
      env
    );
    assert.equal(resetRes.status, 200);

    const reloginRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'adama@example.sn',
          password: 'NewStrongPassword456!',
        }),
      }),
      env
    );
    assert.equal(reloginRes.status, 200);
  } finally {
    resendCapture.restore();
    rawDb.close();
  }
});

test('checkBackendHealth preserves SESSION_SECRET_MISSING code and status 503', async () => {
  const { checkBackendHealth } = await import('../src/lib/apiClient');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        error: 'Variable secrète SESSION_SECRET manquante côté Cloudflare.',
        code: 'SESSION_SECRET_MISSING',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const health = await checkBackendHealth('fr');
    assert.equal(health.ok, false);
    assert.equal(health.code, 'SESSION_SECRET_MISSING');
    assert.equal(health.httpStatus, 503);
    assert.match(health.error ?? '', /SESSION_SECRET/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('wrangler.toml preserves real D1 nexus-auth-db binding and contains no secrets', () => {
  const wranglerContent = fs.readFileSync(path.resolve(process.cwd(), 'wrangler.toml'), 'utf8');
  assert.match(wranglerContent, /name\s*=\s*"nexus-ai-gateway"/);
  assert.match(wranglerContent, /main\s*=\s*"worker\.ts"/);
  assert.match(wranglerContent, /directory\s*=\s*"\.\/dist"/);
  assert.match(wranglerContent, /binding\s*=\s*"ASSETS"/);
  assert.match(wranglerContent, /run_worker_first\s*=\s*\["\/api\/\*"\]/);
  assert.match(wranglerContent, /binding\s*=\s*"DB"/);
  assert.match(wranglerContent, /database_name\s*=\s*"nexus-auth-db"/);
  assert.match(wranglerContent, /database_id\s*=\s*"2fe32a0f-8aad-4110-8523-c8617fa160e1"/);
  assert.match(wranglerContent, /migrations_dir\s*=\s*"migrations"/);
  assert.equal(/SESSION_SECRET\s*=/.test(wranglerContent), false);
});
