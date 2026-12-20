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

test('Worker PayPal Sandbox lifecycle: readiness, checkout order, unapproved capture guard, server capture -> D1 subscription, cancel endpoint, zero secret leak', async () => {
  const { d1, rawDb } = createSqliteD1Mock(true);
  const originalFetch = globalThis.fetch;
  const paypalSecret = 'pp-worker-sandbox-secret-never-leak-2026';
  const latestCodeByEmail: Record<string, string> = {};
  const mockOrders: Record<
    string,
    {
      id: string;
      status: 'CREATED' | 'APPROVED' | 'COMPLETED';
      currency: string;
      value: string;
      referenceId: string;
      captureId: string | null;
    }
  > = {};
  const paypalApiUrlsCalled: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    if (url === 'https://api.resend.com/emails') {
      const payload = JSON.parse(String(init?.body ?? '{}')) as { to?: string[]; text?: string; html?: string };
      const recipient = (payload.to?.[0] ?? '').toLowerCase();
      const match = `${payload.text ?? ''} ${payload.html ?? ''}`.match(/\b(\d{6})\b/);
      if (recipient && match) latestCodeByEmail[recipient] = match[1];
      return new Response(JSON.stringify({ id: 're-pp-test-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.startsWith('https://api-m.sandbox.paypal.com/')) {
      paypalApiUrlsCalled.push(`${method} ${url}`);
      if (url.endsWith('/v1/oauth2/token') && method === 'POST') {
        return new Response(JSON.stringify({ access_token: 'pp_worker_tok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/v2/checkout/orders') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          purchase_units: Array<{ reference_id: string; amount: { currency_code: string; value: string } }>;
        };
        const unit = body.purchase_units[0];
        const id = `PP-WRK-${Object.keys(mockOrders).length + 1}`;
        mockOrders[id] = {
          id,
          status: 'CREATED',
          currency: unit.amount.currency_code,
          value: unit.amount.value,
          referenceId: unit.reference_id,
          captureId: null,
        };
        return new Response(
          JSON.stringify({
            id,
            status: 'PAYER_ACTION_REQUIRED',
            links: [{ rel: 'payer-action', href: `https://www.sandbox.paypal.com/checkoutnow?token=${id}` }],
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/v2/checkout/orders/') && url.endsWith('/capture') && method === 'POST') {
        const id = decodeURIComponent(url.split('/v2/checkout/orders/')[1].replace('/capture', ''));
        const order = mockOrders[id];
        if (!order) return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
        order.status = 'COMPLETED';
        order.captureId = `CAP-WRK-${id}`;
        return new Response(
          JSON.stringify({
            id: order.id,
            status: 'COMPLETED',
            purchase_units: [
              {
                reference_id: order.referenceId,
                custom_id: order.referenceId,
                payments: {
                  captures: [
                    {
                      id: order.captureId,
                      status: 'COMPLETED',
                      amount: { currency_code: order.currency, value: order.value },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/v2/checkout/orders/') && method === 'GET') {
        const id = decodeURIComponent(url.split('/v2/checkout/orders/')[1]);
        const order = mockOrders[id];
        if (!order) return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
        return new Response(
          JSON.stringify({
            id: order.id,
            status: order.status,
            purchase_units: [
              {
                reference_id: order.referenceId,
                custom_id: order.referenceId,
                amount: { currency_code: order.currency, value: order.value },
                payments: order.captureId
                  ? {
                      captures: [
                        {
                          id: order.captureId,
                          status: 'COMPLETED',
                          amount: { currency_code: order.currency, value: order.value },
                        },
                      ],
                    }
                  : undefined,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }
    return new Response(JSON.stringify({ message: `Unexpected URL ${url}` }), { status: 500 });
  }) as typeof fetch;

  try {
    const env: EdgeEnv & { ASSETS: { fetch(request: Request): Promise<Response> } } = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      RESEND_API_KEY: 're_test_key',
      MAIL_FROM: 'NEXUS AI GATEWAY <auth@example.com>',
      PAYPAL_CLIENT_ID: 'pp-worker-sandbox-client-id',
      PAYPAL_CLIENT_SECRET: paypalSecret,
      PAYPAL_ENV: 'sandbox',
      PAYPAL_CURRENCY: 'EUR',
      APP_URL: 'https://nexus-ai-gateway.example.workers.dev',
      ASSETS: { fetch: async () => new Response('ok') },
    };
    const origin = 'https://nexus-ai-gateway.example.workers.dev';

    // 1. Register + verify user
    await worker.fetch(
      new Request(`${origin}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({
          fullName: 'Mariama Sow',
          email: 'mariama@example.sn',
          organization: 'Dakar AI',
          password: 'Password2026!',
          confirmPassword: 'Password2026!',
        }),
      }),
      env
    );
    const verRes = await worker.fetch(
      new Request(`${origin}/api/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({
          email: 'mariama@example.sn',
          code: latestCodeByEmail['mariama@example.sn'],
        }),
      }),
      env
    );
    assert.equal(verRes.status, 200);
    const cookieHeader = (verRes.headers.get('set-cookie') ?? '').split(';')[0];
    assert.ok(cookieHeader.includes('nexus_session='));

    // 2. /api/payments/readiness enables paypal in sandbox without PAYPAL_WEBHOOK_ID and never exposes secret
    const readinessRes = await worker.fetch(new Request(`${origin}/api/payments/readiness`), env);
    assert.equal(readinessRes.status, 200);
    const readinessText = await readinessRes.text();
    assert.equal(readinessText.includes(paypalSecret), false);
    const readinessPayload = JSON.parse(readinessText) as {
      multiProviderReadiness: {
        anyConfigured: boolean;
        providers: { paypal: { configured: boolean; webhookConfigured?: boolean; environment?: string } };
        methods: Array<{ method: string; enabled: boolean }>;
      };
    };
    const readiness = readinessPayload.multiProviderReadiness;
    assert.equal(readiness.anyConfigured, true);
    assert.equal(readiness.providers.paypal.configured, true);
    assert.equal(readiness.providers.paypal.webhookConfigured, false);
    assert.equal(readiness.providers.paypal.environment, 'sandbox');
    assert.equal(readiness.methods.find((m) => m.method === 'paypal')?.enabled, true);

    // 3. Create PayPal Sandbox checkout order for PRO (10 000 FCFA -> 15.24 EUR)
    const checkoutRes = await worker.fetch(
      new Request(`${origin}/api/billing/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
        body: JSON.stringify({
          kind: 'subscription',
          planCode: 'PRO',
          paymentMethod: 'paypal',
          paypalCurrency: 'EUR',
        }),
      }),
      env
    );
    assert.equal(checkoutRes.status, 201);
    const checkoutText = await checkoutRes.text();
    assert.equal(checkoutText.includes(paypalSecret), false);
    const checkout = JSON.parse(checkoutText) as {
      payment: {
        id: string;
        orderReference: string;
        providerSessionId: string;
        providerAmount: number;
        providerCurrency: string;
        checkoutUrl: string;
      };
    };
    assert.equal(checkout.payment.providerCurrency, 'EUR');
    assert.equal(checkout.payment.providerAmount, 15.24);
    assert.match(checkout.payment.checkoutUrl, /^https:\/\/www\.sandbox\.paypal\.com\//);

    // 4. Forged capture before approval stays pending
    const forgedCapRes = await worker.fetch(
      new Request(`${origin}/api/payments/paypal/capture`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
        body: JSON.stringify({
          orderReference: checkout.payment.orderReference,
          providerOrderId: checkout.payment.providerSessionId,
        }),
      }),
      env
    );
    assert.equal(forgedCapRes.status, 200);
    const forgedCap = (await forgedCapRes.json()) as { payment: { status: string } };
    assert.equal(forgedCap.payment.status, 'pending');

    // 5. Simulate user approval on PayPal Sandbox -> Worker captures & activates PRO
    mockOrders[checkout.payment.providerSessionId].status = 'APPROVED';
    const captureRes = await worker.fetch(
      new Request(`${origin}/api/payments/paypal/capture`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
        body: JSON.stringify({
          orderReference: checkout.payment.orderReference,
          providerOrderId: checkout.payment.providerSessionId,
        }),
      }),
      env
    );
    assert.equal(captureRes.status, 200);
    const captureText = await captureRes.text();
    assert.equal(captureText.includes(paypalSecret), false);
    const captureJson = JSON.parse(captureText) as {
      payment: { status: string; providerCaptureId: string; paidAt: string };
    };
    assert.equal(captureJson.payment.status, 'succeeded');
    assert.equal(captureJson.payment.providerCaptureId, `CAP-WRK-${checkout.payment.providerSessionId}`);
    assert.ok(captureJson.payment.paidAt);

    // Verify all PayPal HTTP requests targeted Sandbox API exclusively
    assert.ok(paypalApiUrlsCalled.length >= 3);
    assert.ok(paypalApiUrlsCalled.every((call) => call.includes('https://api-m.sandbox.paypal.com/')));

    // 6. Verify billing overview reflects active PRO subscription & transaction ID
    const ovRes = await worker.fetch(
      new Request(`${origin}/api/billing/overview`, { headers: { Cookie: cookieHeader } }),
      env
    );
    assert.equal(ovRes.status, 200);
    const ovPayload = (await ovRes.json()) as {
      overview: {
        subscription: { status: string; planCode: string } | null;
        payments: Array<{ status: string; providerCaptureId: string | null }>;
      };
    };
    assert.equal(ovPayload.overview.subscription?.status, 'active');
    assert.equal(ovPayload.overview.subscription?.planCode, 'PRO');
    assert.equal(ovPayload.overview.payments[0]?.providerCaptureId, captureJson.payment.providerCaptureId);

    // 7. Create another order & cancel it cleanly via /api/payments/paypal/cancel
    const order2Res = await worker.fetch(
      new Request(`${origin}/api/billing/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
        body: JSON.stringify({
          kind: 'extra_agent',
          extraAgentsCount: 1,
          paymentMethod: 'paypal',
          paypalCurrency: 'USD',
        }),
      }),
      env
    );
    assert.equal(order2Res.status, 201);
    const order2 = (await order2Res.json()) as {
      payment: { id: string; orderReference: string; providerSessionId: string };
    };

    const cancelRes = await worker.fetch(
      new Request(`${origin}/api/payments/paypal/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin, Cookie: cookieHeader },
        body: JSON.stringify({
          orderReference: order2.payment.orderReference,
          providerOrderId: order2.payment.providerSessionId,
        }),
      }),
      env
    );
    assert.equal(cancelRes.status, 200);
    const cancelJson = (await cancelRes.json()) as { payment: { status: string }; message: string };
    assert.equal(cancelJson.payment.status, 'failed');
    assert.match(cancelJson.message, /annulé/i);
  } finally {
    globalThis.fetch = originalFetch;
    rawDb.close();
  }
});

test('Worker PayPal Live Production mode: uses PAYPAL_LIVE_* on api-m.paypal.com, separates live/sandbox webhooks, zero secret leak', async () => {
  const { d1, rawDb } = createSqliteD1Mock(true);
  const originalFetch = globalThis.fetch;
  const liveSecret = 'pp-worker-LIVE-secret-never-leak-2026';
  const sandboxSecret = 'pp-worker-SB-secret-never-use-in-live-2026';
  const calledHosts: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calledHosts.push(new URL(url).hostname);
    if (url === 'https://api-m.paypal.com/v1/oauth2/token' && method === 'POST') {
      const authHeader = new Headers(init?.headers).get('authorization') ?? '';
      assert.equal(
        authHeader,
        `Basic ${Buffer.from(`pp-live-id:${liveSecret}`).toString('base64')}`
      );
      return new Response(JSON.stringify({ access_token: 'pp_live_tok' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === 'https://api-m.paypal.com/v1/notifications/verify-webhook-signature' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { webhook_id?: string; transmission_sig?: string };
      const ok = body.webhook_id === 'WH-LIVE-2026' && body.transmission_sig === 'sig-live-ok';
      return new Response(JSON.stringify({ verification_status: ok ? 'SUCCESS' : 'FAILURE' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ message: `Unexpected ${url}` }), { status: 500 });
  }) as typeof fetch;

  try {
    const origin = 'https://nexus-ai-gateway.example.workers.dev';
    const env: EdgeEnv & { ASSETS: { fetch(request: Request): Promise<Response> } } = {
      DB: d1,
      SESSION_SECRET: TEST_SECRET,
      PAYPAL_CLIENT_ID: 'pp-sb-id',
      PAYPAL_CLIENT_SECRET: sandboxSecret,
      PAYPAL_LIVE_CLIENT_ID: 'pp-live-id',
      PAYPAL_LIVE_CLIENT_SECRET: liveSecret,
      PAYPAL_LIVE_WEBHOOK_ID: 'WH-LIVE-2026',
      PAYPAL_ENV: 'live',
      PAYPAL_CURRENCY: 'EUR',
      APP_URL: origin,
      ASSETS: { fetch: async () => new Response('ok') },
    };

    // Sandbox webhook route rejects cleanly when PAYPAL_WEBHOOK_ID is missing (never borrows Live webhook ID!)
    const sbWhRes = await worker.fetch(
      new Request(`${origin}/api/payments/paypal/sandbox/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'EVT-SB-1', event_type: 'PAYMENT.CAPTURE.COMPLETED' }),
      }),
      env
    );
    assert.equal(sbWhRes.status, 503);

    // Live webhook rejects cross-environment Sandbox cert URL
    const forgedCertRes = await worker.fetch(
      new Request(`${origin}/api/payments/paypal/live/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'paypal-auth-algo': 'SHA256withRSA',
          'paypal-cert-url': 'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1',
          'paypal-transmission-id': 'tx-1',
          'paypal-transmission-sig': 'sig-live-ok',
          'paypal-transmission-time': '2026-05-01T12:00:00Z',
        },
        body: JSON.stringify({ id: 'EVT-FORGED', event_type: 'PAYMENT.CAPTURE.COMPLETED' }),
      }),
      env
    );
    assert.equal(forgedCertRes.status, 401);

    // Live webhook with valid Live cert URL & signature passes (unmatched event safely ignored)
    const validLiveWhRes = await worker.fetch(
      new Request(`${origin}/api/payments/paypal/live/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'paypal-auth-algo': 'SHA256withRSA',
          'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-LIVE',
          'paypal-transmission-id': 'tx-live-1',
          'paypal-transmission-sig': 'sig-live-ok',
          'paypal-transmission-time': '2026-05-01T12:00:00Z',
        },
        body: JSON.stringify({ id: 'EVT-LIVE-OK', event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-NONE' } }),
      }),
      env
    );
    assert.equal(validLiveWhRes.status, 200);
    const validLiveText = await validLiveWhRes.text();
    assert.equal(validLiveText.includes(liveSecret), false);
    assert.equal(validLiveText.includes(sandboxSecret), false);
    assert.equal(calledHosts.every((h) => h === 'api-m.paypal.com'), true);
  } finally {
    globalThis.fetch = originalFetch;
    rawDb.close();
  }
});
