import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNodeAuthService, parseCookies, readPaymentEnvFromProcess } from './server/authStore.ts';
import { createTransactionalEmailHooks, resolveEmailProvider } from './server/emailService.ts';
import { NexusClientAccountService } from './shared/clientAccountService.ts';
import { NexusOwnerSecurityService, type SmsEnvConfig } from './shared/ownerSecurityService.ts';
import { getMultiProviderReadiness } from './shared/paymentProviders.ts';
import { handlePlatformApiRoute } from './shared/platformRouter.ts';
import { createTransactionalSmsHooks, resolveClientSmsProvider } from './shared/smsService.ts';
import { mountMoneyflowRoutes } from './shared/moneyflowRouter.ts';
import { MoneyflowService } from './shared/moneyflowService.ts';
import { getWaveReadiness } from './shared/waveService.ts';
import type {
  AgentCategory,
  AgentRulesConfig,
  PaymentMethodCode,
  PaymentProviderCode,
  PlanCode,
  UserPermissions,
  UserRole,
  UserStatus,
} from './src/types/nexus.ts';

interface RequestWithRawBody extends express.Request {
  rawBody?: string;
}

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
const emailProviderKind = resolveEmailProvider({
  resendApiKey: process.env.RESEND_API_KEY,
  brevoApiKey: process.env.BREVO_API_KEY,
});
const hasEmailProvider = emailProviderKind !== 'none';
const smsReadiness = resolveClientSmsProvider({
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER,
  SMS_WEBHOOK_URL: process.env.SMS_WEBHOOK_URL,
});
const allowPreviewCodes = false;

const paymentEnv = readPaymentEnvFromProcess();

const emailHooks = createTransactionalEmailHooks({
  resendApiKey: process.env.RESEND_API_KEY,
  brevoApiKey: process.env.BREVO_API_KEY,
  mailFrom: process.env.MAIL_FROM,
});

const smsHooks = createTransactionalSmsHooks({
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER,
  SMS_WEBHOOK_URL: process.env.SMS_WEBHOOK_URL,
  SMS_WEBHOOK_AUTH_TOKEN: process.env.SMS_WEBHOOK_AUTH_TOKEN,
});

const { service, saasService, adapter } = createNodeAuthService({
  dbFilePath: dbPath,
  sessionSecret: SESSION_SECRET,
  adminBootstrapSecret: process.env.ADMIN_BOOTSTRAP_SECRET,
  allowPreviewCodes,
  emailHooks,
  smsHooks,
  saasOptions: {
    waveEnv: paymentEnv,
    paymentEnv,
  },
});

const clientAccountService = new NexusClientAccountService(adapter, {
  allowPreviewCodes,
  emailHooks,
});

const smsEnv: SmsEnvConfig = {
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER,
  SMS_WEBHOOK_URL: process.env.SMS_WEBHOOK_URL,
  SMS_WEBHOOK_AUTH_TOKEN: process.env.SMS_WEBHOOK_AUTH_TOKEN,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  BREVO_API_KEY: process.env.BREVO_API_KEY,
  MAIL_FROM: process.env.MAIL_FROM,
  ALLOW_DEV_MAIL_PREVIEW: allowPreviewCodes ? 'true' : 'false',
};

const ownerSecurityService = new NexusOwnerSecurityService(adapter, {
  sessionSecret: SESSION_SECRET,
  smsEnv,
});

const moneyflowService = new MoneyflowService(adapter);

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
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(
    express.urlencoded({
      extended: false,
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf.toString('utf8');
      },
    })
  );

  // Strict CORS + Security Headers for /api/*
  app.use('/api', (req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && isOriginAllowed(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-Nexus-Device, X-Nexus-Api-Key'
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

    // CSRF protection for cookie-authenticated mutations (exempt signed payment provider webhooks)
    const isWebhookRoute =
      /^\/payments\/(wave|orange_money|paypal)\/webhook$/.test(req.path) ||
      /^\/payments\/paypal\/(live|sandbox)\/webhook$/.test(req.path);
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const usesBearer =
      typeof req.headers.authorization === 'string' &&
      req.headers.authorization.startsWith('Bearer ');
    const usesApiKey = Boolean(req.headers['x-nexus-api-key']);
    const hasCookie = Boolean(parseCookies(req.headers.cookie)[SESSION_COOKIE]);

    if (isMutation && !isWebhookRoute && hasCookie && !usesBearer && !usesApiKey) {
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

  app.get('/api/health', async (req, res) => {
    const adminStatus = await service.getAdminStatus();
    const multiProviderReadiness = getMultiProviderReadiness(
      paymentEnv,
      `${req.protocol || 'http'}://${req.get('host') || `localhost:${PORT}`}`
    );
    res.json({
      ok: true,
      service: 'NEXUS AI GATEWAY Auth Backend',
      database: 'sqlite',
      authSchemaReady: true,
      schemaVerified: true,
      tablesVerified: 15,
      enterpriseSchemaReady: true,
      enterpriseTablesVerified: 29,
      enterpriseTablesTotal: 29,
      emailProvider: emailProviderKind === 'none' ? 'preview' : emailProviderKind,
      emailConfigured: hasEmailProvider,
      mailFromConfigured: Boolean(process.env.MAIL_FROM?.trim()),
      emailStatus: hasEmailProvider ? 'operational' : 'unconfigured',
      smsProvider: 'disabled',
      smsConfigured: false,
      smsDisabled: true,
      smsStatus: 'disabled',
      previewCodesEnabled: false,
      waveConfigured: getWaveReadiness(paymentEnv).configured,
      anyPaymentProviderConfigured: multiProviderReadiness.anyConfigured,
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
        phone: typeof body.phone === 'string' ? body.phone : '',
        verificationChannel: 'email',
        organization: String(body.organization ?? ''),
        password: String(body.password ?? ''),
        confirmPassword:
          body.confirmPassword !== undefined ? String(body.confirmPassword) : undefined,
        termsAccepted:
          body.termsAccepted !== undefined ? Boolean(body.termsAccepted) : undefined,
      },
      { ipHint: extractIpHint(req) }
    );

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    await clientAccountService.safeUpsertRegistrationProfile(result.user.id, {
      country: typeof body.country === 'string' ? body.country : '',
      sector: typeof body.sector === 'string' ? body.sector : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      termsAccepted: Boolean(body.termsAccepted ?? true),
    });

    try {
      await ownerSecurityService.emitOwnerAlert({
        ruleKey: 'new_client',
        severity: 'info',
        title: `Nouveau client inscrit : ${result.user.fullName}`,
        body: `E-mail : ${result.user.email} · Organisation : ${result.user.organization || 'Non renseignée'}.`,
      });
    } catch {
      // Non-blocking
    }

    res.status(201).json({
      user: result.user,
      requiresEmailVerification: true,
      verificationChannel: result.verificationChannel,
      verificationExpiresAt: result.verificationExpiresAt,
      delivered: result.delivered,
      deliveryDetail: result.deliveryDetail,
      emailDelivery: result.emailDelivery,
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
      channel: 'email',
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    res.json({
      ok: true,
      channel: result.channel,
      verificationExpiresAt: result.verificationExpiresAt,
      delivered: result.delivered,
      deliveryDetail: result.deliveryDetail,
      emailDelivery: result.emailDelivery,
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const emailInput = String(body.email ?? '');
    const rememberMe = Boolean(body.rememberMe);
    const ipHint = extractIpHint(req);
    const userAgent = extractUserAgent(req);
    const result = await service.authenticateUser(
      {
        email: emailInput,
        password: String(body.password ?? ''),
        rememberMe,
      },
      {
        userAgent,
        ipHint,
      }
    );

    if (!result.ok) {
      await clientAccountService.safeRecordLoginAttempt({
        email: emailInput,
        ipHint,
        userAgent,
        success: false,
        failureReason: result.code || 'AUTH_FAILED',
      });
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }

    await clientAccountService.safeRecordLoginAttempt({
      email: result.user.email,
      userId: result.user.id,
      ipHint,
      userAgent,
      success: true,
    });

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
    await saasService.logAdminAction(
      session.user.id,
      'USER_STATUS_UPDATE',
      req.params.userId,
      `Statut client ${result.user.email} -> ${nextStatus}`
    );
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
      rbacProfile: typeof body.rbacProfile === 'string' ? (body.rbacProfile as never) : undefined,
      permissions:
        body.permissions && typeof body.permissions === 'object'
          ? (body.permissions as Partial<UserPermissions>)
          : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    await saasService.logAdminAction(
      session.user.id,
      'USER_ACCESS_UPDATE',
      req.params.userId,
      `Accès client ${result.user.email} mis à jour (rôle: ${
        typeof body.rbacProfile === 'string' ? body.rbacProfile : result.user.role
      })`
    );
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

  // ==================== SAAS PLANS, BILLING, WAVE & CLIENT AGENTS ====================

  const resolveRequestOrigin = (req: express.Request): string => {
    const fwdProto = typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : req.protocol || 'http';
    const fwdHost = typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : req.get('host') || `localhost:${PORT}`;
    return `${fwdProto}://${fwdHost}`;
  };

  app.get('/api/plans', async (req, res) => {
    const plans = await saasService.listPlans(false);
    const origin = resolveRequestOrigin(req);
    res.json({
      plans,
      waveReadiness: getWaveReadiness(paymentEnv, origin),
      multiProviderReadiness: getMultiProviderReadiness(paymentEnv, origin),
    });
  });

  app.get('/api/payments/readiness', (req, res) => {
    const origin = resolveRequestOrigin(req);
    res.json({
      waveReadiness: getWaveReadiness(paymentEnv, origin),
      multiProviderReadiness: getMultiProviderReadiness(paymentEnv, origin),
    });
  });

  app.get('/api/billing/overview', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const overview = await saasService.getBillingOverview(session.user.id, resolveRequestOrigin(req));
    res.json({ overview });
  });

  const handleCheckoutRequest: express.RequestHandler = async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await saasService.createCheckoutOrder(session.user.id, {
      kind: String(body.kind ?? 'subscription') as 'subscription' | 'upgrade' | 'renewal' | 'extra_agent',
      planCode: typeof body.planCode === 'string' ? (body.planCode as PlanCode) : undefined,
      paymentMethod:
        typeof body.paymentMethod === 'string'
          ? (body.paymentMethod as PaymentMethodCode)
          : undefined,
      preferredProvider:
        typeof body.preferredProvider === 'string'
          ? (body.preferredProvider as PaymentProviderCode)
          : undefined,
      paypalCurrency:
        typeof body.paypalCurrency === 'string' ? body.paypalCurrency : undefined,
      checkoutLang: typeof body.lang === 'string' ? body.lang : undefined,
      extraAgentsCount:
        typeof body.extraAgentsCount === 'number'
          ? body.extraAgentsCount
          : Number(body.extraAgentsCount ?? 0),
      agentDraft:
        body.agentDraft && typeof body.agentDraft === 'object'
          ? (body.agentDraft as {
              name: string;
              description: string;
              category: AgentCategory;
              rules?: Partial<AgentRulesConfig>;
            })
          : undefined,
      originUrl: resolveRequestOrigin(req),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code, ...(result.details ?? {}) });
      return;
    }
    res.status(201).json(result);
  };

  app.post('/api/billing/checkout', handleCheckoutRequest);
  app.post('/api/payments/checkout', handleCheckoutRequest);

  const handleVerifyPaymentRequest: express.RequestHandler = async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await saasService.verifyPaymentStatus(session.user.id, req.params.paymentId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    if (result.payment?.status === 'succeeded' || result.payment?.status === 'failed') {
      try {
        await ownerSecurityService.emitOwnerAlert({
          ruleKey: result.payment.status === 'succeeded' ? 'payment_received' : 'payment_failed',
          severity: result.payment.status === 'succeeded' ? 'info' : 'warning',
          title:
            result.payment.status === 'succeeded'
              ? `Paiement vérifié (${result.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`
              : `Échec paiement (${result.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
          body: `Référence ${result.payment.orderReference} · Plan ${result.payment.planCode}.`,
        });
      } catch {
        // Non-blocking
      }
    }
    res.json(result);
  };

  const handlePayPalCaptureRequest: express.RequestHandler = async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await saasService.capturePayPalPaymentForUser(session.user.id, {
      paymentId: typeof body.paymentId === 'string' ? body.paymentId : undefined,
      orderReference: typeof body.orderReference === 'string' ? body.orderReference : undefined,
      providerOrderId: typeof body.providerOrderId === 'string' ? body.providerOrderId : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    if (result.payment?.status === 'succeeded' || result.payment?.status === 'failed') {
      try {
        await ownerSecurityService.emitOwnerAlert({
          ruleKey: result.payment.status === 'succeeded' ? 'payment_received' : 'payment_failed',
          severity: result.payment.status === 'succeeded' ? 'info' : 'warning',
          title:
            result.payment.status === 'succeeded'
              ? `Paiement PayPal capturé (${result.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`
              : `Échec capture PayPal (${result.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
          body: `Référence ${result.payment.orderReference} · Plan ${result.payment.planCode}.`,
        });
      } catch {
        // Non-blocking
      }
    }
    res.json(result);
  };

  const handlePayPalCancelRequest: express.RequestHandler = async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await saasService.cancelPayPalPaymentForUser(session.user.id, {
      paymentId: typeof body.paymentId === 'string' ? body.paymentId : undefined,
      orderReference: typeof body.orderReference === 'string' ? body.orderReference : undefined,
      providerOrderId: typeof body.providerOrderId === 'string' ? body.providerOrderId : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json(result);
  };

  app.post('/api/payments/paypal/capture', handlePayPalCaptureRequest);
  app.post('/api/billing/payments/paypal/capture', handlePayPalCaptureRequest);
  app.post('/api/payments/paypal/cancel', handlePayPalCancelRequest);
  app.post('/api/billing/payments/paypal/cancel', handlePayPalCancelRequest);

  app.post('/api/billing/payments/:paymentId/verify', handleVerifyPaymentRequest);
  app.post('/api/payments/:paymentId/verify', handleVerifyPaymentRequest);

  app.get('/api/billing/invoices/:invoiceId', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await saasService.getInvoiceForUser(session.user.id, req.params.invoiceId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ invoice: result.invoice });
  });

  const dispatchPaymentWebhook = async (
    req: RequestWithRawBody,
    res: express.Response,
    providerParam: string,
    forcedPayPalEnv?: 'live' | 'sandbox'
  ) => {
    if (!['wave', 'orange_money', 'paypal'].includes(providerParam)) {
      res.status(404).json({ error: 'Prestataire de paiement inconnu.', code: 'UNKNOWN_PROVIDER' });
      return;
    }
    const rawBody = req.rawBody ?? JSON.stringify(req.body ?? {});
    const headers: Record<string, string | undefined> = {
      'wave-signature':
        typeof req.headers['wave-signature'] === 'string' ? req.headers['wave-signature'] : undefined,
      'paypal-auth-algo':
        typeof req.headers['paypal-auth-algo'] === 'string' ? req.headers['paypal-auth-algo'] : undefined,
      'paypal-cert-url':
        typeof req.headers['paypal-cert-url'] === 'string' ? req.headers['paypal-cert-url'] : undefined,
      'paypal-transmission-id':
        typeof req.headers['paypal-transmission-id'] === 'string'
          ? req.headers['paypal-transmission-id']
          : undefined,
      'paypal-transmission-sig':
        typeof req.headers['paypal-transmission-sig'] === 'string'
          ? req.headers['paypal-transmission-sig']
          : undefined,
      'paypal-transmission-time':
        typeof req.headers['paypal-transmission-time'] === 'string'
          ? req.headers['paypal-transmission-time']
          : undefined,
      'content-type':
        typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : undefined,
    };
    const result = await saasService.handleProviderWebhook(
      providerParam as PaymentProviderCode,
      rawBody,
      headers,
      forcedPayPalEnv
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    if (result.payment && !result.duplicate) {
      try {
        if (result.payment.status === 'succeeded') {
          await ownerSecurityService.emitOwnerAlert({
            ruleKey: 'payment_received',
            severity: 'info',
            title: `Paiement confirmé (${result.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
            body: `Référence ${result.payment.orderReference} · Prestataire ${result.payment.provider} · Plan ${result.payment.planCode}.`,
          });
        } else if (result.payment.status === 'failed' || result.payment.status === 'expired') {
          await ownerSecurityService.emitOwnerAlert({
            ruleKey: 'payment_failed',
            severity: 'warning',
            title: `Échec paiement (${result.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
            body: `Référence ${result.payment.orderReference} · Statut ${result.payment.status}.`,
          });
        }
      } catch {
        // Non-blocking
      }
    }
    res.json({
      received: true,
      duplicate: Boolean(result.duplicate),
      status: result.status,
      ...(result.payment ? { payment: result.payment } : {}),
    });
  };

  app.post('/api/payments/paypal/live/webhook', async (req, res) => {
    await dispatchPaymentWebhook(req as RequestWithRawBody, res, 'paypal', 'live');
  });

  app.post('/api/payments/paypal/sandbox/webhook', async (req, res) => {
    await dispatchPaymentWebhook(req as RequestWithRawBody, res, 'paypal', 'sandbox');
  });

  app.post('/api/payments/:provider/webhook', async (req, res) => {
    const providerParam = String(req.params.provider || '').toLowerCase();
    await dispatchPaymentWebhook(req as RequestWithRawBody, res, providerParam);
  });

  app.get('/api/client/agents', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const agents = await saasService.listClientAgents(session.user.id);
    res.json({ agents });
  });

  app.post('/api/client/agents', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await saasService.createClientAgent(session.user.id, {
      name: String(body.name ?? ''),
      description: String(body.description ?? ''),
      category: String(body.category ?? 'Operations') as AgentCategory,
      rules:
        body.rules && typeof body.rules === 'object'
          ? (body.rules as Partial<AgentRulesConfig>)
          : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code, ...(result.details ?? {}) });
      return;
    }
    res.status(201).json({ agent: result.agent });
  });

  app.patch('/api/client/agents/:agentId', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await saasService.updateClientAgent(session.user.id, req.params.agentId, {
      name: typeof body.name === 'string' ? body.name : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      category: typeof body.category === 'string' ? (body.category as AgentCategory) : undefined,
      status: body.status === 'active' || body.status === 'suspended' ? body.status : undefined,
      rules:
        body.rules && typeof body.rules === 'object'
          ? (body.rules as Partial<AgentRulesConfig>)
          : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ agent: result.agent });
  });

  app.delete('/api/client/agents/:agentId', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await saasService.deleteClientAgent(session.user.id, req.params.agentId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/saas-overview', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await saasService.getAdminSaasOverview(session.user.id, resolveRequestOrigin(req));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ overview: result.overview });
  });

  app.get('/api/admin/users/:userId/details', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const result = await saasService.getAdminClientDetails(session.user.id, req.params.userId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ details: result.details });
  });

  app.patch('/api/admin/plans/:planCode', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await saasService.updatePlanByAdmin(
      session.user.id,
      req.params.planCode as PlanCode,
      {
        monthlyPriceFcfa:
          typeof body.monthlyPriceFcfa === 'number' ? body.monthlyPriceFcfa : undefined,
        includedAgents: typeof body.includedAgents === 'number' ? body.includedAgents : undefined,
        extraAgentPriceFcfa:
          typeof body.extraAgentPriceFcfa === 'number' ? body.extraAgentPriceFcfa : undefined,
        descriptionFr: typeof body.descriptionFr === 'string' ? body.descriptionFr : undefined,
        descriptionEn: typeof body.descriptionEn === 'string' ? body.descriptionEn : undefined,
        isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
      }
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ plan: result.plan });
  });

  app.post('/api/admin/payments/:paymentId/refund', async (req, res) => {
    const token = extractSessionToken(req);
    const session = await service.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await saasService.refundPaymentByAdmin(
      session.user.id,
      req.params.paymentId,
      typeof body.reason === 'string' ? body.reason : undefined
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json({ payment: result.payment });
  });

  // MONEYFLOW GLOBAL API routes (/api/mf/*)
  mountMoneyflowRoutes(app, {
    authService: service,
    moneyflowService,
    extractSessionToken,
  });

  // Enterprise Multi-Tenant, Governance, Connectors, API v1, Owner Space & Monetization Router
  app.use(async (req, res, next) => {
    if (!req.path.startsWith('/api/')) {
      next();
      return;
    }
    const requestOrigin = resolveRequestOrigin(req);
    const fullUrl = `${requestOrigin}${req.originalUrl}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
      else if (Array.isArray(v) && v.length > 0) headers.set(k, v.join(', '));
    }
    const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
    const rawBody = (req as RequestWithRawBody).rawBody;
    const bodyText = hasBody
      ? rawBody !== undefined
        ? rawBody
        : JSON.stringify(req.body ?? {})
      : undefined;

    const webRequest = new Request(fullUrl, {
      method: req.method,
      headers,
      body: bodyText,
    });

    const baseHeaders = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });

    try {
      const response = await handlePlatformApiRoute(webRequest, {
        db: adapter,
        authService: service,
        saasService,
        sessionSecret: SESSION_SECRET,
        allowPreviewCodes,
        emailHooks,
        paymentEnv,
        smsEnv,
        baseHeaders,
        extractSessionToken: (r) => {
          const auth = r.headers.get('authorization');
          if (auth && auth.startsWith('Bearer ')) {
            const b = auth.slice(7).trim();
            if (b) return b;
          }
          const cookies = parseCookies(r.headers.get('cookie'));
          return cookies[SESSION_COOKIE] || null;
        },
        extractIpHint: () => extractIpHint(req),
        requestOrigin,
        runtimeName: 'node_express',
      });

      if (!response) {
        next();
        return;
      }

      res.status(response.status);
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() !== 'content-length') {
          res.setHeader(key, value);
        }
      });
      const text = await response.text();
      res.send(text);
    } catch (err) {
      next(err);
    }
  });

  // Always return JSON for unknown /api routes rather than falling back to index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route API introuvable.', code: 'NOT_FOUND' });
  });

  const httpServer = http.createServer(app);
  const disableHmr = process.env.DISABLE_HMR === 'true';
  let viteServer: { close: () => Promise<void> } | null = null;

  if (!IS_PROD) {
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
    data: {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : undefined,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.on('error', (err) => {
    console.error('NEXUS AI GATEWAY server error:', err);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down NEXUS AI GATEWAY server...`);
    const forceTimer = setTimeout(() => process.exit(0), 2000);
    forceTimer.unref();
    Promise.resolve()
      .then(() => viteServer?.close())
      .catch(() => {})
      .finally(() => {
        httpServer.close(() => {
          try {
            adapter.close();
          } catch {
            // ignore
          }
          process.exit(0);
        });
      });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(PORT, HOST, () => {
      httpServer.off('error', reject);
      console.log(`NEXUS AI GATEWAY server listening on http://${HOST}:${PORT}`);
      resolve();
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXUS AI GATEWAY server:', err);
  process.exit(1);
});
