import type { AuthEmailHooks, MailDeliveryResult } from '../shared/authCore.ts';
import type { FetchLike } from '../shared/waveService.ts';

const DEFAULT_SANDBOX_FROM = 'NEXUS AI GATEWAY <onboarding@resend.dev>';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseSender(rawFrom: string): { name: string; email: string } {
  const trimmed = rawFrom.trim();
  const angleMatch = trimmed.match(/^(.*)<([^>]+)>$/);
  if (angleMatch) {
    return {
      name: angleMatch[1].trim().replace(/^["']|["']$/g, '') || 'NEXUS AI GATEWAY',
      email: angleMatch[2].trim(),
    };
  }
  return {
    name: 'NEXUS AI GATEWAY',
    email: trimmed.includes('@') ? trimmed : 'onboarding@resend.dev',
  };
}

export function extractEmailDomain(rawFrom: string): string | null {
  const parsed = parseSender(rawFrom);
  const at = parsed.email.indexOf('@');
  if (at <= 0) return null;
  const domain = parsed.email.slice(at + 1).trim().toLowerCase();
  return domain || null;
}

function sanitizeProviderDetail(raw: string, secrets: string[]): string {
  let out = raw.replace(/\s+/g, ' ').trim();
  for (const s of secrets) {
    const trimmed = s.trim();
    if (trimmed.length >= 6) {
      out = out.split(trimmed).join('[REDACTED]');
    }
  }
  return out.slice(0, 240);
}

export function extractEmailProviderError(
  rawText: string,
  httpStatus: number,
  provider: 'resend' | 'brevo',
  secretsToRedact: string[] = []
): string {
  const label = provider === 'resend' ? 'Resend' : 'Brevo';
  if (!rawText.trim()) return `${label} HTTP ${httpStatus}`;
  try {
    const parsed = JSON.parse(rawText) as { message?: unknown; name?: unknown; code?: unknown };
    const parts: string[] = [];
    if (typeof parsed.name === 'string' && parsed.name.trim()) parts.push(parsed.name.trim());
    if (typeof parsed.message === 'string' && parsed.message.trim()) parts.push(parsed.message.trim());
    if (parts.length > 0) {
      return sanitizeProviderDetail(`${label} HTTP ${httpStatus}: ${parts.join(' — ')}`, secretsToRedact);
    }
  } catch {
    // Non-JSON error body
  }
  return sanitizeProviderDetail(`${label} HTTP ${httpStatus}: ${rawText}`, secretsToRedact);
}

export type EmailProviderKind = 'resend' | 'brevo' | 'none';

export interface EmailReadinessInfo {
  configured: boolean;
  provider: EmailProviderKind;
  label: string;
  resendKeyPresent: boolean;
  brevoKeyPresent: boolean;
  mailFromConfigured: boolean;
  effectiveFrom: string;
  senderDomain: string | null;
  usingSandboxSender: boolean;
  missingKeys: string[];
  warning?: string;
}

export function resolveEmailProvider(config: {
  resendApiKey?: string;
  brevoApiKey?: string;
}): EmailProviderKind {
  if (config.resendApiKey?.trim()) return 'resend';
  if (config.brevoApiKey?.trim()) return 'brevo';
  return 'none';
}

export function resolveEmailReadiness(config: {
  resendApiKey?: string;
  brevoApiKey?: string;
  mailFrom?: string;
}): EmailReadinessInfo {
  const resendKeyPresent = Boolean(config.resendApiKey?.trim());
  const brevoKeyPresent = Boolean(config.brevoApiKey?.trim());
  const provider = resolveEmailProvider(config);
  const mailFromRaw = config.mailFrom?.trim() || '';
  const mailFromConfigured = Boolean(mailFromRaw);
  const effectiveFrom = mailFromRaw || DEFAULT_SANDBOX_FROM;
  const senderDomain = extractEmailDomain(effectiveFrom);
  const usingSandboxSender = !mailFromConfigured || senderDomain === 'resend.dev';

  const missingKeys: string[] = [];
  if (!resendKeyPresent && !brevoKeyPresent) {
    missingKeys.push('RESEND_API_KEY (ou BREVO_API_KEY)');
  }
  if (!mailFromConfigured) {
    missingKeys.push('MAIL_FROM');
  }

  let warning: string | undefined;
  if (provider === 'resend' && usingSandboxSender) {
    warning =
      'MAIL_FROM non configuré ou adresse sandbox onboarding@resend.dev active : Resend limite l’envoi aux adresses vérifiées du compte jusqu’à la configuration d’un domaine vérifié.';
  } else if (provider === 'brevo' && !mailFromConfigured) {
    warning =
      'MAIL_FROM non configuré : configurez un expéditeur vérifié dans Brevo (ex. NEXUS Security <security@votre-domaine.com>).';
  }

  const label =
    provider === 'resend'
      ? 'Resend API'
      : provider === 'brevo'
        ? 'Brevo SMTP API'
        : 'Non configuré';

  return {
    configured: provider !== 'none',
    provider,
    label,
    resendKeyPresent,
    brevoKeyPresent,
    mailFromConfigured,
    effectiveFrom,
    senderDomain,
    usingSandboxSender,
    missingKeys,
    warning,
  };
}

export interface EmailProviderProbeResult {
  ok: boolean;
  status: 'operational' | 'unconfigured' | 'error';
  provider: EmailProviderKind;
  httpStatus?: number;
  detail: string;
  verifiedDomainsCount?: number;
  senderDomainMatched?: boolean | null;
}

export async function probeEmailProvider(
  config: {
    resendApiKey?: string;
    brevoApiKey?: string;
    mailFrom?: string;
  },
  fetchFn: FetchLike = fetch
): Promise<EmailProviderProbeResult> {
  const readiness = resolveEmailReadiness(config);
  const resendKey = config.resendApiKey?.trim() || '';
  const brevoKey = config.brevoApiKey?.trim() || '';

  if (readiness.provider === 'none') {
    return {
      ok: false,
      status: 'unconfigured',
      provider: 'none',
      detail: 'RESEND_API_KEY et BREVO_API_KEY absents : aucun fournisseur e-mail configuré.',
    };
  }

  if (readiness.provider === 'resend') {
    try {
      const response = await fetchFn('https://api.resend.com/domains', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          Accept: 'application/json',
        },
      });
      const rawText = await response.text().catch(() => '');

      if (!response.ok) {
        const msgLower = rawText.toLowerCase();
        // Resend sending-only API keys return HTTP 401/403 with "restricted to only send emails" on GET /domains
        if ((response.status === 401 || response.status === 403) && msgLower.includes('only send')) {
          return {
            ok: true,
            status: 'operational',
            provider: 'resend',
            httpStatus: response.status,
            senderDomainMatched: null,
            detail: readiness.mailFromConfigured
              ? `Clé Resend valide (scope envoi uniquement). Expéditeur : ${readiness.effectiveFrom}.`
              : `Clé Resend valide (scope envoi uniquement), mais MAIL_FROM est absent (mode sandbox onboarding@resend.dev).`,
          };
        }
        return {
          ok: false,
          status: 'error',
          provider: 'resend',
          httpStatus: response.status,
          detail: extractEmailProviderError(rawText, response.status, 'resend', [resendKey]),
        };
      }

      let domains: Array<{ name?: string; status?: string }> = [];
      try {
        const parsed = JSON.parse(rawText) as { data?: Array<{ name?: string; status?: string }> };
        if (Array.isArray(parsed.data)) domains = parsed.data;
      } catch {
        domains = [];
      }

      const verifiedDomains = domains
        .filter((d) => String(d.status ?? '').toLowerCase() === 'verified' && typeof d.name === 'string')
        .map((d) => String(d.name).toLowerCase());

      const senderDomain = readiness.senderDomain;
      const senderDomainMatched =
        readiness.mailFromConfigured && senderDomain && senderDomain !== 'resend.dev'
          ? verifiedDomains.includes(senderDomain)
          : null;

      if (readiness.mailFromConfigured && senderDomain && senderDomain !== 'resend.dev' && senderDomainMatched === false) {
        return {
          ok: false,
          status: 'error',
          provider: 'resend',
          httpStatus: response.status,
          verifiedDomainsCount: verifiedDomains.length,
          senderDomainMatched: false,
          detail: `Clé Resend valide, mais le domaine de MAIL_FROM (${senderDomain}) n’est pas vérifié dans Resend (${verifiedDomains.length} domaine(s) vérifié(s)).`,
        };
      }

      return {
        ok: true,
        status: 'operational',
        provider: 'resend',
        httpStatus: response.status,
        verifiedDomainsCount: verifiedDomains.length,
        senderDomainMatched,
        detail: readiness.mailFromConfigured
          ? `Connexion Resend vérifiée (HTTP ${response.status}) · ${verifiedDomains.length} domaine(s) vérifié(s) · MAIL_FROM=${readiness.effectiveFrom}.`
          : `Connexion Resend vérifiée (HTTP ${response.status}), mais MAIL_FROM non défini (${verifiedDomains.length} domaine(s) vérifié(s)).`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'error',
        provider: 'resend',
        detail: `Erreur réseau Resend : ${err instanceof Error ? err.message : 'connexion impossible'}`,
      };
    }
  }

  // Brevo read-only account check
  try {
    const response = await fetchFn('https://api.brevo.com/v3/account', {
      method: 'GET',
      headers: {
        'api-key': brevoKey,
        Accept: 'application/json',
      },
    });
    const rawText = await response.text().catch(() => '');
    if (!response.ok) {
      return {
        ok: false,
        status: 'error',
        provider: 'brevo',
        httpStatus: response.status,
        detail: extractEmailProviderError(rawText, response.status, 'brevo', [brevoKey]),
      };
    }
    return {
      ok: true,
      status: 'operational',
      provider: 'brevo',
      httpStatus: response.status,
      detail: `Connexion Brevo vérifiée (HTTP ${response.status}) · Expéditeur=${readiness.effectiveFrom}.`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      provider: 'brevo',
      detail: `Erreur réseau Brevo : ${err instanceof Error ? err.message : 'connexion impossible'}`,
    };
  }
}

export function createTransactionalEmailHooks(
  config: {
    resendApiKey?: string;
    brevoApiKey?: string;
    mailFrom?: string;
  },
  fetchFn: FetchLike = fetch
): AuthEmailHooks {
  const resendKey = config.resendApiKey?.trim() || '';
  const brevoKey = config.brevoApiKey?.trim() || '';
  const from = config.mailFrom?.trim() || DEFAULT_SANDBOX_FROM;

  const sendViaResend = async (params: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<MailDeliveryResult> => {
    try {
      const response = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });

      if (!response.ok) {
        const msg = await response.text().catch(() => '');
        const detail = extractEmailProviderError(msg, response.status, 'resend', [resendKey]);
        console.error('Resend email API error:', response.status);
        return { delivered: false, channel: 'resend', detail };
      }

      return { delivered: true, channel: 'resend' };
    } catch (err) {
      console.error('Resend network error:', err);
      return {
        delivered: false,
        channel: 'resend',
        detail: `Erreur réseau fournisseur Resend : ${err instanceof Error ? err.message : 'échec'}`,
      };
    }
  };

  const sendViaBrevo = async (params: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<MailDeliveryResult> => {
    const sender = parseSender(from);
    try {
      const response = await fetchFn('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: params.to }],
          subject: params.subject,
          htmlContent: params.html,
          textContent: params.text,
        }),
      });

      if (!response.ok) {
        const msg = await response.text().catch(() => '');
        const detail = extractEmailProviderError(msg, response.status, 'brevo', [brevoKey]);
        console.error('Brevo email API error:', response.status);
        return { delivered: false, channel: 'brevo', detail };
      }

      return { delivered: true, channel: 'brevo' };
    } catch (err) {
      console.error('Brevo network error:', err);
      return {
        delivered: false,
        channel: 'brevo',
        detail: `Erreur réseau fournisseur Brevo : ${err instanceof Error ? err.message : 'échec'}`,
      };
    }
  };

  const sendEmail = async (params: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<MailDeliveryResult> => {
    if (resendKey) {
      return sendViaResend(params);
    }
    if (brevoKey) {
      return sendViaBrevo(params);
    }
    return {
      delivered: false,
      channel: 'preview',
      detail: 'Aucun fournisseur e-mail configuré (RESEND_API_KEY ou BREVO_API_KEY absent).',
    };
  };

  return {
    async sendVerificationEmail({ to, fullName, code, expiresMinutes }) {
      const safeName = escapeHtml(fullName);
      const safeCode = escapeHtml(code);
      return sendEmail({
        to,
        subject: 'NEXUS AI GATEWAY — Vérifiez votre adresse e-mail',
        text: `Bonjour ${fullName},\n\nVoici votre code de vérification NEXUS AI GATEWAY : ${code}\nCe code expire dans ${expiresMinutes} minutes.\n\nNEXUS AI GATEWAY`,
        html: `<div style="font-family:'DM Sans',Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#070D1A;color:#E2E8F0;border-radius:10px;border:1px solid #1E293B">
          <h2 style="margin:0 0 12px;color:#FFFFFF;">NEXUS AI GATEWAY</h2>
          <p style="margin:0 0 16px;color:#CBD5E1;">Bonjour ${safeName},</p>
          <p style="margin:0 0 16px;color:#CBD5E1;">Utilisez ce code de vérification à usage unique pour activer votre compte personnel :</p>
          <div style="font-family:'JetBrains Mono',monospace;font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#0E1729;border:1px solid #2563EB;border-radius:8px;color:#60A5FA;text-align:center;margin-bottom:16px;">${safeCode}</div>
          <p style="margin:0;font-size:12px;color:#94A3B8;">Ce code expire dans ${expiresMinutes} minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>
        </div>`,
      });
    },

    async sendPasswordResetEmail({ to, fullName, code, expiresMinutes }) {
      const safeName = escapeHtml(fullName);
      const safeCode = escapeHtml(code);
      return sendEmail({
        to,
        subject: 'NEXUS AI GATEWAY — Réinitialisation de mot de passe',
        text: `Bonjour ${fullName},\n\nVoici votre code de réinitialisation NEXUS AI GATEWAY : ${code}\nCe code expire dans ${expiresMinutes} minutes.\n\nNEXUS AI GATEWAY`,
        html: `<div style="font-family:'DM Sans',Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#070D1A;color:#E2E8F0;border-radius:10px;border:1px solid #1E293B">
          <h2 style="margin:0 0 12px;color:#FFFFFF;">NEXUS AI GATEWAY</h2>
          <p style="margin:0 0 16px;color:#CBD5E1;">Bonjour ${safeName},</p>
          <p style="margin:0 0 16px;color:#CBD5E1;">Voici votre code à usage unique pour réinitialiser votre mot de passe :</p>
          <div style="font-family:'JetBrains Mono',monospace;font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#0E1729;border:1px solid #7C3AED;border-radius:8px;color:#A78BFA;text-align:center;margin-bottom:16px;">${safeCode}</div>
          <p style="margin:0;font-size:12px;color:#94A3B8;">Expire dans ${expiresMinutes} minutes. Toutes vos sessions actives seront déconnectées après modification.</p>
        </div>`,
      });
    },
  };
}
