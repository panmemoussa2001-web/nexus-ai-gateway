import { validateSafeHttpsUrl } from './cryptoHelpers';
import type { FetchLike } from './waveService';

export interface ClientSmsEnvConfig {
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM_NUMBER?: string;
  SMS_WEBHOOK_URL?: string;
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
        return res.ok
          ? { delivered: true, provider: 'twilio', detail: 'SMS transmis via Twilio.' }
          : { delivered: false, provider: 'twilio', detail: `Twilio HTTP ${res.status}` };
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

    try {
      const res = await fetchFn(webhookCheck.normalizedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
