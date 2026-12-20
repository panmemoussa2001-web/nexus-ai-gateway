import { NexusAuthService, parseCookies, type SqlDatabase } from './authCore';
import { NexusClientAccountService } from './clientAccountService';
import { safeLogVerificationDelivery } from './controlCenterService';
import { NexusOwnerSecurityService, type SmsEnvConfig } from './ownerSecurityService';
import { getMultiProviderReadiness, type PaymentEnvConfig } from './paymentProviders';
import { handlePlatformApiRoute } from './platformRouter';
import { NexusSaasService } from './saasService';
import { createTransactionalSmsHooks, resolveClientSmsProvider } from './smsService';
import { getWaveReadiness } from './waveService';
import { createTransactionalEmailHooks, resolveEmailProvider } from '../server/emailService';
import type {
  AgentCategory,
  AgentRulesConfig,
  PaymentMethodCode,
  PaymentProviderCode,
  PlanCode,
  UserPermissions,
  UserRole,
  UserStatus,
} from '../src/types/nexus';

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
  BREVO_API_KEY?: string;
  MAIL_FROM?: string;
  ALLOWED_ORIGINS?: string;
  APP_URL?: string;
  ALLOW_DEV_MAIL_PREVIEW?: string;
  MERCHANT_PAYOUT_PHONE?: string;
  WAVE_API_KEY?: string;
  WAVE_WEBHOOK_SECRET?: string;
  ORANGE_MONEY_CLIENT_ID?: string;
  ORANGE_MONEY_CLIENT_SECRET?: string;
  ORANGE_MONEY_MERCHANT_KEY?: string;
  ORANGE_MONEY_ENV?: string;
  PAYPAL_CLIENT_ID?: string;
  PAYPAL_CLIENT_SECRET?: string;
  PAYPAL_WEBHOOK_ID?: string;
  PAYPAL_LIVE_CLIENT_ID?: string;
  PAYPAL_LIVE_CLIENT_SECRET?: string;
  PAYPAL_LIVE_WEBHOOK_ID?: string;
  PAYPAL_ENV?: string;
  PAYPAL_CURRENCY?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM_NUMBER?: string;
  SMS_WEBHOOK_URL?: string;
  SMS_WEBHOOK_AUTH_TOKEN?: string;
}

const SESSION_COOKIE = 'nexus_session';

function normalizeD1Params(params: unknown[]): unknown[] {
  return params.map((value) => (value === undefined ? null : value));
}

function createD1Adapter(db: D1Database): SqlDatabase {
  return {
    async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const bound = normalizeD1Params(params);
      const stmt = bound.length > 0 ? db.prepare(sql).bind(...bound) : db.prepare(sql);
      return (await stmt.first<T>()) ?? null;
    },
    async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const bound = normalizeD1Params(params);
      const stmt = bound.length > 0 ? db.prepare(sql).bind(...bound) : db.prepare(sql);
      const res = await stmt.all<T>();
      return res.results ?? [];
    },
    async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const bound = normalizeD1Params(params);
      const stmt = bound.length > 0 ? db.prepare(sql).bind(...bound) : db.prepare(sql);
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
      'Content-Type, Authorization, X-Requested-With, X-Nexus-Device, X-Nexus-Api-Key'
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

  const sessionSecret = typeof env.SESSION_SECRET === 'string' ? env.SESSION_SECRET.trim() : '';
  if (sessionSecret.length < 16) {
    return jsonResponse(
      {
        error:
          'Variable secrète SESSION_SECRET manquante ou trop courte côté Cloudflare (min 16 caractères, 32 recommandés). Ajoutez-la dans Cloudflare Workers → nexus-ai-gateway → Settings → Variables and Secrets (Production, pas uniquement dans Build variables ou GitHub) ou via `npx wrangler secret put SESSION_SECRET`.',
        code: 'SESSION_SECRET_MISSING',
      },
      503
    );
  }

  try {
  // CSRF validation for cookie-authenticated mutations (exempt signed payment provider webhooks)
  const pathname = url.pathname;
  const isWebhookRoute =
    /^\/api\/payments\/(wave|orange_money|paypal)\/webhook$/.test(pathname) ||
    /^\/api\/payments\/paypal\/(live|sandbox)\/webhook$/.test(pathname);
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  const hasBearer = Boolean(request.headers.get('authorization')?.startsWith('Bearer '));
  const hasApiKey = Boolean(request.headers.get('x-nexus-api-key'));
  const hasCookie = Boolean(parseCookies(request.headers.get('cookie'))[SESSION_COOKIE]);
  if (isMutation && !isWebhookRoute && hasCookie && !hasBearer && !hasApiKey) {
    const hasCustomHeader = request.headers.get('x-requested-with') === 'XMLHttpRequest';
    if (!hasCustomHeader && !(origin && corsAllowed)) {
      return jsonResponse({ error: 'Requête refusée par la protection CSRF.', code: 'CSRF_FORBIDDEN' }, 403);
    }
  }

  const emailProviderKind = resolveEmailProvider({
    resendApiKey: env.RESEND_API_KEY,
    brevoApiKey: env.BREVO_API_KEY,
  });
  const emailConfigured = emailProviderKind !== 'none';
  const smsReadiness = resolveClientSmsProvider({
    TWILIO_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: env.TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER: env.TWILIO_FROM_NUMBER,
    SMS_WEBHOOK_URL: env.SMS_WEBHOOK_URL,
  });

  const sqlAdapter = createD1Adapter(env.DB);
  const emailHooks = createTransactionalEmailHooks({
    resendApiKey: env.RESEND_API_KEY,
    brevoApiKey: env.BREVO_API_KEY,
    mailFrom: env.MAIL_FROM,
  });
  const smsHooks = createTransactionalSmsHooks({
    TWILIO_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: env.TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER: env.TWILIO_FROM_NUMBER,
    SMS_WEBHOOK_URL: env.SMS_WEBHOOK_URL,
    SMS_WEBHOOK_AUTH_TOKEN: env.SMS_WEBHOOK_AUTH_TOKEN,
  });
  const service = new NexusAuthService(sqlAdapter, {
    sessionSecret,
    adminBootstrapSecret: env.ADMIN_BOOTSTRAP_SECRET,
    allowPreviewCodes: false,
    emailHooks,
    onCodeDelivery: async (evt) => {
      await safeLogVerificationDelivery(sqlAdapter, {
        userId: evt.userId ?? null,
        codeType: evt.codeType,
        channel: evt.delivered ? 'email' : evt.channel === 'preview' ? 'preview' : 'email',
        recipient: evt.recipientEmail,
        recipientKind: 'email',
        status: evt.delivered
          ? 'sent'
          : emailConfigured
            ? 'failed'
            : 'provider_not_configured',
        provider: evt.channel === 'preview' ? 'none' : evt.channel,
        errorDetail:
          evt.detail ??
          (evt.delivered
            ? 'Code transmis via fournisseur e-mail réel'
            : 'RESEND_API_KEY / BREVO_API_KEY absent côté Worker'),
      });
    },
  });
  const clientAccountService = new NexusClientAccountService(sqlAdapter, {
    allowPreviewCodes: false,
    emailHooks,
  });
  const paymentEnv: PaymentEnvConfig = {
    APP_URL: env.APP_URL,
    MERCHANT_PAYOUT_PHONE: env.MERCHANT_PAYOUT_PHONE,
    WAVE_API_KEY: env.WAVE_API_KEY,
    WAVE_WEBHOOK_SECRET: env.WAVE_WEBHOOK_SECRET,
    ORANGE_MONEY_CLIENT_ID: env.ORANGE_MONEY_CLIENT_ID,
    ORANGE_MONEY_CLIENT_SECRET: env.ORANGE_MONEY_CLIENT_SECRET,
    ORANGE_MONEY_MERCHANT_KEY: env.ORANGE_MONEY_MERCHANT_KEY,
    ORANGE_MONEY_ENV: env.ORANGE_MONEY_ENV,
    PAYPAL_CLIENT_ID: env.PAYPAL_CLIENT_ID,
    PAYPAL_CLIENT_SECRET: env.PAYPAL_CLIENT_SECRET,
    PAYPAL_WEBHOOK_ID: env.PAYPAL_WEBHOOK_ID,
    PAYPAL_LIVE_CLIENT_ID: env.PAYPAL_LIVE_CLIENT_ID,
    PAYPAL_LIVE_CLIENT_SECRET: env.PAYPAL_LIVE_CLIENT_SECRET,
    PAYPAL_LIVE_WEBHOOK_ID: env.PAYPAL_LIVE_WEBHOOK_ID,
    PAYPAL_ENV: env.PAYPAL_ENV,
    PAYPAL_CURRENCY: env.PAYPAL_CURRENCY,
  };
  const saasService = new NexusSaasService(sqlAdapter, { waveEnv: paymentEnv, paymentEnv });
  const smsEnv: SmsEnvConfig = {
    TWILIO_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: env.TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER: env.TWILIO_FROM_NUMBER,
    SMS_WEBHOOK_URL: env.SMS_WEBHOOK_URL,
    SMS_WEBHOOK_AUTH_TOKEN: env.SMS_WEBHOOK_AUTH_TOKEN,
    RESEND_API_KEY: env.RESEND_API_KEY,
    BREVO_API_KEY: env.BREVO_API_KEY,
    MAIL_FROM: env.MAIL_FROM,
    ALLOW_DEV_MAIL_PREVIEW: 'false',
  };
  const ownerSecurityService = new NexusOwnerSecurityService(sqlAdapter, {
    sessionSecret,
    smsEnv,
  });

  const ipHint = request.headers.get('cf-connecting-ip') || 'unknown';
  const userAgent =
    request.headers.get('x-nexus-device') || request.headers.get('user-agent') || undefined;
  const requestOrigin = url.origin;

  // Payment provider webhooks MUST read exact raw payload before any parsing
  const paypalEnvWebhookMatch = pathname.match(/^\/api\/payments\/paypal\/(live|sandbox)\/webhook$/);
  const webhookMatch = pathname.match(/^\/api\/payments\/(wave|orange_money|paypal)\/webhook$/);
  if ((webhookMatch || paypalEnvWebhookMatch) && request.method === 'POST') {
    const provider: PaymentProviderCode = paypalEnvWebhookMatch
      ? 'paypal'
      : (webhookMatch![1] as PaymentProviderCode);
    const forcedPayPalEnv = paypalEnvWebhookMatch
      ? (paypalEnvWebhookMatch[1] as 'live' | 'sandbox')
      : undefined;
    const rawBody = await request.text();
    const res = await saasService.handleProviderWebhook(
      provider,
      rawBody,
      {
        'wave-signature': request.headers.get('wave-signature') ?? undefined,
        'paypal-auth-algo': request.headers.get('paypal-auth-algo') ?? undefined,
        'paypal-cert-url': request.headers.get('paypal-cert-url') ?? undefined,
        'paypal-transmission-id': request.headers.get('paypal-transmission-id') ?? undefined,
        'paypal-transmission-sig': request.headers.get('paypal-transmission-sig') ?? undefined,
        'paypal-transmission-time': request.headers.get('paypal-transmission-time') ?? undefined,
        'content-type': request.headers.get('content-type') ?? undefined,
      },
      forcedPayPalEnv
    );
    if (!res.ok) {
      return jsonResponse({ error: res.error, code: res.code }, res.status);
    }
    if (res.payment && !res.duplicate) {
      try {
        if (res.payment.status === 'succeeded') {
          await ownerSecurityService.emitOwnerAlert({
            ruleKey: 'payment_received',
            severity: 'info',
            title: `Paiement confirmé (${res.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
            body: `Référence ${res.payment.orderReference} · Prestataire ${res.payment.provider} · Plan ${res.payment.planCode}.`,
          });
        } else if (res.payment.status === 'failed' || res.payment.status === 'expired') {
          await ownerSecurityService.emitOwnerAlert({
            ruleKey: 'payment_failed',
            severity: 'warning',
            title: `Échec paiement (${res.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
            body: `Référence ${res.payment.orderReference} · Statut ${res.payment.status}.`,
          });
        }
      } catch {
        // Non-blocking when enterprise 0009 migration is not yet applied
      }
    }
    return jsonResponse({
      received: true,
      duplicate: Boolean(res.duplicate),
      status: res.status,
      ...(res.payment ? { payment: res.payment } : {}),
    });
  }

  const readJson = async (): Promise<Record<string, unknown>> => {
    try {
      return ((await request.json()) as Record<string, unknown>) ?? {};
    } catch {
      return {};
    }
  };

  if (pathname === '/api/health' && request.method === 'GET') {
    const coreAuthSchema: Record<'users' | 'sessions' | 'workspaces' | 'rate_limits', readonly string[]> = {
      users: [
        'id',
        'full_name',
        'email',
        'organization',
        'password_hash',
        'role',
        'permissions_json',
        'status',
        'email_verified',
        'email_verification_hash',
        'email_verification_expires_at',
        'password_reset_hash',
        'password_reset_expires_at',
        'created_at',
        'updated_at',
        'last_login_at',
      ],
      sessions: [
        'id',
        'user_id',
        'token_hash',
        'device_label',
        'ip_hint',
        'created_at',
        'last_seen_at',
        'expires_at',
        'revoked_at',
      ],
      workspaces: [
        'user_id',
        'agents_json',
        'policy_json',
        'approvals_json',
        'audit_logs_json',
        'settings_json',
        'updated_at',
      ],
      rate_limits: ['bucket_key', 'attempts', 'window_start_ms', 'blocked_until_ms'],
    };
    const requiredAuthTables = Object.keys(coreAuthSchema) as Array<keyof typeof coreAuthSchema>;
    const extendedTables = [
      'ai_agents',
      'security_policies',
      'approval_requests',
      'audit_logs',
      'plans',
      'subscriptions',
      'agents',
      'payments',
      'invoices',
      'payment_events',
      'admin_activity_logs',
    ] as const;

    const existingRows = await sqlAdapter.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table'"
    );
    const existingSet = new Set(existingRows.map((row) => row.name));
    const missingAuthTables = requiredAuthTables.filter((tableName) => !existingSet.has(tableName));

    const missingAuthColumns: string[] = [];
    for (const tableName of requiredAuthTables) {
      if (!existingSet.has(tableName)) continue;
      const colRows = await sqlAdapter.all<{ name: string }>(`PRAGMA table_info(${tableName})`);
      const existingCols = new Set(colRows.map((col) => col.name));
      for (const expectedCol of coreAuthSchema[tableName]) {
        if (!existingCols.has(expectedCol)) {
          missingAuthColumns.push(`${tableName}.${expectedCol}`);
        }
      }
    }

    if (missingAuthTables.length > 0 || missingAuthColumns.length > 0) {
      const details: string[] = [];
      if (missingAuthTables.length > 0) {
        details.push(`tables manquantes : ${missingAuthTables.join(', ')}`);
      }
      if (missingAuthColumns.length > 0) {
        details.push(`colonnes manquantes : ${missingAuthColumns.join(', ')}`);
      }
      return jsonResponse(
        {
          error: `Base Cloudflare D1 connectée, mais schéma d’authentification incomplet (${details.join(' ; ')}).`,
          code: 'D1_MIGRATIONS_PENDING',
          missingTables: missingAuthTables,
          missingColumns: missingAuthColumns,
        },
        503
      );
    }

    const missingOptionalTables = extendedTables.filter((tableName) => !existingSet.has(tableName));
    const missingOptionalColumns: string[] = [];
    if (existingSet.has('users')) {
      const userColRows = await sqlAdapter.all<{ name: string }>('PRAGMA table_info(users)');
      const userCols = new Set(userColRows.map((col) => col.name));
      for (const col of ['phone', 'verification_channel', 'phone_verified']) {
        if (!userCols.has(col)) {
          missingOptionalColumns.push(`users.${col}`);
        }
      }
    }
    if (existingSet.has('api_keys')) {
      const apiKeyColRows = await sqlAdapter.all<{ name: string }>('PRAGMA table_info(api_keys)');
      const apiKeyCols = new Set(apiKeyColRows.map((col) => col.name));
      if (!apiKeyCols.has('agent_id')) {
        missingOptionalColumns.push('api_keys.agent_id');
      }
    }
    if (existingSet.has('payments')) {
      const paymentColRows = await sqlAdapter.all<{ name: string }>('PRAGMA table_info(payments)');
      const paymentCols = new Set(paymentColRows.map((col) => col.name));
      for (const col of ['payment_method', 'provider_capture_id', 'refund_reference', 'refunded_at']) {
        if (!paymentCols.has(col)) {
          missingOptionalColumns.push(`payments.${col}`);
        }
      }
    }

    let fullSchemaVerified =
      missingOptionalTables.length === 0 && missingOptionalColumns.length === 0;

    if (fullSchemaVerified) {
      const plansCountRow = await sqlAdapter.get<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM plans WHERE code IN ('STARTER', 'PRO')"
      );
      if (Number(plansCountRow?.cnt ?? 0) < 2) {
        fullSchemaVerified = false;
      }
    }

    const enterpriseTables = [
      'organizations',
      'organization_members',
      'organization_invitations',
      'policy_versions',
      'gateway_actions',
      'governance_approval_requests',
      'audit_events',
      'integrations',
      'integration_logs',
      'api_keys',
      'owner_security_settings',
      'owner_notifications',
      'contact_requests',
      'blocked_contact_identities',
      'approved_clients',
      'conversations',
      'messages',
      'service_catalog',
      'usage_records',
      'verification_delivery_logs',
      'notification_events',
      'notification_deliveries',
      'application_settings',
      'feature_flags',
      'application_settings_history',
      'plan_change_logs',
      'system_incidents',
      'user_profiles',
      'login_history',
    ] as const;
    const missingEnterpriseTables = enterpriseTables.filter((tableName) => !existingSet.has(tableName));
    const enterpriseTablesVerified = enterpriseTables.length - missingEnterpriseTables.length;

    const adminStatus = await service.getAdminStatus();
    const multiProviderReadiness = getMultiProviderReadiness(paymentEnv, requestOrigin);
    const tablesVerified =
      requiredAuthTables.length + (extendedTables.length - missingOptionalTables.length);

    return jsonResponse({
      ok: true,
      service: 'NEXUS AI GATEWAY Cloudflare Worker Auth',
      database: 'cloudflare-d1',
      authSchemaReady: true,
      schemaVerified: fullSchemaVerified,
      tablesVerified,
      missingOptionalTables,
      missingOptionalColumns,
      enterpriseSchemaReady: missingEnterpriseTables.length === 0,
      enterpriseTablesVerified,
      enterpriseTablesTotal: enterpriseTables.length,
      missingEnterpriseTables,
      emailProvider: emailProviderKind === 'none' ? 'preview' : emailProviderKind,
      emailConfigured,
      mailFromConfigured: Boolean(env.MAIL_FROM?.trim()),
      emailStatus: emailConfigured ? 'operational' : 'unconfigured',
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
  }

  if (pathname === '/api/auth/register' && request.method === 'POST') {
    const body = await readJson();
    const res = await service.registerUser(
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
      { ipHint }
    );
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    await clientAccountService.safeUpsertRegistrationProfile(res.user.id, {
      country: typeof body.country === 'string' ? body.country : '',
      sector: typeof body.sector === 'string' ? body.sector : '',
      phone: typeof body.phone === 'string' ? body.phone : '',
      termsAccepted: Boolean(body.termsAccepted ?? true),
    });
    try {
      await ownerSecurityService.emitOwnerAlert({
        ruleKey: 'new_client',
        severity: 'info',
        title: `Nouveau client inscrit : ${res.user.fullName}`,
        body: `E-mail : ${res.user.email} · Organisation : ${res.user.organization || 'Non renseignée'}.`,
      });
    } catch {
      // Non-blocking when enterprise 0009 migration is not yet applied
    }
    return jsonResponse(
      {
        user: res.user,
        requiresEmailVerification: true,
        verificationChannel: res.verificationChannel,
        verificationExpiresAt: res.verificationExpiresAt,
        delivered: res.delivered,
        deliveryDetail: res.deliveryDetail,
        emailDelivery: res.emailDelivery,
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
    const res = await service.resendVerificationCode(String(body.email ?? ''), {
      ipHint,
      channel: 'email',
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({
      ok: true,
      channel: res.channel,
      verificationExpiresAt: res.verificationExpiresAt,
      delivered: res.delivered,
      deliveryDetail: res.deliveryDetail,
      emailDelivery: res.emailDelivery,
    });
  }

  if (pathname === '/api/auth/login' && request.method === 'POST') {
    const body = await readJson();
    const emailInput = String(body.email ?? '');
    const rememberMe = Boolean(body.rememberMe);
    const res = await service.authenticateUser(
      {
        email: emailInput,
        password: String(body.password ?? ''),
        rememberMe,
      },
      { userAgent, ipHint }
    );
    if (!res.ok) {
      await clientAccountService.safeRecordLoginAttempt({
        email: emailInput,
        ipHint,
        userAgent,
        success: false,
        failureReason: res.code || 'AUTH_FAILED',
      });
      return jsonResponse({ error: res.error, code: res.code }, res.status);
    }
    await clientAccountService.safeRecordLoginAttempt({
      email: res.user.email,
      userId: res.user.id,
      ipHint,
      userAgent,
      success: true,
    });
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
    await saasService.logAdminAction(
      session.user.id,
      'USER_STATUS_UPDATE',
      targetUserId,
      `Statut client ${res.user.email} -> ${nextStatus}`
    );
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
      rbacProfile: typeof body.rbacProfile === 'string' ? (body.rbacProfile as never) : undefined,
      permissions:
        body.permissions && typeof body.permissions === 'object'
          ? (body.permissions as Partial<UserPermissions>)
          : undefined,
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    await saasService.logAdminAction(
      session.user.id,
      'USER_ACCESS_UPDATE',
      targetUserId,
      `Accès client ${res.user.email} mis à jour (rôle: ${
        typeof body.rbacProfile === 'string' ? body.rbacProfile : res.user.role
      })`
    );
    return jsonResponse({ user: res.user });
  }

  if (pathname === '/api/admin/audit-logs' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const res = await service.listAuthorizedAdminAuditLogs(session.user.id);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ logs: res.logs });
  }

  // ==================== SAAS PLANS, BILLING, WAVE & CLIENT AGENTS ====================

  if (pathname === '/api/plans' && request.method === 'GET') {
    try {
      const plans = await saasService.listPlans(false);
      return jsonResponse({
        plans,
        billingSchemaReady: true,
        waveReadiness: getWaveReadiness(paymentEnv, requestOrigin),
        multiProviderReadiness: getMultiProviderReadiness(paymentEnv, requestOrigin),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (/no such table/i.test(msg)) {
        return jsonResponse({
          plans: [],
          billingSchemaReady: false,
          waveReadiness: getWaveReadiness(paymentEnv, requestOrigin),
          multiProviderReadiness: getMultiProviderReadiness(paymentEnv, requestOrigin),
        });
      }
      throw err;
    }
  }

  if (pathname === '/api/payments/readiness' && request.method === 'GET') {
    return jsonResponse({
      waveReadiness: getWaveReadiness(paymentEnv, requestOrigin),
      multiProviderReadiness: getMultiProviderReadiness(paymentEnv, requestOrigin),
    });
  }

  if (pathname === '/api/billing/overview' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    try {
      const overview = await saasService.getBillingOverview(session.user.id, requestOrigin);
      return jsonResponse({ overview, billingSchemaReady: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (/no such table/i.test(msg)) {
        return jsonResponse({ overview: null, billingSchemaReady: false });
      }
      throw err;
    }
  }

  if (
    (pathname === '/api/billing/checkout' || pathname === '/api/payments/checkout') &&
    request.method === 'POST'
  ) {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const res = await saasService.createCheckoutOrder(session.user.id, {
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
        typeof body.extraAgentsCount === 'number' ? body.extraAgentsCount : Number(body.extraAgentsCount ?? 0),
      agentDraft:
        body.agentDraft && typeof body.agentDraft === 'object'
          ? (body.agentDraft as {
              name: string;
              description: string;
              category: AgentCategory;
              rules?: Partial<AgentRulesConfig>;
            })
          : undefined,
      originUrl: requestOrigin,
    });
    if (!res.ok) {
      return jsonResponse({ error: res.error, code: res.code, ...(res.details ?? {}) }, res.status);
    }
    return jsonResponse(res, 201);
  }

  if (
    (pathname === '/api/payments/paypal/capture' || pathname === '/api/billing/payments/paypal/capture') &&
    request.method === 'POST'
  ) {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const res = await saasService.capturePayPalPaymentForUser(session.user.id, {
      paymentId: typeof body.paymentId === 'string' ? body.paymentId : undefined,
      orderReference: typeof body.orderReference === 'string' ? body.orderReference : undefined,
      providerOrderId: typeof body.providerOrderId === 'string' ? body.providerOrderId : undefined,
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    if (res.payment?.status === 'succeeded' || res.payment?.status === 'failed') {
      try {
        await ownerSecurityService.emitOwnerAlert({
          ruleKey: res.payment.status === 'succeeded' ? 'payment_received' : 'payment_failed',
          severity: res.payment.status === 'succeeded' ? 'info' : 'warning',
          title:
            res.payment.status === 'succeeded'
              ? `Paiement PayPal capturé (${res.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`
              : `Échec capture PayPal (${res.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
          body: `Référence ${res.payment.orderReference} · Plan ${res.payment.planCode}.`,
        });
      } catch {
        // Non-blocking
      }
    }
    return jsonResponse(res);
  }

  if (
    (pathname === '/api/payments/paypal/cancel' || pathname === '/api/billing/payments/paypal/cancel') &&
    request.method === 'POST'
  ) {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const res = await saasService.cancelPayPalPaymentForUser(session.user.id, {
      paymentId: typeof body.paymentId === 'string' ? body.paymentId : undefined,
      orderReference: typeof body.orderReference === 'string' ? body.orderReference : undefined,
      providerOrderId: typeof body.providerOrderId === 'string' ? body.providerOrderId : undefined,
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse(res);
  }

  const verifyPaymentMatch =
    pathname.match(/^\/api\/billing\/payments\/([^/]+)\/verify$/) ||
    pathname.match(/^\/api\/payments\/([^/]+)\/verify$/);
  if (verifyPaymentMatch && request.method === 'POST') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const paymentId = decodeURIComponent(verifyPaymentMatch[1]);
    const res = await saasService.verifyPaymentStatus(session.user.id, paymentId);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    if (res.payment?.status === 'succeeded' || res.payment?.status === 'failed') {
      try {
        await ownerSecurityService.emitOwnerAlert({
          ruleKey: res.payment.status === 'succeeded' ? 'payment_received' : 'payment_failed',
          severity: res.payment.status === 'succeeded' ? 'info' : 'warning',
          title:
            res.payment.status === 'succeeded'
              ? `Paiement vérifié (${res.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`
              : `Échec paiement (${res.payment.amountFcfa.toLocaleString('fr-FR')} FCFA)`,
          body: `Référence ${res.payment.orderReference} · Plan ${res.payment.planCode}.`,
        });
      } catch {
        // Non-blocking
      }
    }
    return jsonResponse(res);
  }

  const invoiceMatch = pathname.match(/^\/api\/billing\/invoices\/([^/]+)$/);
  if (invoiceMatch && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const invoiceId = decodeURIComponent(invoiceMatch[1]);
    const res = await saasService.getInvoiceForUser(session.user.id, invoiceId);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ invoice: res.invoice });
  }

  if (pathname === '/api/client/agents' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const agents = await saasService.listClientAgents(session.user.id);
    return jsonResponse({ agents });
  }

  if (pathname === '/api/client/agents' && request.method === 'POST') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const body = await readJson();
    const res = await saasService.createClientAgent(session.user.id, {
      name: String(body.name ?? ''),
      description: String(body.description ?? ''),
      category: String(body.category ?? 'Operations') as AgentCategory,
      rules:
        body.rules && typeof body.rules === 'object'
          ? (body.rules as Partial<AgentRulesConfig>)
          : undefined,
    });
    if (!res.ok) {
      return jsonResponse({ error: res.error, code: res.code, ...(res.details ?? {}) }, res.status);
    }
    return jsonResponse({ agent: res.agent }, 201);
  }

  const clientAgentMatch = pathname.match(/^\/api\/client\/agents\/([^/]+)$/);
  if (clientAgentMatch && request.method === 'PATCH') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const agentId = decodeURIComponent(clientAgentMatch[1]);
    const body = await readJson();
    const res = await saasService.updateClientAgent(session.user.id, agentId, {
      name: typeof body.name === 'string' ? body.name : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      category: typeof body.category === 'string' ? (body.category as AgentCategory) : undefined,
      status:
        body.status === 'active' || body.status === 'suspended' ? body.status : undefined,
      rules:
        body.rules && typeof body.rules === 'object'
          ? (body.rules as Partial<AgentRulesConfig>)
          : undefined,
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ agent: res.agent });
  }

  if (clientAgentMatch && request.method === 'DELETE') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const agentId = decodeURIComponent(clientAgentMatch[1]);
    const res = await saasService.deleteClientAgent(session.user.id, agentId);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/admin/saas-overview' && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const res = await saasService.getAdminSaasOverview(session.user.id, requestOrigin);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ overview: res.overview });
  }

  const adminDetailsMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/details$/);
  if (adminDetailsMatch && request.method === 'GET') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const targetUserId = decodeURIComponent(adminDetailsMatch[1]);
    const res = await saasService.getAdminClientDetails(session.user.id, targetUserId);
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ details: res.details });
  }

  const adminPlanMatch = pathname.match(/^\/api\/admin\/plans\/([^/]+)$/);
  if (adminPlanMatch && request.method === 'PATCH') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const planCode = decodeURIComponent(adminPlanMatch[1]) as PlanCode;
    const body = await readJson();
    const res = await saasService.updatePlanByAdmin(session.user.id, planCode, {
      monthlyPriceFcfa:
        typeof body.monthlyPriceFcfa === 'number' ? body.monthlyPriceFcfa : undefined,
      includedAgents: typeof body.includedAgents === 'number' ? body.includedAgents : undefined,
      extraAgentPriceFcfa:
        typeof body.extraAgentPriceFcfa === 'number' ? body.extraAgentPriceFcfa : undefined,
      descriptionFr: typeof body.descriptionFr === 'string' ? body.descriptionFr : undefined,
      descriptionEn: typeof body.descriptionEn === 'string' ? body.descriptionEn : undefined,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
    });
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ plan: res.plan });
  }

  const adminRefundMatch = pathname.match(/^\/api\/admin\/payments\/([^/]+)\/refund$/);
  if (adminRefundMatch && request.method === 'POST') {
    const session = await service.getAuthenticatedSession(extractToken(request));
    if (!session) return jsonResponse({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401);
    const paymentId = decodeURIComponent(adminRefundMatch[1]);
    const body = await readJson();
    const res = await saasService.refundPaymentByAdmin(
      session.user.id,
      paymentId,
      typeof body.reason === 'string' ? body.reason : undefined
    );
    if (!res.ok) return jsonResponse({ error: res.error, code: res.code }, res.status);
    return jsonResponse({ payment: res.payment });
  }

  const platformResponse = await handlePlatformApiRoute(request, {
    db: sqlAdapter,
    authService: service,
    saasService,
    sessionSecret,
    allowPreviewCodes: env.ALLOW_DEV_MAIL_PREVIEW === 'true',
    emailHooks,
    paymentEnv,
    smsEnv,
    baseHeaders,
    extractSessionToken: extractToken,
    extractIpHint: () => ipHint,
    requestOrigin,
    runtimeName: 'cloudflare_workers',
  });
  if (platformResponse) {
    return platformResponse;
  }

  return jsonResponse({ error: 'Route API introuvable.', code: 'NOT_FOUND' }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err ?? 'Unknown edge error');
    console.error('NEXUS Edge API error:', message);
    if (/no such table|no such column|has no column named/i.test(message)) {
      const tableMatch = message.match(/no such table:\s*([a-zA-Z0-9_.-]+)/i);
      const colMatch = message.match(/no such column:\s*([a-zA-Z0-9_.-]+)/i);
      const insertColMatch = message.match(/table\s+([a-zA-Z0-9_.-]+)\s+has no column named\s+([a-zA-Z0-9_.-]+)/i);
      const qualifiedCol = insertColMatch
        ? `${insertColMatch[1]}.${insertColMatch[2]}`
        : colMatch?.[1];
      const missingDetail = tableMatch
        ? `table manquante : ${tableMatch[1]}`
        : qualifiedCol
          ? `colonne manquante : ${qualifiedCol}`
          : 'objet SQL manquant';
      return jsonResponse(
        {
          error: `Base Cloudflare D1 connectée, mais le schéma SQL NEXUS est incomplet (${missingDetail}). Appliquez les migrations : npx wrangler d1 migrations apply nexus-auth-db --remote`,
          code: 'D1_MIGRATIONS_PENDING',
          ...(tableMatch ? { missingTables: [tableMatch[1]] } : {}),
          ...(qualifiedCol ? { missingColumns: [qualifiedCol] } : {}),
        },
        503
      );
    }
    return jsonResponse(
      {
        error: 'Erreur interne du serveur Edge NEXUS. Vérifiez les logs Cloudflare Workers.',
        code: 'INTERNAL_SERVER_ERROR',
      },
      500
    );
  }
}
