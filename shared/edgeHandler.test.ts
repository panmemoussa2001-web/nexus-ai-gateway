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

test('Worker detects partial migrations (e.g. missing 0004/0005) via /api/health', async () => {
  const { d1, rawDb } = createSqliteD1Mock(false);
  try {
    const migrationsDir = path.resolve(process.cwd(), 'migrations');
    for (const file of ['0001_init.sql', '0002_governance_tables.sql', '0003_saas_billing_wave.sql']) {
      rawDb.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    }

    const res = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/health'),
      {
        DB: d1,
        SESSION_SECRET: TEST_SECRET,
        ASSETS: { fetch: async () => new Response('ok') },
      }
    );
    assert.equal(res.status, 503);
    const body = (await res.json()) as { code?: string; missingTables?: string[] };
    assert.equal(body.code, 'D1_MIGRATIONS_PENDING');
    assert.deepEqual(body.missingTables, ['admin_activity_logs']);
  } finally {
    rawDb.close();
  }
});

test('Worker Edge Auth, D1 persistence, cookie security, and static asset routing succeed end-to-end', async () => {
  const { d1, rawDb } = createSqliteD1Mock(true);
  let assetsCalls = 0;
  const env: EdgeEnv & { ASSETS: { fetch(req: Request): Promise<Response> } } = {
    DB: d1,
    SESSION_SECRET: TEST_SECRET,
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
    assert.ok(regBody.verificationPreviewCode);

    const verifyRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/verify-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'adama@example.sn',
          code: regBody.verificationPreviewCode,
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
    assert.ok(forgotJson.resetPreviewCode);

    const resetRes = await worker.fetch(
      new Request('https://nexus-ai-gateway.example.workers.dev/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://nexus-ai-gateway.example.workers.dev',
        },
        body: JSON.stringify({
          email: 'adama@example.sn',
          code: forgotJson.resetPreviewCode,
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
