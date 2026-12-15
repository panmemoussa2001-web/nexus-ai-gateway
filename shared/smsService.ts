import { validateSafeHttpsUrl } from './cryptoHelpers';
import type { FetchLike } from './waveService';

export interface ClientSmsEnvConfig {
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM_NUMBER?: string;
  SMS_WEBHOOK_URL?: string;
  SMS_WEBHOOK_AUTH_TOKEN?: string;
}

export type SmsProviderKind = 'twilio' | 'webhook' | 'none';

export interface SmsDeliveryResult {
  delivered: boolean;
  provider: SmsProviderKind;
  detail?: string;
}

export interface ClientSmsHooks {
  isConfigured: () => boolean;
  getProvider: () => SmsProviderKind;
  sendVerificationSms: (params: {
    to: string;
    fullName: string;
    code: string;
    expiresMinutes: number;
  }) => Promise<SmsDeliveryResult>;
}

export interface SmsReadinessDetails {
  configured: boolean;
  provider: SmsProviderKind;
  label: string;
  twilioSidPresent: boolean;
  twilioTokenPresent: boolean;
  twilioFromPresent: boolean;
  twilioPartialConfig: boolean;
  webhookUrlPresent: boolean;
  webhookUrlValid: boolean;
  webhookAuthTokenPresent: boolean;
  missingKeys: string[];
  warning?: string;
}

export interface SmsProviderProbeResult {
  ok: boolean;
  status: 'operational' | 'unconfigured' | 'error';
  provider: SmsProviderKind;
  httpStatus?: number;
  detail: string;
}

export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.trim().replace(/[\s().-]+/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2)}`;
  }
  return cleaned;
}

export function isValidPhoneNumber(raw: string): boolean {
  const normalized = normalizePhoneNumber(raw);
  return /^\+?[0-9]{8,15}$/.test(normalized);
}

export function resolveClientSmsProvider(env: ClientSmsEnvConfig): {
  configured: boolean;
  provider: SmsProviderKind;
  label: string;
} {
  const sid = env.TWILIO_ACCOUNT_SID?.trim();
  const token = env.TWILIO_AUTH_TOKEN?.trim();
  const from = env.TWILIO_FROM_NUMBER?.trim();
  if (sid && token && from) {
    return { configured: true, provider: 'twilio', label: 'Twilio Programmable SMS' };
  }

  const webhookUrl = env.SMS_WEBHOOK_URL?.trim();
  if (webhookUrl && validateSafeHttpsUrl(webhookUrl).ok) {
    return { configured: true, provider: 'webhook', label: 'Webhook SMS HTTPS' };
  }

  return { configured: false, provider: 'none', label: 'Non configuré' };
}

export function resolveSmsReadinessDetails(env: ClientSmsEnvConfig): SmsReadinessDetails {
  const sid = env.TWILIO_ACCOUNT_SID?.trim() || '';
  const token = env.TWILIO_AUTH_TOKEN?.trim() || '';
  const from = env.TWILIO_FROM_NUMBER?.trim() || '';
  const webhookUrl = env.SMS_WEBHOOK_URL?.trim() || '';
  const webhookAuthToken = env.SMS_WEBHOOK_AUTH_TOKEN?.trim() || '';

  const twilioSidPresent = Boolean(sid);
  const twilioTokenPresent = Boolean(token);
  const twilioFromPresent = Boolean(from);
  const twilioAny = twilioSidPresent || twilioTokenPresent || twilioFromPresent;
  const twilioComplete = twilioSidPresent && twilioTokenPresent && twilioFromPresent;
  const twilioPartialConfig = twilioAny && !twilioComplete;

  const webhookUrlPresent = Boolean(webhookUrl);
  const webhookValidation = webhookUrlPresent ? validateSafeHttpsUrl(webhookUrl) : null;
  const webhookUrlValid = Boolean(webhookValidation?.ok);

  const missingKeys: string[] = [];
  if (!twilioComplete && !webhookUrlValid) {
    if (twilioPartialConfig) {
      if (!twilioSidPresent) missingKeys.push('TWILIO_ACCOUNT_SID');
      if (!twilioTokenPresent) missingKeys.push('TWILIO_AUTH_TOKEN');
      if (!twilioFromPresent) missingKeys.push('TWILIO_FROM_NUMBER');
    } else {
      missingKeys.push(
        'TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER (ou SMS_WEBHOOK_URL)'
      );
    }
  }

  let warning: string | undefined;
  if (twilioPartialConfig && !webhookUrlValid) {
    warning = `Configuration Twilio incomplète : ${missingKeys.join(', ')} manquant(s).`;
  } else if (webhookUrlPresent && !webhookUrlValid && !twilioComplete) {
    warning = webhookValidation && !webhookValidation.ok ? webhookValidation.error : 'SMS_WEBHOOK_URL invalide.';
  } else if (!twilioComplete && webhookUrlValid && !webhookAuthToken) {
    warning = 'SMS_WEBHOOK_AUTH_TOKEN non défini : votre webhook HTTPS est appelé sans jeton Bearer.';
  }

  const base = resolveClientSmsProvider(env);
  return {
    ...base,
    twilioSidPresent,
    twilioTokenPresent,
    twilioFromPresent,
    twilioPartialConfig,
    webhookUrlPresent,
    webhookUrlValid,
    webhookAuthTokenPresent: Boolean(webhookAuthToken),
    missingKeys,
    warning,
  };
}

function sanitizeSmsError(raw: string, secrets: string[]): string {
  let out = raw.replace(/\s+/g, ' ').trim();
  for (const s of secrets) {
    const t = s.trim();
    if (t.length >= 6) {
      out = out.split(t).join('[REDACTED]');
    }
  }
  return out.slice(0, 240);
}

export function extractTwilioErrorDetail(
  rawText: string,
  httpStatus: number,
  secretsToRedact: string[] = []
): string {
  if (!rawText.trim()) return `Twilio HTTP ${httpStatus}`;
  try {
    const parsed = JSON.parse(rawText) as { message?: unknown; code?: unknown };
    const code = parsed.code !== undefined ? ` #${String(parsed.code)}` : '';
    const msg = typeof parsed.message === 'string' && parsed.message.trim() ? parsed.message.trim() : '';
    if (msg) {
      return sanitizeSmsError(`Twilio HTTP ${httpStatus}${code}: ${msg}`, secretsToRedact);
    }
  } catch {
    // Non-JSON response
  }
  return sanitizeSmsError(`Twilio HTTP ${httpStatus}: ${rawText}`, secretsToRedact);
}

export async function probeSmsProvider(
  env: ClientSmsEnvConfig,
  fetchFn: FetchLike = fetch
): Promise<SmsProviderProbeResult> {
  const details = resolveSmsReadinessDetails(env);

  if (details.twilioPartialConfig && !details.configured) {
    return {
      ok: false,
      status: 'error',
      provider: 'none',
      detail: details.warning || 'Configuration Twilio incomplète.',
    };
  }

  if (details.webhookUrlPresent && !details.webhookUrlValid && !details.configured) {
    return {
      ok: false,
      status: 'error',
      provider: 'none',
      detail: details.warning || 'URL SMS_WEBHOOK_URL invalide ou bloquée par la sécurité SSRF.',
    };
  }

  if (!details.configured) {
    return {
      ok: false,
      status: 'unconfigured',
      provider: 'none',
      detail: 'Aucun fournisseur SMS configuré (Twilio ou Webhook SMS HTTPS requis).',
    };
  }

  if (details.provider === 'twilio') {
    const sid = env.TWILIO_ACCOUNT_SID!.trim();
    const token = env.TWILIO_AUTH_TOKEN!.trim();
    const from = env.TWILIO_FROM_NUMBER!.trim();
    const auth = btoa(`${sid}:${token}`);
    try {
      const res = await fetchFn(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}.json`,
        {
          method: 'GET',
          headers: {
            Authorization: `Basic ${auth}`,
            Accept: 'application/json',
          },
        }
      );
      const rawText = await res.text().catch(() => '');
      if (!res.ok) {
        return {
          ok: false,
          status: 'error',
          provider: 'twilio',
          httpStatus: res.status,
          detail: extractTwilioErrorDetail(rawText, res.status, [sid, token]),
        };
      }
      return {
        ok: true,
        status: 'operational',
        provider: 'twilio',
        httpStatus: res.status,
        detail: `Compte Twilio vérifié (HTTP ${res.status}) · Expéditeur configuré (${from}).`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'error',
        provider: 'twilio',
        detail: `Erreur réseau Twilio : ${err instanceof Error ? err.message : 'connexion impossible'}`,
      };
    }
  }

  // HTTPS Webhook SMS configured & SSRF-validated
  const authStatus = details.webhookAuthTokenPresent
    ? 'avec authentification Bearer'
    : 'sans jeton Bearer (SMS_WEBHOOK_AUTH_TOKEN recommandé)';
  return {
    ok: true,
    status: 'operational',
    provider: 'webhook',
    detail: `Passerelle Webhook SMS HTTPS valide configurée ${authStatus}.`,
  };
}

export function createTransactionalSmsHooks(
  env: ClientSmsEnvConfig,
  fetchFn: FetchLike = fetch
): ClientSmsHooks {
  const readiness = resolveClientSmsProvider(env);

  const sendMessage = async (toPhone: string, messageBody: string): Promise<SmsDeliveryResult> => {
    if (!readiness.configured) {
      return {
        delivered: false,
        provider: 'none',
        detail:
          'Aucun fournisseur SMS configuré côté serveur (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER ou SMS_WEBHOOK_URL requis).',
      };
    }

    if (readiness.provider === 'twilio') {
      const sid = env.TWILIO_ACCOUNT_SID!.trim();
      const token = env.TWILIO_AUTH_TOKEN!.trim();
      const from = env.TWILIO_FROM_NUMBER!.trim();
      const body = new URLSearchParams({ To: toPhone, From: from, Body: messageBody }).toString();
      const auth = btoa(`${sid}:${token}`);

      try {
        const res = await fetchFn(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
          }
        );
        if (res.ok) {
          return { delivered: true, provider: 'twilio', detail: 'SMS transmis via Twilio.' };
        }
        const rawErr = await res.text().catch(() => '');
        return {
          delivered: false,
          provider: 'twilio',
          detail: extractTwilioErrorDetail(rawErr, res.status, [sid, token]),
        };
      } catch (err) {
        return {
          delivered: false,
          provider: 'twilio',
          detail: err instanceof Error ? err.message : 'Erreur réseau Twilio',
        };
      }
    }

    const webhookCheck = validateSafeHttpsUrl(env.SMS_WEBHOOK_URL!.trim());
    if (!webhookCheck.ok) {
      return { delivered: false, provider: 'webhook', detail: webhookCheck.error };
    }

    const webhookToken = env.SMS_WEBHOOK_AUTH_TOKEN?.trim();
    try {
      const res = await fetchFn(webhookCheck.normalizedUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(webhookToken ? { Authorization: `Bearer ${webhookToken}` } : {}),
        },
        body: JSON.stringify({
          to: toPhone,
          message: messageBody,
          source: 'NEXUS AI GATEWAY',
        }),
      });
      return res.ok
        ? { delivered: true, provider: 'webhook', detail: 'SMS transmis via Webhook HTTPS.' }
        : { delivered: false, provider: 'webhook', detail: `Webhook SMS HTTP ${res.status}` };
    } catch (err) {
      return {
        delivered: false,
        provider: 'webhook',
        detail: err instanceof Error ? err.message : 'Erreur réseau Webhook SMS',
      };
    }
  };

  return {
    isConfigured: () => readiness.configured,
    getProvider: () => readiness.provider,
    async sendVerificationSms({ to, fullName, code, expiresMinutes }) {
      const safeFirst = fullName.trim().split(/\s+/)[0] || 'Client';
      const body = `NEXUS AI GATEWAY (${safeFirst}) : votre code de vérification à usage unique est ${code}. Expire dans ${expiresMinutes} min.`;
      return sendMessage(to, body);
    },
  };
}
