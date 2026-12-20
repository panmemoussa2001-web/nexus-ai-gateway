import type {
  AdminPayoutSummary,
  MultiProviderReadiness,
  PaymentMethodAvailability,
  PaymentMethodCode,
  PaymentProviderCode,
  PaymentProviderStatus,
} from '../src/types/nexus';
import type { FetchLike, WaveEnvConfig } from './waveService';
import { convertFromFcfa } from './billing';

export interface PaymentEnvConfig extends WaveEnvConfig {
  MERCHANT_PAYOUT_PHONE?: string;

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
}

export const PAYPAL_SANDBOX_API_BASE = 'https://api-m.sandbox.paypal.com';
export const PAYPAL_LIVE_API_BASE = 'https://api-m.paypal.com';

export interface ResolvedPayPalConfig {
  environment: 'sandbox' | 'live';
  apiBase: string;
  clientId: string;
  clientSecret: string;
  webhookId: string;
  configured: boolean;
  webhookConfigured: boolean;
  missingKeys: string[];
  sandboxConfigured: boolean;
  liveConfigured: boolean;
  sandboxWebhookConfigured: boolean;
  liveWebhookConfigured: boolean;
  currency: string;
}

/**
 * Resolves the active PayPal environment without ever mixing Sandbox and Live credentials.
 * - `PAYPAL_ENV=sandbox` -> Sandbox only (`PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`)
 * - `PAYPAL_ENV=live` -> Live only (`PAYPAL_LIVE_CLIENT_ID`, `PAYPAL_LIVE_CLIENT_SECRET`)
 * - If `PAYPAL_ENV` is omitted: prefers Live when both Live credentials exist, otherwise Sandbox.
 */
export function resolvePayPalEnvironment(env: PaymentEnvConfig): 'sandbox' | 'live' {
  const explicit = env.PAYPAL_ENV?.trim().toLowerCase();
  if (explicit === 'sandbox') return 'sandbox';
  if (explicit === 'live') return 'live';
  const hasLive = Boolean(env.PAYPAL_LIVE_CLIENT_ID?.trim() && env.PAYPAL_LIVE_CLIENT_SECRET?.trim());
  return hasLive ? 'live' : 'sandbox';
}

export function resolvePayPalCredentials(
  env: PaymentEnvConfig,
  overrideEnvironment?: 'sandbox' | 'live'
): ResolvedPayPalConfig {
  const sandboxClientId = env.PAYPAL_CLIENT_ID?.trim() || '';
  const sandboxClientSecret = env.PAYPAL_CLIENT_SECRET?.trim() || '';
  const sandboxWebhookId = env.PAYPAL_WEBHOOK_ID?.trim() || '';
  const liveClientId = env.PAYPAL_LIVE_CLIENT_ID?.trim() || '';
  const liveClientSecret = env.PAYPAL_LIVE_CLIENT_SECRET?.trim() || '';
  const liveWebhookId = env.PAYPAL_LIVE_WEBHOOK_ID?.trim() || '';

  const sandboxConfigured = Boolean(sandboxClientId && sandboxClientSecret);
  const liveConfigured = Boolean(liveClientId && liveClientSecret);
  const environment = overrideEnvironment ?? resolvePayPalEnvironment(env);

  if (environment === 'live') {
    const missingKeys: string[] = [];
    if (!liveClientId) missingKeys.push('PAYPAL_LIVE_CLIENT_ID');
    if (!liveClientSecret) missingKeys.push('PAYPAL_LIVE_CLIENT_SECRET');
    return {
      environment: 'live',
      apiBase: PAYPAL_LIVE_API_BASE,
      clientId: liveClientId,
      clientSecret: liveClientSecret,
      webhookId: liveWebhookId,
      configured: missingKeys.length === 0,
      webhookConfigured: Boolean(liveWebhookId),
      missingKeys,
      sandboxConfigured,
      liveConfigured,
      sandboxWebhookConfigured: Boolean(sandboxWebhookId),
      liveWebhookConfigured: Boolean(liveWebhookId),
      currency: resolvePayPalCheckoutCurrency(undefined, env.PAYPAL_CURRENCY),
    };
  }

  const missingKeys: string[] = [];
  if (!sandboxClientId) missingKeys.push('PAYPAL_CLIENT_ID');
  if (!sandboxClientSecret) missingKeys.push('PAYPAL_CLIENT_SECRET');
  return {
    environment: 'sandbox',
    apiBase: PAYPAL_SANDBOX_API_BASE,
    clientId: sandboxClientId,
    clientSecret: sandboxClientSecret,
    webhookId: sandboxWebhookId,
    configured: missingKeys.length === 0,
    webhookConfigured: Boolean(sandboxWebhookId),
    missingKeys,
    sandboxConfigured,
    liveConfigured,
    sandboxWebhookConfigured: Boolean(sandboxWebhookId),
    liveWebhookConfigured: Boolean(liveWebhookId),
    currency: resolvePayPalCheckoutCurrency(undefined, env.PAYPAL_CURRENCY),
  };
}

export const ALL_PAYMENT_METHODS: PaymentMethodCode[] = ['wave', 'orange_money', 'paypal'];

export const PAYMENT_METHOD_CATALOG: Record<
  PaymentMethodCode,
  {
    method: PaymentMethodCode;
    labelFr: string;
    labelEn: string;
    category: 'mobile_money' | 'online_wallet';
    supportedProviders: PaymentProviderCode[];
    defaultPriority: PaymentProviderCode[];
    requirementNoteFr: string;
    requirementNoteEn: string;
  }
> = {
  wave: {
    method: 'wave',
    labelFr: 'Wave',
    labelEn: 'Wave',
    category: 'mobile_money',
    supportedProviders: ['wave'],
    defaultPriority: ['wave'],
    requirementNoteFr:
      'Nécessite un compte marchand Wave Business Sénégal vérifié (WAVE_API_KEY + WAVE_WEBHOOK_SECRET). Versement direct sur votre compte marchand.',
    requirementNoteEn:
      'Requires a verified Wave Business Senegal merchant account (WAVE_API_KEY + WAVE_WEBHOOK_SECRET). Funds settle directly to your merchant account.',
  },
  orange_money: {
    method: 'orange_money',
    labelFr: 'Orange Money',
    labelEn: 'Orange Money',
    category: 'mobile_money',
    supportedProviders: ['orange_money'],
    defaultPriority: ['orange_money'],
    requirementNoteFr:
      'Nécessite un contrat marchand Orange Money Sénégal et l’API Web Payment v1 (ORANGE_MONEY_CLIENT_ID, ORANGE_MONEY_CLIENT_SECRET, ORANGE_MONEY_MERCHANT_KEY).',
    requirementNoteEn:
      'Requires an Orange Money Senegal merchant contract and Web Payment v1 API credentials (ORANGE_MONEY_CLIENT_ID, ORANGE_MONEY_CLIENT_SECRET, ORANGE_MONEY_MERCHANT_KEY).',
  },
  paypal: {
    method: 'paypal',
    labelFr: 'PayPal',
    labelEn: 'PayPal',
    category: 'online_wallet',
    supportedProviders: ['paypal'],
    defaultPriority: ['paypal'],
    requirementNoteFr:
      'Paiement international PayPal (EUR / USD). Requiert PAYPAL_LIVE_CLIENT_ID et PAYPAL_LIVE_CLIENT_SECRET en mode Live (ou PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET en Sandbox).',
    requirementNoteEn:
      'International PayPal checkout (EUR / USD). Requires PAYPAL_LIVE_CLIENT_ID and PAYPAL_LIVE_CLIENT_SECRET in Live mode (or PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET in Sandbox).',
  },
};

export function isValidPaymentMethod(val: unknown): val is PaymentMethodCode {
  return typeof val === 'string' && (ALL_PAYMENT_METHODS as string[]).includes(val);
}

const TRUSTED_CHECKOUT_HOSTS = [
  'pay.wave.com',
  'checkout.wave.com',
  'api.orange.com',
  'orange.sn',
  'orange-money.com',
  'webpayment.orange-money.com',
  'mpayment.orange-money.com',
  'www.paypal.com',
  'www.sandbox.paypal.com',
  'checkout.paypal.com',
];

const TRUSTED_PAYPAL_CERT_HOSTS = [
  'api.paypal.com',
  'api-m.paypal.com',
  'api.sandbox.paypal.com',
  'api-m.sandbox.paypal.com',
];

export function isTrustedProviderCheckoutUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_CHECKOUT_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

export function isTrustedPayPalCertUrl(
  rawUrl: string | null | undefined,
  environment: 'sandbox' | 'live'
): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!TRUSTED_PAYPAL_CERT_HOSTS.includes(host)) return false;
    if (environment === 'live' && host.includes('sandbox')) return false;
    if (environment === 'sandbox' && !host.includes('sandbox')) return false;
    return parsed.pathname.startsWith('/v1/notifications/certs/');
  } catch {
    return false;
  }
}

export function maskPhoneNumber(rawPhone: string | undefined | null): string {
  if (!rawPhone || !rawPhone.trim()) {
    return 'Configuration requise';
  }
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 6) {
    return '••••';
  }
  const local = digits.startsWith('221') && digits.length >= 12 ? digits.slice(3) : digits;
  const prefix = local.slice(0, 2);
  const suffix = local.slice(-3);
  const dots = '•'.repeat(Math.max(4, local.length - 5));
  return `${prefix}${dots}${suffix}`;
}

export function buildAdminPayoutSummary(env: PaymentEnvConfig): AdminPayoutSummary {
  const configured = Boolean(env.MERCHANT_PAYOUT_PHONE?.trim());
  return {
    payoutPhoneConfigured: configured,
    maskedReceivingPhone: configured
      ? maskPhoneNumber(env.MERCHANT_PAYOUT_PHONE)
      : 'Non configuré (secret MERCHANT_PAYOUT_PHONE)',
    pinStored: false,
    clientExposed: false,
  };
}

export function redactSensitiveValues(input: string, env?: PaymentEnvConfig): string {
  let out = input || '';
  if (!out) return '';

  const secretCandidates = [
    env?.MERCHANT_PAYOUT_PHONE,
    env?.WAVE_API_KEY,
    env?.WAVE_WEBHOOK_SECRET,
    env?.ORANGE_MONEY_CLIENT_ID,
    env?.ORANGE_MONEY_CLIENT_SECRET,
    env?.ORANGE_MONEY_MERCHANT_KEY,
    env?.PAYPAL_CLIENT_ID,
    env?.PAYPAL_CLIENT_SECRET,
    env?.PAYPAL_WEBHOOK_ID,
    env?.PAYPAL_LIVE_CLIENT_ID,
    env?.PAYPAL_LIVE_CLIENT_SECRET,
    env?.PAYPAL_LIVE_WEBHOOK_ID,
  ]
    .map((s) => (s ? s.trim() : ''))
    .filter((s) => s.length >= 4);

  for (const secret of secretCandidates) {
    out = out.split(secret).join('[REDACTED]');
    const digitsOnly = secret.replace(/\D/g, '');
    if (digitsOnly.length >= 7) {
      out = out.split(digitsOnly).join('[REDACTED_PHONE]');
    }
  }

  // Redact any Senegal mobile numbers (9-digit 7X XXX XX XX or +221 7X...) and Bearer credentials
  out = out.replace(/(?:\+?221[\s.-]*)?7[05678](?:[\s.-]*\d){7}/g, '[REDACTED_PHONE]');
  out = out.replace(/Bearer\s+[A-Za-z0-9._\-+=]+/gi, 'Bearer [REDACTED]');
  out = out.replace(/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic [REDACTED]');
  return out;
}

export function getMultiProviderReadiness(
  env: PaymentEnvConfig,
  originBase?: string
): MultiProviderReadiness {
  const base = (env.APP_URL?.trim() || originBase || '').replace(/\/+$/, '');
  const mkWebhook = (provider: PaymentProviderCode) =>
    base ? `${base}/api/payments/${provider}/webhook` : `/api/payments/${provider}/webhook`;

  const waveMissing: string[] = [];
  if (!env.WAVE_API_KEY?.trim()) waveMissing.push('WAVE_API_KEY');
  if (!env.WAVE_WEBHOOK_SECRET?.trim()) waveMissing.push('WAVE_WEBHOOK_SECRET');
  const waveConfigured = waveMissing.length === 0;

  const omMissing: string[] = [];
  if (!env.ORANGE_MONEY_CLIENT_ID?.trim()) omMissing.push('ORANGE_MONEY_CLIENT_ID');
  if (!env.ORANGE_MONEY_CLIENT_SECRET?.trim()) omMissing.push('ORANGE_MONEY_CLIENT_SECRET');
  if (!env.ORANGE_MONEY_MERCHANT_KEY?.trim()) omMissing.push('ORANGE_MONEY_MERCHANT_KEY');
  const omConfigured = omMissing.length === 0;

  const pp = resolvePayPalCredentials(env);
  const isLive = pp.environment === 'live';

  const providers: Record<PaymentProviderCode, PaymentProviderStatus> = {
    wave: {
      provider: 'wave',
      name: 'Wave Business Checkout',
      configured: waveConfigured,
      missingKeys: waveMissing,
      webhookUrl: mkWebhook('wave'),
      webhookConfigured: Boolean(env.WAVE_WEBHOOK_SECRET?.trim()),
      environment: 'live',
      supportedMethods: ['wave'],
      enabledMethods: waveConfigured ? ['wave'] : [],
      contractNoteFr: 'Compte marchand Wave Business Sénégal + clé API et secret webhook requis.',
      contractNoteEn: 'Wave Business Senegal merchant account + API key and webhook secret required.',
    },
    orange_money: {
      provider: 'orange_money',
      name: 'Orange Money Sénégal API v1',
      configured: omConfigured,
      missingKeys: omMissing,
      webhookUrl: mkWebhook('orange_money'),
      webhookConfigured: omConfigured,
      environment: env.ORANGE_MONEY_ENV?.trim().toLowerCase() === 'dev' ? 'sandbox' : 'live',
      supportedMethods: ['orange_money'],
      enabledMethods: omConfigured ? ['orange_money'] : [],
      contractNoteFr:
        'Contrat marchand Orange Money Sénégal + API Web Payment (Client ID, Client Secret, Merchant Key).',
      contractNoteEn:
        'Orange Money Senegal merchant contract + Web Payment API (Client ID, Client Secret, Merchant Key).',
    },
    paypal: {
      provider: 'paypal',
      name: isLive ? 'PayPal Production REST v2 (LIVE)' : 'PayPal Sandbox REST v2 (TEST)',
      configured: pp.configured,
      missingKeys: pp.missingKeys,
      webhookUrl: mkWebhook('paypal'),
      webhookConfigured: pp.webhookConfigured,
      environment: pp.environment,
      sandboxConfigured: pp.sandboxConfigured,
      liveConfigured: pp.liveConfigured,
      supportedMethods: ['paypal'],
      enabledMethods: pp.configured ? ['paypal'] : [],
      contractNoteFr: isLive
        ? 'Mode Production PayPal LIVE (api-m.paypal.com · EUR / USD). PAYPAL_LIVE_CLIENT_ID et PAYPAL_LIVE_CLIENT_SECRET requis ; PAYPAL_LIVE_WEBHOOK_ID requis pour les webhooks automatiques Live.'
        : 'Mode Test PayPal Sandbox (api-m.sandbox.paypal.com · EUR / USD). PAYPAL_CLIENT_ID et PAYPAL_CLIENT_SECRET requis ; PAYPAL_WEBHOOK_ID requis pour les webhooks Sandbox.',
      contractNoteEn: isLive
        ? 'PayPal Production LIVE Mode (api-m.paypal.com · EUR / USD). PAYPAL_LIVE_CLIENT_ID and PAYPAL_LIVE_CLIENT_SECRET required; PAYPAL_LIVE_WEBHOOK_ID required for Live async webhooks.'
        : 'PayPal Sandbox Test Mode (api-m.sandbox.paypal.com · EUR / USD). PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET required; PAYPAL_WEBHOOK_ID required for Sandbox webhooks.',
    },
  };

  const methods: PaymentMethodAvailability[] = ALL_PAYMENT_METHODS.map((code) => {
    const spec = PAYMENT_METHOD_CATALOG[code];
    const availableProviders = spec.defaultPriority.filter(
      (prov) => providers[prov].configured && providers[prov].enabledMethods.includes(code)
    );
    const dynamicNoteFr =
      code === 'paypal'
        ? isLive
          ? 'Paiement réel international PayPal Production LIVE (EUR / USD). Vérification et capture serveur obligatoires.'
          : 'Mode Test PayPal Sandbox (EUR / USD). Aucun débit réel tant que PAYPAL_ENV=sandbox.'
        : spec.requirementNoteFr;
    const dynamicNoteEn =
      code === 'paypal'
        ? isLive
          ? 'Real international PayPal Production LIVE checkout (EUR / USD). Server-side verification and capture required.'
          : 'PayPal Sandbox test mode (EUR / USD). No real charges while PAYPAL_ENV=sandbox.'
        : spec.requirementNoteEn;

    return {
      method: code,
      labelFr: spec.labelFr,
      labelEn: spec.labelEn,
      category: spec.category,
      enabled: availableProviders.length > 0,
      activeProvider: availableProviders[0] ?? null,
      availableProviders,
      supportedProviders: spec.supportedProviders,
      requirementNoteFr: dynamicNoteFr,
      requirementNoteEn: dynamicNoteEn,
    };
  });

  return {
    anyConfigured: methods.some((m) => m.enabled),
    merchantPayoutMode: 'direct_provider_settlement',
    providers,
    methods,
  };
}

export function resolveProviderForMethod(
  env: PaymentEnvConfig,
  paymentMethod: PaymentMethodCode,
  preferredProvider?: PaymentProviderCode
): { provider: PaymentProviderCode; readiness: MultiProviderReadiness } | { provider: null; readiness: MultiProviderReadiness } {
  const readiness = getMultiProviderReadiness(env);
  const methodInfo = readiness.methods.find((m) => m.method === paymentMethod);
  if (!methodInfo) {
    return { provider: null, readiness };
  }
  if (preferredProvider) {
    if (methodInfo.availableProviders.includes(preferredProvider)) {
      return { provider: preferredProvider, readiness };
    }
    return { provider: null, readiness };
  }
  return { provider: methodInfo.activeProvider, readiness };
}

// ==================== CRYPTOGRAPHIC HELPERS (NODE + WORKERS) ====================

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i += 1) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export function constantTimeStringEqual(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return false;
  const normA = a.trim();
  const normB = b.trim();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i += 1) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function shaHex(algorithm: 'SHA-256' | 'SHA-512', input: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest(algorithm, new TextEncoder().encode(input));
  return bytesToHex(new Uint8Array(buf));
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(message)
  );
  return bytesToHex(new Uint8Array(sigBuf));
}

// ==================== 1. ORANGE MONEY WEB PAYMENT SENEGAL V1 ====================

function resolveOrangeMoneyWebpayBase(envMode?: string): {
  baseUrl: string;
  currency: 'XOF' | 'OUV';
} {
  const isDev = envMode?.trim().toLowerCase() === 'dev';
  return isDev
    ? { baseUrl: 'https://api.orange.com/orange-money-webpay/dev/v1', currency: 'OUV' }
    : { baseUrl: 'https://api.orange.com/orange-money-webpay/sn/v1', currency: 'XOF' };
}

export async function getOrangeMoneyAccessToken(
  creds: { clientId: string; clientSecret: string },
  fetchFn: FetchLike = fetch
): Promise<{ ok: true; accessToken: string } | { ok: false; status: number; code: string; error: string }> {
  const basicAuth = encodeBase64Utf8(`${creds.clientId.trim()}:${creds.clientSecret.trim()}`);
  let response: Response;
  try {
    response = await fetchFn('https://api.orange.com/oauth/v3/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'ORANGE_MONEY_NETWORK_ERROR',
      error: `Impossible de contacter OAuth Orange Money (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const accessToken = typeof body.access_token === 'string' ? body.access_token : '';
  if (!response.ok || !accessToken) {
    const desc =
      typeof body.error_description === 'string'
        ? body.error_description
        : typeof body.error === 'string'
          ? body.error
          : `HTTP ${response.status}`;
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      code: 'ORANGE_MONEY_AUTH_ERROR',
      error: `Échec d’authentification Orange Money API : ${desc}`,
    };
  }

  return { ok: true, accessToken };
}

export async function createOrangeMoneyWebPayment(
  creds: { clientId: string; clientSecret: string; merchantKey: string; envMode?: string },
  payload: {
    amountFcfa: number;
    orderReference: string;
    returnUrl: string;
    cancelUrl: string;
    notifUrl: string;
    lang?: 'fr' | 'en';
  },
  fetchFn: FetchLike = fetch
): Promise<
  | { ok: true; payToken: string; paymentUrl: string; notifToken: string; currencyUsed: 'XOF' | 'OUV' }
  | { ok: false; status: number; code: string; error: string }
> {
  const tokenRes = await getOrangeMoneyAccessToken(
    { clientId: creds.clientId, clientSecret: creds.clientSecret },
    fetchFn
  );
  if (!tokenRes.ok) return tokenRes;

  const { baseUrl, currency } = resolveOrangeMoneyWebpayBase(creds.envMode);
  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}/webpayment`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        merchant_key: creds.merchantKey.trim(),
        currency,
        order_id: payload.orderReference,
        amount: Math.round(payload.amountFcfa),
        return_url: payload.returnUrl,
        cancel_url: payload.cancelUrl,
        notif_url: payload.notifUrl,
        lang: payload.lang === 'en' ? 'en' : 'fr',
        reference: 'NEXUS AI GATEWAY',
      }),
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'ORANGE_MONEY_NETWORK_ERROR',
      error: `Impossible de contacter Orange Money Web Payment (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const payToken = typeof body.pay_token === 'string' ? body.pay_token : '';
  const paymentUrl = typeof body.payment_url === 'string' ? body.payment_url : '';
  const notifToken = typeof body.notif_token === 'string' ? body.notif_token : '';

  if (
    !response.ok ||
    !payToken ||
    !notifToken ||
    !isTrustedProviderCheckoutUrl(paymentUrl)
  ) {
    const msg =
      typeof body.message === 'string'
        ? body.message
        : typeof body.description === 'string'
          ? body.description
          : `HTTP ${response.status}`;
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      code: 'ORANGE_MONEY_API_ERROR',
      error: `Orange Money a refusé l’initialisation du paiement : ${msg}`,
    };
  }

  return { ok: true, payToken, paymentUrl, notifToken, currencyUsed: currency };
}

export async function checkOrangeMoneyTransactionStatus(
  creds: { clientId: string; clientSecret: string; envMode?: string },
  params: { orderReference: string; amountFcfa: number; payToken: string },
  fetchFn: FetchLike = fetch
): Promise<
  | { ok: true; status: string; txnid?: string }
  | { ok: false; status: number; code: string; error: string }
> {
  const tokenRes = await getOrangeMoneyAccessToken(
    { clientId: creds.clientId, clientSecret: creds.clientSecret },
    fetchFn
  );
  if (!tokenRes.ok) return tokenRes;

  const { baseUrl } = resolveOrangeMoneyWebpayBase(creds.envMode);
  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}/transactionstatus`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        order_id: params.orderReference,
        amount: Math.round(params.amountFcfa),
        pay_token: params.payToken,
      }),
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'ORANGE_MONEY_NETWORK_ERROR',
      error: `Erreur réseau lors de la vérification Orange Money (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!response.ok || typeof body.status !== 'string') {
    return {
      ok: false,
      status: 502,
      code: 'ORANGE_MONEY_VERIFY_ERROR',
      error: `Vérification Orange Money impossible (HTTP ${response.status}).`,
    };
  }

  return {
    ok: true,
    status: String(body.status).toUpperCase(),
    txnid: typeof body.txnid === 'string' ? body.txnid : undefined,
  };
}

// ==================== 2. PAYPAL REST ORDERS API V2 (LIVE & SANDBOX) ====================

export function resolvePayPalApiBase(envMode?: string): string {
  return envMode?.trim().toLowerCase() === 'live'
    ? PAYPAL_LIVE_API_BASE
    : PAYPAL_SANDBOX_API_BASE;
}

export const PAYPAL_SUPPORTED_CURRENCIES = [
  'EUR',
  'USD',
  'GBP',
  'CAD',
  'CHF',
  'AUD',
  'JPY',
  'BRL',
  'MXN',
  'SGD',
  'HKD',
  'PLN',
  'SEK',
  'NOK',
  'DKK',
  'NZD',
  'CZK',
  'HUF',
  'ILS',
  'MYR',
  'PHP',
  'TWD',
  'THB',
] as const;

export const PAYPAL_PRIMARY_CURRENCIES = ['EUR', 'USD'] as const;

const XOF_PER_CURRENCY_EXTENDED: Record<string, number> = {
  EUR: 655.957,
  USD: 600,
  GBP: 765,
  CAD: 440,
  CHF: 685,
  AUD: 395,
  JPY: 4,
  BRL: 115,
  MXN: 34,
  SGD: 445,
  HKD: 77,
  PLN: 153,
  SEK: 58,
  NOK: 57,
  DKK: 88,
  NZD: 365,
  CZK: 26,
  HUF: 1.65,
  ILS: 162,
  MYR: 132,
  PHP: 10.5,
  TWD: 18.8,
  THB: 17.2,
};

export function isPayPalSupportedCurrency(code?: string | null): boolean {
  if (!code || typeof code !== 'string') return false;
  const upper = code.trim().toUpperCase();
  return (PAYPAL_SUPPORTED_CURRENCIES as readonly string[]).includes(upper);
}

export function resolvePayPalCheckoutCurrency(
  preferredCurrency?: string | null,
  envCurrency?: string | null,
  clientCurrency?: string | null
): string {
  for (const candidate of [preferredCurrency, envCurrency, clientCurrency]) {
    if (isPayPalSupportedCurrency(candidate)) {
      return candidate!.trim().toUpperCase();
    }
  }
  return 'EUR';
}

export function formatPayPalAmountValue(amountValue: number, currencyCode = 'XOF'): {
  currencyCode: string;
  value: string;
} {
  const code = currencyCode.trim().toUpperCase() || 'XOF';
  const zeroDecimal = ['XOF', 'JPY', 'KRW', 'HUF', 'TWD'].includes(code);
  return {
    currencyCode: code,
    value: zeroDecimal ? String(Math.round(amountValue)) : Number(amountValue).toFixed(2),
  };
}

export function convertFcfaForPayPal(
  amountFcfa: number,
  preferredCurrency?: string | null,
  envCurrency?: string | null
): { currencyCode: string; amountValue: number; value: string } {
  const safeFcfa = Number.isFinite(amountFcfa) ? Math.max(0, amountFcfa) : 0;
  const currencyCode = resolvePayPalCheckoutCurrency(preferredCurrency, envCurrency);
  let converted = 0;
  if (currencyCode === 'EUR' || currencyCode === 'USD') {
    converted = convertFromFcfa(safeFcfa, currencyCode);
  } else {
    const rate = XOF_PER_CURRENCY_EXTENDED[currencyCode] ?? 655.957;
    converted = Math.round((safeFcfa / rate) * 100) / 100;
  }
  const formatted = formatPayPalAmountValue(converted, currencyCode);
  return {
    currencyCode: formatted.currencyCode,
    amountValue: Number(formatted.value),
    value: formatted.value,
  };
}

export async function getPayPalAccessToken(
  creds: { clientId: string; clientSecret: string; envMode?: string },
  fetchFn: FetchLike = fetch
): Promise<{ ok: true; accessToken: string; baseUrl: string; environment: 'sandbox' | 'live' } | { ok: false; status: number; code: string; error: string }> {
  const environment: 'sandbox' | 'live' =
    creds.envMode?.trim().toLowerCase() === 'live' ? 'live' : 'sandbox';
  if (!creds.clientId?.trim() || !creds.clientSecret?.trim()) {
    const missing =
      environment === 'live'
        ? 'PAYPAL_LIVE_CLIENT_ID ou PAYPAL_LIVE_CLIENT_SECRET'
        : 'PAYPAL_CLIENT_ID ou PAYPAL_CLIENT_SECRET';
    return {
      ok: false,
      status: 503,
      code: 'PAYPAL_NOT_CONFIGURED',
      error: `Identifiants PayPal ${environment === 'live' ? 'Live' : 'Sandbox'} manquants côté serveur (${missing}).`,
    };
  }
  const baseUrl = resolvePayPalApiBase(environment);
  const basicAuth = encodeBase64Utf8(`${creds.clientId.trim()}:${creds.clientSecret.trim()}`);
  let response: Response;
  try {
    response = await fetchFn(`${baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'PAYPAL_NETWORK_ERROR',
      error: `Impossible de contacter OAuth PayPal (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const accessToken = typeof body.access_token === 'string' ? body.access_token : '';
  if (!response.ok || !accessToken) {
    const desc =
      typeof body.error_description === 'string'
        ? body.error_description
        : typeof body.error === 'string'
          ? body.error
          : `HTTP ${response.status}`;
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      code: 'PAYPAL_AUTH_ERROR',
      error: `Échec d’authentification PayPal API : ${desc}`,
    };
  }

  return { ok: true, accessToken, baseUrl, environment };
}

export async function createPayPalOrder(
  creds: { clientId: string; clientSecret: string; envMode?: string; currency?: string },
  payload: {
    amountFcfa: number;
    orderReference: string;
    description: string;
    returnUrl: string;
    cancelUrl: string;
  },
  fetchFn: FetchLike = fetch
): Promise<
  | { ok: true; orderId: string; approveUrl: string; currencyCode: string; amountValue: number; formattedValue: string }
  | { ok: false; status: number; code: string; error: string }
> {
  const auth = await getPayPalAccessToken(creds, fetchFn);
  if (!auth.ok) return auth;

  const formatted = convertFcfaForPayPal(payload.amountFcfa, creds.currency, 'EUR');
  let response: Response;
  try {
    response = await fetchFn(`${auth.baseUrl}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': payload.orderReference,
        Accept: 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: payload.orderReference,
            custom_id: payload.orderReference,
            description: payload.description.slice(0, 127),
            amount: {
              currency_code: formatted.currencyCode,
              value: formatted.value,
            },
          },
        ],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: 'NEXUS AI GATEWAY',
              landing_page: 'LOGIN',
              user_action: 'PAY_NOW',
              return_url: payload.returnUrl,
              cancel_url: payload.cancelUrl,
            },
          },
        },
      }),
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'PAYPAL_NETWORK_ERROR',
      error: `Impossible de contacter PayPal Orders API (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const orderId = typeof body.id === 'string' ? body.id : '';
  const links = Array.isArray(body.links)
    ? (body.links as Array<{ rel?: string; href?: string }>)
    : [];
  const approveLink =
    links.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href ?? '';

  if (!response.ok || !orderId || !isTrustedProviderCheckoutUrl(approveLink)) {
    const detailsArr = Array.isArray(body.details)
      ? (body.details as Array<{ description?: string; issue?: string }>)
      : [];
    const detailMsg = detailsArr[0]?.description || detailsArr[0]?.issue;
    const msg =
      detailMsg || (typeof body.message === 'string' ? body.message : `HTTP ${response.status}`);
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      code: 'PAYPAL_API_ERROR',
      error: `PayPal a refusé la création de la commande : ${msg}`,
    };
  }

  return {
    ok: true,
    orderId,
    approveUrl: approveLink,
    currencyCode: formatted.currencyCode,
    amountValue: formatted.amountValue,
    formattedValue: formatted.value,
  };
}

function extractPayPalPurchaseData(body: Record<string, unknown>): {
  status: string;
  captureStatus: string | null;
  amountValue: number;
  currency: string;
  captureId: string | null;
  referenceId: string | null;
  createTime: string | null;
} {
  const status = String(body.status ?? '').toUpperCase();
  const units = Array.isArray(body.purchase_units)
    ? (body.purchase_units as Array<Record<string, unknown>>)
    : [];
  const firstUnit = units[0] ?? {};
  const unitAmount = (firstUnit.amount ?? {}) as Record<string, unknown>;
  const paymentsObj = (firstUnit.payments ?? {}) as Record<string, unknown>;
  const captures = Array.isArray(paymentsObj.captures)
    ? (paymentsObj.captures as Array<Record<string, unknown>>)
    : [];
  const firstCapture = captures[0] ?? {};
  const captureAmount = (firstCapture.amount ?? {}) as Record<string, unknown>;

  const rawValue = captureAmount.value ?? unitAmount.value ?? 0;
  const rawCurrency = captureAmount.currency_code ?? unitAmount.currency_code ?? 'EUR';
  const captureId = typeof firstCapture.id === 'string' ? firstCapture.id : null;
  const captureStatus =
    typeof firstCapture.status === 'string' ? firstCapture.status.toUpperCase() : null;
  const createTime =
    typeof firstCapture.create_time === 'string'
      ? firstCapture.create_time
      : typeof body.update_time === 'string'
        ? body.update_time
        : null;
  const referenceId =
    typeof firstUnit.custom_id === 'string'
      ? firstUnit.custom_id
      : typeof firstUnit.reference_id === 'string'
        ? firstUnit.reference_id
        : null;

  const numericAmount = Number(rawValue);
  return {
    status,
    captureStatus,
    amountValue: Number.isFinite(numericAmount) ? Math.round(numericAmount * 100) / 100 : 0,
    currency: String(rawCurrency).toUpperCase(),
    captureId,
    referenceId,
    createTime,
  };
}

export async function getPayPalOrder(
  creds: { clientId: string; clientSecret: string; envMode?: string },
  orderId: string,
  fetchFn: FetchLike = fetch
): Promise<
  | {
      ok: true;
      status: string;
      captureStatus: string | null;
      amountValue: number;
      currency: string;
      captureId: string | null;
      referenceId: string | null;
      createTime: string | null;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const auth = await getPayPalAccessToken(creds, fetchFn);
  if (!auth.ok) return auth;

  let response: Response;
  try {
    response = await fetchFn(`${auth.baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        Accept: 'application/json',
      },
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'PAYPAL_NETWORK_ERROR',
      error: `Erreur réseau lors de la vérification PayPal ${auth.environment === 'live' ? 'Live' : 'Sandbox'} (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!response.ok || typeof body.status !== 'string') {
    const detailsArr = Array.isArray(body.details)
      ? (body.details as Array<{ description?: string; issue?: string }>)
      : [];
    const detailMsg = detailsArr[0]?.description || detailsArr[0]?.issue;
    const msg =
      detailMsg || (typeof body.message === 'string' ? body.message : `HTTP ${response.status}`);
    return {
      ok: false,
      status: response.status === 404 ? 404 : 502,
      code: 'PAYPAL_VERIFY_ERROR',
      error: `Lecture de la commande PayPal ${auth.environment === 'live' ? 'Live' : 'Sandbox'} impossible : ${msg}.`,
    };
  }

  return { ok: true, ...extractPayPalPurchaseData(body) };
}

export async function capturePayPalOrder(
  creds: { clientId: string; clientSecret: string; envMode?: string },
  orderId: string,
  fetchFn: FetchLike = fetch
): Promise<
  | {
      ok: true;
      status: string;
      captureStatus: string | null;
      amountValue: number;
      currency: string;
      captureId: string | null;
      referenceId: string | null;
      createTime: string | null;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  const auth = await getPayPalAccessToken(creds, fetchFn);
  if (!auth.ok) return auth;

  let response: Response;
  try {
    response = await fetchFn(
      `${auth.baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: '{}',
      }
    );
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'PAYPAL_NETWORK_ERROR',
      error: `Erreur réseau lors de la capture PayPal ${auth.environment === 'live' ? 'Live' : 'Sandbox'} (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!response.ok || typeof body.status !== 'string') {
    const detailsArr = Array.isArray(body.details)
      ? (body.details as Array<{ description?: string; issue?: string }>)
      : [];
    const detailMsg = detailsArr[0]?.description || detailsArr[0]?.issue;
    const msg =
      detailMsg || (typeof body.message === 'string' ? body.message : `HTTP ${response.status}`);
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      code: 'PAYPAL_CAPTURE_ERROR',
      error: `Capture PayPal ${auth.environment === 'live' ? 'Live' : 'Sandbox'} refusée : ${msg}.`,
    };
  }

  return { ok: true, ...extractPayPalPurchaseData(body) };
}

export async function verifyPayPalWebhookSignature(
  creds: { clientId: string; clientSecret: string; webhookId: string; envMode?: string },
  headers: Record<string, string | undefined>,
  webhookEvent: Record<string, unknown>,
  fetchFn: FetchLike = fetch
): Promise<boolean> {
  const authAlgo = headers['paypal-auth-algo']?.trim();
  const certUrl = headers['paypal-cert-url']?.trim();
  const transmissionId = headers['paypal-transmission-id']?.trim();
  const transmissionSig = headers['paypal-transmission-sig']?.trim();
  const transmissionTime = headers['paypal-transmission-time']?.trim();

  const environment: 'sandbox' | 'live' =
    creds.envMode?.trim().toLowerCase() === 'live' ? 'live' : 'sandbox';

  if (
    !creds.webhookId.trim() ||
    !authAlgo ||
    !certUrl ||
    !isTrustedPayPalCertUrl(certUrl, environment) ||
    !transmissionId ||
    !transmissionSig ||
    !transmissionTime
  ) {
    return false;
  }

  const auth = await getPayPalAccessToken({ ...creds, envMode: environment }, fetchFn);
  if (!auth.ok) return false;

  let response: Response;
  try {
    response = await fetchFn(`${auth.baseUrl}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: creds.webhookId.trim(),
        webhook_event: webhookEvent,
      }),
    });
  } catch {
    return false;
  }

  if (!response.ok) return false;
  try {
    const body = (await response.json()) as { verification_status?: string };
    return String(body.verification_status ?? '').toUpperCase() === 'SUCCESS';
  } catch {
    return false;
  }
}

export async function refundPayPalCapture(
  creds: { clientId: string; clientSecret: string; envMode?: string },
  captureId: string,
  params: { noteToPayer?: string },
  fetchFn: FetchLike = fetch
): Promise<
  | { ok: true; refundId: string; status: string }
  | { ok: false; status: number; code: string; error: string }
> {
  const auth = await getPayPalAccessToken(creds, fetchFn);
  if (!auth.ok) return auth;

  let response: Response;
  try {
    response = await fetchFn(
      `${auth.baseUrl}/v2/payments/captures/${encodeURIComponent(captureId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(
          params.noteToPayer ? { note_to_payer: params.noteToPayer.slice(0, 255) } : {}
        ),
      }
    );
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'PAYPAL_NETWORK_ERROR',
      error: `Impossible de contacter l’API remboursement PayPal (${err instanceof Error ? err.message : 'erreur réseau'}).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const refundId = typeof body.id === 'string' ? body.id : '';
  const status = String(body.status ?? '').toUpperCase();
  if (!response.ok || !refundId || (status !== 'COMPLETED' && status !== 'PENDING')) {
    const msg =
      typeof body.message === 'string' ? body.message : `HTTP ${response.status}`;
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      code: 'PAYPAL_REFUND_ERROR',
      error: `PayPal a refusé le remboursement : ${msg}`,
    };
  }

  return { ok: true, refundId, status };
}
