import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNodeAuthService, parseCookies } from './server/authStore.ts';
import { createTransactionalEmailHooks } from './server/emailService.ts';
import type { UserPermissions, UserRole, UserStatus } from './src/types/nexus.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const eqArg = process.argv.find((arg) => arg.startsWith(prefix));
  return eqArg ? eqArg.slice(prefix.length) : undefined;
}

const IS_PROD = process.env.NODE_ENV === 'production';
const cliPort = Number(readCliArg('--port'));
const envPort = Number(process.env.PORT);
const PORT =
  Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : !IS_PROD
      ? Number.isFinite(envPort) && envPort > 0 && envPort !== 8080
        ? envPort
        : 3000
      : Number.isFinite(envPort) && envPort > 0
        ? envPort
        : 3000;
const HOST = readCliArg('--host') || process.env.HOST || '0.0.0.0';
const SESSION_COOKIE = 'nexus_session';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const dbPath = process.env.DATABASE_PATH?.trim() || path.join(__dirname, 'data', 'nexus-gateway.db');
const hasResendKey = Boolean(process.env.RESEND_API_KEY?.trim());
const allowPreviewCodes =
  process.env.ALLOW_DEV_MAIL_PREVIEW === 'true' || (!IS_PROD && !hasResendKey);

const { service } = createNodeAuthService({
  dbFilePath: dbPath,
  sessionSecret: SESSION_SECRET,
  adminBootstrapSecret: process.env.ADMIN_BOOTSTRAP_SECRET,
  allowPreviewCodes,
  emailHooks: createTransactionalEmailHooks({
    resendApiKey: process.env.RESEND_API_KEY,
    mailFrom: process.env.MAIL_FROM,
  }),
});

function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const addOrigin = (raw?: string) => {
    if (!raw) return;
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        origins.add(new URL(trimmed).origin);
      } catch {
        // Ignore invalid origin strings
      }
    }
  };
  addOrigin(process.env.APP_URL);
  addOrigin(process.env.ALLOWED_ORIGINS);
  return origins;
}

const configuredOrigins = buildAllowedOrigins();

function isOriginAllowed(origin: string | undefined, req: express.Request): boolean {
  if (!origin) return false;
  if (configuredOrigins.has(origin)) return true;

  try {
    const parsed = new URL(origin);
    const reqHost = req.headers['x-forwarded-host'] || req.headers.host;
    if (typeof reqHost === 'string' && parsed.host === reqHost.split(',')[0].trim()) {
      return true;
    }
    if (!IS_PROD && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    // Allow wildcard Cloudflare Pages preview URLs only when explicitly listed in ALLOWED_ORIGINS via *.pages.dev
    for (const item of (process.env.ALLOWED_ORIGINS ?? '').split(',')) {
      const pattern = item.trim();
      if (pattern.startsWith('https://*.') && parsed.protocol === 'https:') {
        const suffix = pattern.slice('https://*'.length);
        if (parsed.hostname.endsWith(suffix)) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function isHttpsRequest(req: express.Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return Boolean(req.secure || (IS_PROD && process.env.APP_URL?.startsWith('https://')));
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
  maxAgeSeconds?: number
): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (typeof maxAgeSeconds === 'number') {
    attrs.push(`Max-Age=${maxAgeSeconds}`);
  }
  if (secure) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function extractSessionToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE] || null;
}

function extractIpHint(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function extractUserAgent(req: express.Request): string | undefined {
  const customDevice = req.headers['x-nexus-device'];
  if (typeof customDevice === 'string' && customDevice.trim()) {
    return customDevice.trim();
  }
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua : undefined;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Strict CORS + Security Headers for /api/*
  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && isOriginAllowed(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-Nexus-Device'
      );
      res.setHeader('Vary', 'Origin');
    } else if (origin) {
      res.setHeader('Vary', 'Origin');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (req.method === 'OPTIONS') {
      res.status(origin && isOriginAllowed(origin, req) ? 204 : 403).end();
      return;
    }

    // CSRF protection for cookie-authenticated mutations
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const usesBearer =
      typeof req.headers.authorization === 'string' &&
      req.headers.authorization.startsWith('Bearer ');
    const hasCookie = Boolean(parseCookies(req.headers.cookie)[SESSION_COOKIE]);

    if (isMutation && hasCookie && !usesBearer) {
      const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
      const validOrigin = !origin || isOriginAllowed(origin, req);
      if (!hasCustomHeader && !validOrigin) {
        res.status(403).json({
          error: 'Requête refusée par la protection CSRF.',
          code: 'CSRF_FORBIDDEN',
        });
        return;
      }
    }

    next();
  });

  app.get('/api/health', async (_req, res) => {
    const adminStatus = await service.getAdminStatus();
    res.json({
      ok: true,
      service: 'NEXUS AI GATEWAY Auth Backend',
      database: 'sqlite',
      emailProvider: hasResendKey ? 'resend' : 'preview',
      hasAdmin: adminStatus.hasAdmin,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/auth/register', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.registerUser(
      {
        fullName: String(body.fullName ?? ''),
        email: String(body.email ?? ''),
        organization: String(body.organization ?? ''),
        password: String(body.password ?? ''),
        confirmPassword:
          body.confirmPassword !== undefined ? String(body.confirmPassword) : undefined,
      },
      { ipHint: extractIpHint(req) }
    );

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    res.status(201).json({
      user: result.user,
      requiresEmailVerification: true,
      emailDelivery: result.emailDelivery,
      ...(result.verificationPreviewCode
        ? { verificationPreviewCode: result.verificationPreviewCode }
        : {}),
    });
  });

  app.post('/api/auth/verify-email', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.verifyEmail(
      {
        email: String(body.email ?? ''),
        code: String(body.code ?? ''),
      },
      {
        userAgent: extractUserAgent(req),
        ipHint: extractIpHint(req),
      }
    );

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    setSessionCookie(req, res, result.sessionToken, 60 * 60 * 12);
    res.json({
      user: result.user,
      sessionToken: result.sessionToken,
      sessionId: result.sessionId,
    });
  });

  app.post('/api/auth/resend-verification', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.resendVerificationCode(String(body.email ?? ''), {
      ipHint: extractIpHint(req),
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    res.json({
      ok: true,
      emailDelivery: result.emailDelivery,
      ...(result.verificationPreviewCode
        ? { verificationPreviewCode: result.verificationPreviewCode }
        : {}),
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rememberMe = Boolean(body.rememberMe);
    const result = await service.authenticateUser(
      {
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        rememberMe,
      },
      {
        userAgent: extractUserAgent(req),
        ipHint: extractIpHint(req),
      }
    );

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    setSessionCookie(
      req,
      res,
      result.sessionToken,
      result.rememberMe ? result.ttlSeconds : undefined
    );
    res.json({
      user: result.user,
      sessionToken: result.sessionToken,
      sessionId: result.sessionId,
      rememberMe: result.rememberMe,
    });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const token = extractSessionToken(req);
    await service.revokeSessionByToken(token);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.requestPasswordReset(String(body.email ?? ''), {
      ipHint: extractIpHint(req),
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    res.json({
      ok: true,
      emailDelivery: result.emailDelivery,
      ...(result.resetPreviewCode ? { resetPreviewCode: result.resetPreviewCode } : {}),
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.resetPassword(
      {
        email: String(body.email ?? ''),
        code: String(body.code ?? ''),
        newPassword: String(body.newPassword ?? ''),
        confirmPassword:
          body.confirmPassword !== undefined ? String(body.confirmPassword) : undefined,
      },
      { ipHint: extractIpHint(req) }
    );

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      if (parseCookies(req.headers.cookie)[SESSION_COOKIE]) {
        clearSessionCookie(req, res);
      }
      res.json({ user: null });
      return;
    }
    res.json({ user: session.user, sessionId: session.sessionId });
  });

  app.patch('/api/auth/profile', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.updateOwnProfile(session.user.id, {
      fullName: String(body.fullName ?? ''),
      organization: String(body.organization ?? ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ user: result.user });
  });

  app.get('/api/auth/sessions', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const sessions = await service.listUserSessions(session.user.id, session.sessionId);
    res.json({ sessions });
  });

  app.delete('/api/auth/sessions/:sessionId', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await service.revokeUserSessionById(session.user.id, req.params.sessionId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/admin-status', async (_req, res) => {
    const status = await service.getAdminStatus();
    res.json(status);
  });

  app.post('/api/auth/claim-admin', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({
        error: 'Veuillez vous connecter avec un compte vérifié avant de réclamer le rôle administrateur.',
        code: 'UNAUTHORIZED',
      });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.claimAdminRole(
      session.user.id,
      typeof body.adminSecret === 'string' ? body.adminSecret : undefined
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ user: result.user });
  });

  app.get('/api/workspace', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const workspace = await service.getWorkspace(session.user.id);
    if (!workspace) {
      res.status(404).json({ error: 'Espace personnel introuvable.' });
      return;
    }
    res.json({ workspace });
  });

  app.put('/api/workspace', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Charge utile d’espace invalide.' });
      return;
    }
    const saved = await service.saveWorkspace(session.user.id, {
      agents: Array.isArray(body.agents) ? body.agents : [],
      policy: body.policy as never,
      approvals: Array.isArray(body.approvals) ? body.approvals : [],
      auditLogs: Array.isArray(body.auditLogs) ? body.auditLogs : [],
      settings: body.settings as never,
    });
    if (!saved.ok) {
      res.status(saved.status).json({ error: saved.error, code: saved.code });
      return;
    }
    res.json({ workspace: saved.workspace });
  });

  app.get('/api/admin/users', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await service.listAdminUsers(session.user.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ users: result.users });
  });

  app.patch('/api/admin/users/:userId/status', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const nextStatus = String(body.status ?? '') as UserStatus;
    const result = await service.updateUserStatusByAdmin(
      session.user.id,
      req.params.userId,
      nextStatus
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ user: result.user });
  });

  app.patch('/api/admin/users/:userId/access', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await service.updateUserAccessByAdmin(session.user.id, req.params.userId, {
      role: typeof body.role === 'string' ? (body.role as UserRole) : undefined,
      permissions:
        body.permissions && typeof body.permissions === 'object'
          ? (body.permissions as Partial<UserPermissions>)
          : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ user: result.user });
  });

  app.get('/api/admin/audit-logs', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await service.listAuthorizedAdminAuditLogs(session.user.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ logs: result.logs });
  });

  // Always return JSON for unknown /api routes rather than falling back to index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route API introuvable.', code: 'NOT_FOUND' });
  });

  const httpServer = http.createServer(app);
  const disableHmr = process.env.DISABLE_HMR === 'true';

  if (!IS_PROD) {
    const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: disableHmr ? true : { server: httpServer },
          hmr: !disableHmr,
          ws: disableHmr ? false : undefined,
        },
        appType: 'spa',
      })
    );

    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`NEXUS AI GATEWAY server listening on http://${HOST}:${PORT}`);
  });
}

startServer();
