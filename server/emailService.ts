import type { AuthEmailHooks, MailDeliveryResult } from '../shared/authCore.ts';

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

export type EmailProviderKind = 'resend' | 'brevo' | 'none';

export function resolveEmailProvider(config: {
  resendApiKey?: string;
  brevoApiKey?: string;
}): EmailProviderKind {
  if (config.resendApiKey?.trim()) return 'resend';
  if (config.brevoApiKey?.trim()) return 'brevo';
  return 'none';
}

export function createTransactionalEmailHooks(config: {
  resendApiKey?: string;
  brevoApiKey?: string;
  mailFrom?: string;
}): AuthEmailHooks {
  const resendKey = config.resendApiKey?.trim() || '';
  const brevoKey = config.brevoApiKey?.trim() || '';
  const from = config.mailFrom?.trim() || 'NEXUS AI GATEWAY <onboarding@resend.dev>';

  const sendViaResend = async (params: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<MailDeliveryResult> => {
    try {
      const response = await fetch('https://api.resend.com/emails', {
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
        console.error('Resend email API error:', response.status, msg);
        return { delivered: false, channel: 'preview', detail: `Resend HTTP ${response.status}` };
      }

      return { delivered: true, channel: 'resend' };
    } catch (err) {
      console.error('Resend network error:', err);
      return { delivered: false, channel: 'preview', detail: 'Erreur réseau fournisseur Resend' };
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
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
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
        console.error('Brevo email API error:', response.status, msg);
        return { delivered: false, channel: 'preview', detail: `Brevo HTTP ${response.status}` };
      }

      return { delivered: true, channel: 'brevo' };
    } catch (err) {
      console.error('Brevo network error:', err);
      return { delivered: false, channel: 'preview', detail: 'Erreur réseau fournisseur Brevo' };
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
