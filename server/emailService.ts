import type { AuthEmailHooks, MailDeliveryResult } from '../shared/authCore.ts';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function createTransactionalEmailHooks(config: {
  resendApiKey?: string;
  mailFrom?: string;
}): AuthEmailHooks {
  const apiKey = config.resendApiKey?.trim() || '';
  const from = config.mailFrom?.trim() || 'NEXUS AI GATEWAY <onboarding@resend.dev>';

  const sendViaResend = async (params: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<MailDeliveryResult> => {
    if (!apiKey) {
      return { delivered: false, channel: 'preview', detail: 'RESEND_API_KEY non configuré' };
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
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
      return { delivered: false, channel: 'preview', detail: 'Erreur réseau fournisseur e-mail' };
    }
  };

  return {
    async sendVerificationEmail({ to, fullName, code, expiresMinutes }) {
      const safeName = escapeHtml(fullName);
      const safeCode = escapeHtml(code);
      return sendViaResend({
        to,
        subject: 'NEXUS AI GATEWAY — Vérifiez votre adresse e-mail',
        text: `Bonjour ${fullName},\n\nVoici votre code de vérification NEXUS AI GATEWAY : ${code}\nCe code expire dans ${expiresMinutes} minutes.\n\nNEXUS — Fondé par Adama Watt`,
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#070D1A;color:#E2E8F0;border-radius:8px;border:1px solid #1E293B">
          <h2 style="margin:0 0 12px;color:#FFFFFF;">NEXUS AI GATEWAY</h2>
          <p style="margin:0 0 16px;color:#CBD5E1;">Bonjour ${safeName},</p>
          <p style="margin:0 0 16px;color:#CBD5E1;">Utilisez ce code de vérification pour activer votre compte personnel :</p>
          <div style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#0E1729;border:1px solid #2563EB;border-radius:6px;color:#60A5FA;text-align:center;margin-bottom:16px;">${safeCode}</div>
          <p style="margin:0;font-size:12px;color:#94A3B8;">Ce code expire dans ${expiresMinutes} minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>
        </div>`,
      });
    },

    async sendPasswordResetEmail({ to, fullName, code, expiresMinutes }) {
      const safeName = escapeHtml(fullName);
      const safeCode = escapeHtml(code);
      return sendViaResend({
        to,
        subject: 'NEXUS AI GATEWAY — Réinitialisation de mot de passe',
        text: `Bonjour ${fullName},\n\nVoici votre code de réinitialisation NEXUS AI GATEWAY : ${code}\nCe code expire dans ${expiresMinutes} minutes.\n\nNEXUS — Fondé par Adama Watt`,
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#070D1A;color:#E2E8F0;border-radius:8px;border:1px solid #1E293B">
          <h2 style="margin:0 0 12px;color:#FFFFFF;">NEXUS AI GATEWAY</h2>
          <p style="margin:0 0 16px;color:#CBD5E1;">Bonjour ${safeName},</p>
          <p style="margin:0 0 16px;color:#CBD5E1;">Voici votre code à usage unique pour réinitialiser votre mot de passe :</p>
          <div style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#0E1729;border:1px solid #2563EB;border-radius:6px;color:#60A5FA;text-align:center;margin-bottom:16px;">${safeCode}</div>
          <p style="margin:0;font-size:12px;color:#94A3B8;">Expire dans ${expiresMinutes} minutes. Toutes vos sessions actives seront déconnectées après modification.</p>
        </div>`,
      });
    },
  };
}
