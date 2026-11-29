import { NexusAuthService, parseCookies, type SqlDatabase } from './authCore';
import { createTransactionalEmailHooks } from '../server/emailService';
import type { UserPermissions, UserRole, UserStatus } from '../src/types/nexus';

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface EdgeEnv {
  DB?: D1Database;
  SESSION_SECRET?: string;
  ADMIN_BOOTSTRAP_SECRET?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  ALLOWED_ORIGINS?: string;
  APP_URL?: string;
  ALLOW_DEV_MAIL_PREVIEW?: string;
}

const SESSION_COOKIE = 'nexus_session';

function createD1Adapter(db: D1Database): SqlDatabase {
  return {
    async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
      return (await stmt.first<T>()) ?? null;
    },
    async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
      const res = await stmt.all<T>();
      return res.results ?? [];
    },
    async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
      const res = await stmt.run();
      return { changes: Number(res.meta?.changes ?? 0) };
    },
  };
}

function isOriginAllowed(origin: string | null, request: Request, env: EdgeEnv): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const reqUrl = new URL(request.url);
    if (parsed.origin === reqUrl.origin) return true;

    const rawList = [env.APP_URL, env.ALLOWED_ORIGINS].filter(Boolean).join(',');
    for (const item of rawList.split(',')) {
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('https://*.') && parsed.protocol === 'https:') {
        if (parsed.hostname.endsWith(trimmed.slice('https://*'.length))) return true;
      } else {
        try {
          if (new URL(trimmed).origin === parsed.origin) return true;
        } catch {
          // ignore
        }
      }
    }
  } catch {
    return false;
  }
  return false;
}

function buildCookieHeader(
  token: string,
  maxAgeSeconds: number | undefined,
  isHttps: boolean
): string {
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (typeof maxAgeSeconds === 'number') {
    attrs.push(`Max-Age=${maxAgeSeconds}`);
  }
  if (isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  return attrs.join('; ');
}

function extractToken(request: Request): string | null {
  const auth = request.headers.get('authorization');
  if (auth && auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  return cookies[SESSION_COOKIE] || null;
}

export async function handleEdgeApiRequest(request: Request, env: EdgeEnv): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const corsAllowed = isOriginAllowed(origin, request, env);
  const isHttps = url.protocol === 'https:';

  const baseHeaders = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    Vary: 'Origin',
  });

  if (origin && corsAllowed) {
    baseHeaders.set('Access-Control-Allow-Origin', origin);
    baseHeaders.set('Access-Control-Allow-Credentials', 'true');
    baseHeaders.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    baseHeaders.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-Nexus-Device'
    );
  }

  const jsonResponse = (data: unknown, status = 200, setCookie?: string): Response => {
    const headers = new Headers(baseHeaders);
    if (setCookie) headers.set('Set-Cookie', setCookie);
    return new Response(JSON.stringify(data), { status, headers });
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: corsAllowed ? 204 : 403, headers: baseHeaders });
  }

  if (!env.DB) {
    return jsonResponse(
      {
        error:
          'Base de données Cloudflare D1 (binding DB) non configurée sur ce Worker Cloudflare. Ajoutez [[d1_databases]] binding = "DB" et exécutez wrangler d1 migrations apply.',
        code: 'D1_NOT_BOUND',
      },
      503
    );
  }

  if (!env.SESSION_SECRET || env.SESSION_SECRET.trim().length < 16) {
    return jsonResponse(
      {
        error:
          'Variable secrète SESSION_SECRET manquante côté Cloudflare. Configurez SESSION_SECRET (min 32 caractères) via wrangler secret put SESSION_SECRET ou les variables Cloudflare.',
        code: 'SESSION_SECRET_MISSING',
      },
      503
    );
  }

  // CSRF validation for cookie-authenticated mutations
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  const hasBearer = Boolean(request.headers.get('authorization')?.startsWith('Bearer '));
  const hasCookie = Boolean(parseCookies(request.headers.get('cookie'))[SESSION_COOKIE]);
  if (isMutation && hasCookie && !hasBearer) {
    const hasCustomHeader = request.headers.get('x-requested-with') === 'XMLHttpRequest';
    if (!hasCustomHeader && !(origin && corsAllowed)) {
      return jsonResponse({ error: 'Requête refusée par la protection CSRF.', code: 'CSRF_FORBIDDEN' }, 403);
    }
  }

  const hasResend = Boolean(env.RESEND_API_KEY?.trim());
  const service = new NexusAuthService(createD1Adapter(env.DB), {
    sessionSecret: env.SESSION_SECRET.trim(),
    adminBootstrapSecret: env.ADMIN_BOOTSTRAP_SECRET,
    allowPreviewCodes: env.ALLOW_DEV_MAIL_PREVIEW === 'true',
    emailHooks: createTransactionalEmailHooks({
      resendApiKey: env.RESEND_API_KEY,
      mailFrom: env.MAIL_FROM,
    }),
  });

  const ipHint = request.headers.get('cf-connecting-ip') || 'unknown';
  const userAgent =
    request.headers.get('x-nexus-device') || request.headers.get('user-agent') || undefined;
  const pathname = url.pathname;

  const readJson = async (): Promise<Record<string, unknown>> => {
    try {
      return ((await request.json()) as Record<string, unknown>) ?? {};
    } catch {
      return {};
    }
  };

  if (pathname === '/api/health' && request.method === 'GET') {
    const adminStatus = await service.getAdminStatus();
    return jsonResponse({
      ok: true,
      service: 'NEXUS AI GATEWAY Cloudflare Worker Auth',
      database: 'cloudflare-d1',
      emailProvider: hasResend ? 'resend' : 'preview',
      hasAdmin: adminStatus.hasAdmin,
      timestamp: new Date().toISOString(),
    });
  }

  if (pathname === '/api/auth/register' && request.method === 'POST') {
    const body = await readJson();
    const res = await service.registerUser(
      {
        fullName: String(body.fullName ?? ''),
        email: String(body.email ?? ''),
        organization: String(body.organization ?? ''),
        password: String(body.password ?? ''),
        confirmPassword:
          body.confirmPassword !== undefined ? String(body.confirmPassword) : undefined,
      },
      { ipHint }
    );
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse(
      {
        user: res.user,
        requiresEmailVerification: true,
        emailDelivery: res.emailDelivery,
        ...(res.verificationPreviewCode ? { verificationPreviewCode: res.verificationPreviewCode } : {}),
      },
      201
    );
  }

  if (pathname === '/api/auth/verify-email' && request.method === 'POST') {
    const body = await readJson();
    const res = await service.verifyEmail(
      { email: String(body.email ?? ''), code: String(body.code ?? '') },
      { userAgent, ipHint }
    );
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse(
      { user: res.user, sessionToken: res.sessionToken, sessionId: res.sessionId },
      200,
      buildCookieHeader(res.sessionToken, 60 * 60 * 12, isHttps)
    );
  }

  if (pathname === '/api/auth/resend-verification' && request.method === 'POST') {
    const body = await readJson();
    const res = await service.resendVerificationCode(String(body.email ?? ''), { ipHint });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({
      ok: true,
      emailDelivery: res.emailDelivery,
      ...(res.verificationPreviewCode ? { verificationPreviewCode: res.verificationPreviewCode } : {}),
    });
  }

  if (pathname === '/api/auth/login' && request.method === 'POST') {
    const body = await readJson();
    const rememberMe = Boolean(body.rememberMe);
    const res = await service.authenticateUser(
      {
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        rememberMe,
      },
      { userAgent, ipHint }
    );
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse(
      {
        user: res.user,
        sessionToken: res.sessionToken,
        sessionId: res.sessionId,
        rememberMe: res.rememberMe,
      },
      200,
      buildCookieHeader(res.sessionToken, res.rememberMe ? res.ttlSeconds : undefined, isHttps)
    );
  }

  if (pathname === '/api/auth/logout' && request.method === 'POST') {
    await service.revokeSessionByToken(extractToken(request));
    return jsonResponse({ ok: true }, 200, buildCookieHeader('', 0, isHttps));
  }

  if (pathname === '/api/auth/forgot-password' && request.method === 'POST') {
    const body = await readJson();
    const res = await service.requestPasswordReset(String(body.email ?? ''), { ipHint });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({
      ok: true,
      emailDelivery: res.emailDelivery,
      ...(res.resetPreviewCode ? { resetPreviewCode: res.resetPreviewCode } : {}),
    });
  }

  if (pathname === '/api/auth/reset-password' && request.method === 'POST') {
    const body = await readJson();
    const res = await service.resetPassword(
      {
        email: String(body.email ?? ''),
        code: String(body.code ?? ''),
        newPassword: String(body.newPassword ?? ''),
        confirmPassword:
          body.confirmPassword !== undefined ? String(body.confirmPassword) : undefined,
      },
      { ipHint }
    );
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ ok: true }, 200, buildCookieHeader('', 0, isHttps));
  }

  if (pathname === '/api/auth/me' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ user: null });
    return jsonResponse({ user: session.user, sessionId: session.sessionId });
  }

  if (pathname === '/api/auth/profile' && request.method === 'PATCH') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const res = await service.updateOwnProfile(session.user.id, {
      fullName: String(body.fullName ?? ''),
      organization: String(body.organization ?? ''),
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ user: res.user });
  }

  if (pathname === '/api/auth/sessions' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const sessions = await service.listUserSessions(session.user.id, session.sessionId);
    return jsonResponse({ sessions });
  }

  if (pathname.startsWith('/api/auth/sessions/') && request.method === 'DELETE') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const sessionId = decodeURIComponent(pathname.slice('/api/auth/sessions/'.length));
    const res = await service.revokeUserSessionById(session.user.id, sessionId);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/auth/admin-status' && request.method === 'GET') {
    return jsonResponse(await service.getAdminStatus());
  }

  if (pathname === '/api/auth/claim-admin' && request.method === 'POST') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) {
      return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    }
    const body = await readJson();
    const res = await service.claimAdminRole(
      session.user.id,
      typeof body.adminSecret === 'string' ? body.adminSecret : undefined
    );
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ user: res.user });
  }

  if (pathname === '/api/workspace' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const workspace = await service.getWorkspace(session.user.id);
    if (!workspace) return jsonResponse({ error: 'Espace personnel introuvable.' }, 404);
    return jsonResponse({ workspace });
  }

  if (pathname === '/api/workspace' && request.method === 'PUT') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const saved = await service.saveWorkspace(session.user.id, {
      agents: Array.isArray(body.agents) ? body.agents : [],
      policy: body.policy as never,
      approvals: Array.isArray(body.approvals) ? body.approvals : [],
      auditLogs: Array.isArray(body.auditLogs) ? body.auditLogs : [],
      settings: body.settings as never,
    });
    if (!saved.ok) return jsonResponse({ error: saved.error, code: saved.code }, saved.status);
    return jsonResponse({ workspace: saved.workspace });
  }

  if (pathname === '/api/admin/users' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const res = await service.listAdminUsers(session.user.id);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ users: res.users });
  }

  const statusMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
  if (statusMatch && request.method === 'PATCH') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const targetUserId = decodeURIComponent(statusMatch[1]);
    const nextStatus = String(body.status ?? '') as UserStatus;
    const res = await service.updateUserStatusByAdmin(session.user.id, targetUserId, nextStatus);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ user: res.user });
  }

  const accessMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/access$/);
  if (accessMatch && request.method === 'PATCH') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const targetUserId = decodeURIComponent(accessMatch[1]);
    const res = await service.updateUserAccessByAdmin(session.user.id, targetUserId, {
      role: typeof body.role === 'string' ? (body.role as UserRole) : undefined,
      permissions:
        body.permissions && typeof body.permissions === 'object'
          ? (body.permissions as Partial<UserPermissions>)
          : undefined,
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ user: res.user });
  }

  if (pathname === '/api/admin/audit-logs' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const res = await service.listAuthorizedAdminAuditLogs(session.user.id);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ logs: res.logs });
  }

  return jsonResponse({ error: 'Route API introuvable.', code: 'NOT_FOUND' }, 404);
}
