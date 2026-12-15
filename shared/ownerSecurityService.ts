import {
  generateVerificationCode,
  sha256Hex,
  timingSafeEqualStrings,
  verifyPassword,
  type ServiceError,
  type SqlDatabase,
} from './authCore';
import { decryptSecret, encryptSecret, validateSafeHttpsUrl } from './cryptoHelpers';
import {
  maskEmailAddress,
  safeLogVerificationDelivery,
  safeRecordCentralNotification,
} from './controlCenterService';
import type { FetchLike } from './waveService';
import type { OwnerNotificationRecord, OwnerSecuritySummary } from '../src/types/nexus';

export interface SmsEnvConfig {
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM_NUMBER?: string;
  SMS_WEBHOOK_URL?: string;
  SMS_WEBHOOK_AUTH_TOKEN?: string;
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  MAIL_FROM?: string;
  ALLOW_DEV_MAIL_PREVIEW?: string;
}

interface OwnerSecurityRow {
  id: string;
  owner_user_id: string;
  encrypted_phone: string | null;
  masked_phone: string;
  phone_verified: number;
  phone_otp_hash: string | null;
  phone_otp_expires_at: string | null;
  secondary_method: 'backup_codes' | 'email_2fa' | 'totp';
  backup_codes_hashes_json: string;
  sms_provider: 'none' | 'twilio' | 'webhook';
  alert_on_new_client: number;
  alert_on_payment_received: number;
  alert_on_payment_failed: number;
  alert_on_critical_agent_action: number;
  alert_on_new_contact_request: number;
  alert_on_sensitive_security_event: number;
  updated_at: string;
}

interface OwnerNotificationRow {
  id: string;
  owner_user_id: string;
  event_type: string;
  severity: 'info' | 'warning' | 'critical';
  channel: 'in_app' | 'email' | 'sms';
  delivery_status: 'recorded' | 'sent' | 'provider_not_configured' | 'failed';
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export type OwnerAlertRuleKey =
  | 'new_client'
  | 'payment_received'
  | 'payment_failed'
  | 'critical_agent_action'
  | 'new_contact_request'
  | 'sensitive_security_event';

function genId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

export function maskPhoneNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\s+/g, '');
  if (!digits) return 'Non configuré';
  if (digits.length <= 5) return '•••••';
  const prefix = digits.slice(0, digits.startsWith('+') ? 5 : 2);
  const suffix = digits.slice(-3);
  return `${prefix}••••${suffix}`;
}

export class NexusOwnerSecurityService {
  private readonly db: SqlDatabase;
  private readonly sessionSecret: string;
  private readonly smsEnv: SmsEnvConfig;
  private readonly fetchFn: FetchLike;

  constructor(
    db: SqlDatabase,
    options: { sessionSecret: string; smsEnv?: SmsEnvConfig; fetchFn?: FetchLike }
  ) {
    this.db = db;
    this.sessionSecret = options.sessionSecret;
    this.smsEnv = options.smsEnv ?? {};
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private async verifyOwner(userId: string): Promise<{ id: string; email: string; full_name: string; password_hash: string } | ServiceError> {
    const row = await this.db.get<{
      id: string;
      email: string;
      full_name: string;
      password_hash: string;
      role: string;
      status: string;
    }>('SELECT id, email, full_name, password_hash, role, status FROM users WHERE id = ?', [userId]);

    if (!row || row.role !== 'admin' || row.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'OWNER_ONLY',
        error: 'Accès strictement réservé au propriétaire NEXUS.',
      };
    }
    return row;
  }

  private resolveSmsReadiness(): { configured: boolean; provider: 'none' | 'twilio' | 'webhook'; label: string } {
    const sid = this.smsEnv.TWILIO_ACCOUNT_SID?.trim();
    const token = this.smsEnv.TWILIO_AUTH_TOKEN?.trim();
    const from = this.smsEnv.TWILIO_FROM_NUMBER?.trim();
    if (sid && token && from) {
      return { configured: true, provider: 'twilio', label: 'Twilio Programmable SMS' };
    }
    const webhookUrl = this.smsEnv.SMS_WEBHOOK_URL?.trim();
    if (webhookUrl && validateSafeHttpsUrl(webhookUrl).ok) {
      return { configured: true, provider: 'webhook', label: 'Webhook SMS HTTPS' };
    }
    return { configured: false, provider: 'none', label: 'Non configuré' };
  }

  private async sendRealSms(toPhone: string, messageBody: string): Promise<{ delivered: boolean; detail: string }> {
    const readiness = this.resolveSmsReadiness();
    if (!readiness.configured) {
      return {
        delivered: false,
        detail: 'Fournisseur SMS non configuré (TWILIO_ACCOUNT_SID / SMS_WEBHOOK_URL absent).',
      };
    }

    if (readiness.provider === 'twilio') {
      const sid = this.smsEnv.TWILIO_ACCOUNT_SID!.trim();
      const token = this.smsEnv.TWILIO_AUTH_TOKEN!.trim();
      const from = this.smsEnv.TWILIO_FROM_NUMBER!.trim();
      const body = new URLSearchParams({ To: toPhone, From: from, Body: messageBody }).toString();
      const auth = btoa(`${sid}:${token}`);
      try {
        const res = await this.fetchFn(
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
          return { delivered: true, detail: `SMS Twilio envoyé (HTTP ${res.status}).` };
        }
        const errJson = await res.json().catch(() => ({} as { message?: string; code?: number }));
        const msgPart = errJson?.message ? ` : ${String(errJson.message).slice(0, 160)}` : '';
        return { delivered: false, detail: `Erreur Twilio HTTP ${res.status}${msgPart}` };
      } catch (err) {
        return {
          delivered: false,
          detail: `Erreur réseau Twilio : ${err instanceof Error ? err.message : 'échec'}`,
        };
      }
    }

    const webhookCheck = validateSafeHttpsUrl(this.smsEnv.SMS_WEBHOOK_URL!.trim());
    if (!webhookCheck.ok) {
      return { delivered: false, detail: webhookCheck.error };
    }
    const webhookToken = this.smsEnv.SMS_WEBHOOK_AUTH_TOKEN?.trim();
    try {
      const res = await this.fetchFn(webhookCheck.normalizedUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(webhookToken ? { Authorization: `Bearer ${webhookToken}` } : {}),
        },
        body: JSON.stringify({ to: toPhone, message: messageBody, source: 'nexus-owner-security' }),
      });
      return res.ok
        ? { delivered: true, detail: `SMS webhook envoyé (HTTP ${res.status}).` }
        : { delivered: false, detail: `Erreur webhook SMS HTTP ${res.status}.` };
    } catch (err) {
      return {
        delivered: false,
        detail: `Erreur réseau webhook SMS : ${err instanceof Error ? err.message : 'échec'}`,
      };
    }
  }

  private async sendRealOwnerEmail(toEmail: string, subject: string, textBody: string): Promise<boolean> {
    const resendKey = this.smsEnv.RESEND_API_KEY?.trim();
    const brevoKey = this.smsEnv.BREVO_API_KEY?.trim();
    const from = this.smsEnv.MAIL_FROM?.trim() || 'NEXUS AI GATEWAY <onboarding@resend.dev>';
    if (resendKey) {
      try {
        const res = await this.fetchFn('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ to: [toEmail], from, subject, text: textBody }),
        });
        return res.ok;
      } catch {
        return false;
      }
    }
    if (brevoKey) {
      const angleMatch = from.match(/^(.*)<([^>]+)>$/);
      const sender = angleMatch
        ? {
            name: angleMatch[1].trim().replace(/^["']|["']$/g, '') || 'NEXUS AI GATEWAY',
            email: angleMatch[2].trim(),
          }
        : { name: 'NEXUS AI GATEWAY', email: from.includes('@') ? from : 'onboarding@resend.dev' };
      try {
        const res = await this.fetchFn('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': brevoKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ sender, to: [{ email: toEmail }], subject, textContent: textBody }),
        });
        return res.ok;
      } catch {
        return false;
      }
    }
    return false;
  }

  async getSecuritySummary(ownerUserId: string): Promise<{ ok: true; security: OwnerSecuritySummary } | ServiceError> {
    const owner = await this.verifyOwner(ownerUserId);
    if ('ok' in owner) return owner;

    const row = await this.db.get<OwnerSecurityRow>(
      `SELECT * FROM owner_security_settings WHERE id = 'OWNER_PRIMARY'`
    );
    const sms = this.resolveSmsReadiness();

    return {
      ok: true,
      security: {
        configured: Boolean(row?.encrypted_phone),
        maskedPhone: row?.masked_phone ?? 'Non configuré',
        phoneVerified: Boolean(row?.phone_verified),
        secondaryMethod: row?.secondary_method ?? 'backup_codes',
        smsProviderConfigured: sms.configured,
        smsProviderLabel: sms.label,
        smsHonestStatusFr: sms.configured
          ? `Fournisseur SMS actif (${sms.label}).`
          : 'Fournisseur SMS non configuré côté serveur — les alertes critiques restent journalisées dans NEXUS et envoyées par e-mail si RESEND_API_KEY est présent.',
        smsHonestStatusEn: sms.configured
          ? `SMS provider active (${sms.label}).`
          : 'SMS provider not configured on server — critical alerts are recorded in NEXUS and emailed when RESEND_API_KEY is present.',
        alerts: {
          onNewClient: row ? Boolean(row.alert_on_new_client) : true,
          onPaymentReceived: row ? Boolean(row.alert_on_payment_received) : true,
          onPaymentFailed: row ? Boolean(row.alert_on_payment_failed) : true,
          onCriticalAgentAction: row ? Boolean(row.alert_on_critical_agent_action) : true,
          onNewContactRequest: row ? Boolean(row.alert_on_new_contact_request) : true,
          onSensitiveSecurityEvent: row ? Boolean(row.alert_on_sensitive_security_event) : true,
        },
        updatedAt: row?.updated_at ?? null,
      },
    };
  }

  async updatePhoneWithReauth(
    ownerUserId: string,
    input: { currentPassword: string; phone: string }
  ): Promise<{ ok: true; security: OwnerSecuritySummary } | ServiceError> {
    const owner = await this.verifyOwner(ownerUserId);
    if ('ok' in owner) return owner;

    const validPass = await verifyPassword(input.currentPassword || '', owner.password_hash);
    if (!validPass) {
      return {
        ok: false,
        status: 401,
        code: 'REAUTH_FAILED',
        error: 'Mot de passe propriétaire incorrect. Ré-authentification requise pour modifier le numéro privé.',
      };
    }

    const cleanPhone = input.phone.trim().replace(/\s+/g, '');
    if (!/^\+?[0-9]{7,18}$/.test(cleanPhone)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PHONE',
        error: 'Numéro de téléphone invalide (format international recommandé, ex. +221771234567).',
      };
    }

    const encrypted = await encryptSecret(cleanPhone, this.sessionSecret);
    const masked = maskPhoneNumber(cleanPhone);
    const nowIso = new Date().toISOString();
    const sms = this.resolveSmsReadiness();

    await this.db.run(
      `INSERT INTO owner_security_settings (
         id, owner_user_id, encrypted_phone, masked_phone, phone_verified, sms_provider, updated_at
       ) VALUES ('OWNER_PRIMARY', ?, ?, ?, 0, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         owner_user_id = excluded.owner_user_id,
         encrypted_phone = excluded.encrypted_phone,
         masked_phone = excluded.masked_phone,
         phone_verified = 0,
         phone_otp_hash = NULL,
         phone_otp_expires_at = NULL,
         sms_provider = excluded.sms_provider,
         updated_at = excluded.updated_at`,
      [ownerUserId, encrypted, masked, sms.provider, nowIso]
    );

    await this.emitOwnerAlert({
      ruleKey: 'sensitive_security_event',
      severity: 'warning',
      title: 'Modification du numéro privé propriétaire',
      body: `Le numéro de sécurité privé a été mis à jour (${masked}) après ré-authentification.`,
    });

    return this.getSecuritySummary(ownerUserId);
  }

  async sendPhoneOtp(
    ownerUserId: string
  ): Promise<{ ok: true; smsDelivered: boolean; detail: string; previewOtp?: string } | ServiceError> {
    const owner = await this.verifyOwner(ownerUserId);
    if ('ok' in owner) return owner;

    const now = Date.now();
    const bucket = `owner_otp:${ownerUserId}`;
    const rl = await this.db.get<{ attempts: number; window_start_ms: number }>(
      'SELECT attempts, window_start_ms FROM rate_limits WHERE bucket_key = ?',
      [bucket]
    );
    if (rl && now - rl.window_start_ms < 15 * 60_000 && rl.attempts >= 5) {
      return {
        ok: false,
        status: 429,
        code: 'OTP_RATE_LIMITED',
        error: 'Trop de demandes de code OTP SMS. Patientez 15 minutes.',
      };
    }
    await this.db.run(
      `INSERT INTO rate_limits (bucket_key, attempts, window_start_ms, blocked_until_ms)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(bucket_key) DO UPDATE SET
         attempts = CASE WHEN ? - window_start_ms < 900000 THEN attempts + 1 ELSE 1 END,
         window_start_ms = CASE WHEN ? - window_start_ms < 900000 THEN window_start_ms ELSE ? END`,
      [bucket, now, now, now, now]
    );

    const row = await this.db.get<OwnerSecurityRow>(
      `SELECT * FROM owner_security_settings WHERE id = 'OWNER_PRIMARY'`
    );
    const phone = await decryptSecret(row?.encrypted_phone, this.sessionSecret);
    if (!row || !phone) {
      return {
        ok: false,
        status: 400,
        code: 'OWNER_PHONE_NOT_CONFIGURED',
        error: 'Enregistrez d’abord votre numéro privé avant d’envoyer un code OTP.',
      };
    }

    const otp = generateVerificationCode();
    const otpHash = await sha256Hex(`owner-otp:${ownerUserId}:${otp}`);
    const expiresAt = new Date(now + 10 * 60_000).toISOString();

    await this.db.run(
      `UPDATE owner_security_settings SET phone_otp_hash = ?, phone_otp_expires_at = ?, updated_at = ? WHERE id = 'OWNER_PRIMARY'`,
      [otpHash, expiresAt, new Date(now).toISOString()]
    );

    const smsResult = await this.sendRealSms(
      phone,
      `NEXUS AI GATEWAY — Code OTP sécurité propriétaire : ${otp} (valide 10 min)`
    );

    const smsStatus = smsResult.delivered
      ? 'sent'
      : this.resolveSmsReadiness().configured
        ? 'failed'
        : 'provider_not_configured';

    await this.db.run(
      `INSERT INTO owner_notifications (id, owner_user_id, event_type, severity, channel, delivery_status, title, body, created_at)
       VALUES (?, ?, 'owner_phone_otp', 'info', 'sms', ?, 'Demande OTP vérification téléphone', ?, ?)`,
      [genId('NX-NTF'), ownerUserId, smsStatus, smsResult.detail, new Date(now).toISOString()]
    );

    await safeLogVerificationDelivery(this.db, {
      userId: ownerUserId,
      codeType: 'owner_phone_otp',
      channel: 'sms',
      recipient: phone,
      recipientKind: 'phone',
      status: smsStatus,
      provider: this.resolveSmsReadiness().provider,
      errorDetail: smsResult.detail,
    });

    return {
      ok: true,
      smsDelivered: smsResult.delivered,
      detail: smsResult.detail,
      ...(!smsResult.delivered && this.smsEnv.ALLOW_DEV_MAIL_PREVIEW === 'true'
        ? { previewOtp: otp }
        : {}),
    };
  }

  async verifyPhoneOtp(ownerUserId: string, code: string): Promise<{ ok: true; security: OwnerSecuritySummary } | ServiceError> {
    const owner = await this.verifyOwner(ownerUserId);
    if ('ok' in owner) return owner;

    const clean = code.trim();
    if (!/^\d{6}$/.test(clean)) {
      return { ok: false, status: 400, code: 'INVALID_OTP', error: 'Code OTP à 6 chiffres requis.' };
    }

    const row = await this.db.get<OwnerSecurityRow>(
      `SELECT * FROM owner_security_settings WHERE id = 'OWNER_PRIMARY'`
    );
    if (!row || !row.phone_otp_hash || !row.phone_otp_expires_at || Date.parse(row.phone_otp_expires_at) < Date.now()) {
      return { ok: false, status: 400, code: 'OTP_EXPIRED', error: 'Code OTP invalide ou expiré.' };
    }

    const candidateHash = await sha256Hex(`owner-otp:${ownerUserId}:${clean}`);
    if (!timingSafeEqualStrings(candidateHash, row.phone_otp_hash)) {
      return { ok: false, status: 400, code: 'INVALID_OTP', error: 'Code OTP incorrect.' };
    }

    await this.db.run(
      `UPDATE owner_security_settings SET phone_verified = 1, phone_otp_hash = NULL, phone_otp_expires_at = NULL, updated_at = ? WHERE id = 'OWNER_PRIMARY'`,
      [new Date().toISOString()]
    );

    return this.getSecuritySummary(ownerUserId);
  }

  async updateSecurityConfig(
    ownerUserId: string,
    input: {
      secondaryMethod?: 'backup_codes' | 'email_2fa' | 'totp';
      alerts?: Partial<OwnerSecuritySummary['alerts']>;
      regenerateBackupCodes?: boolean;
    }
  ): Promise<{ ok: true; security: OwnerSecuritySummary; generatedBackupCodes?: string[] } | ServiceError> {
    const owner = await this.verifyOwner(ownerUserId);
    if ('ok' in owner) return owner;

    const existing = await this.db.get<OwnerSecurityRow>(
      `SELECT * FROM owner_security_settings WHERE id = 'OWNER_PRIMARY'`
    );
    const nowIso = new Date().toISOString();
    const method =
      input.secondaryMethod && ['backup_codes', 'email_2fa', 'totp'].includes(input.secondaryMethod)
        ? input.secondaryMethod
        : existing?.secondary_method ?? 'backup_codes';

    let generatedBackupCodes: string[] | undefined;
    let hashesJson = existing?.backup_codes_hashes_json ?? '[]';
    if (input.regenerateBackupCodes) {
      generatedBackupCodes = [];
      const hashes: string[] = [];
      for (let i = 0; i < 8; i += 1) {
        const code = `NX-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
        generatedBackupCodes.push(code);
        hashes.push(await sha256Hex(`backup:${ownerUserId}:${code}`));
      }
      hashesJson = JSON.stringify(hashes);
    }

    const alerts = {
      onNewClient: input.alerts?.onNewClient ?? (existing ? Boolean(existing.alert_on_new_client) : true),
      onPaymentReceived: input.alerts?.onPaymentReceived ?? (existing ? Boolean(existing.alert_on_payment_received) : true),
      onPaymentFailed: input.alerts?.onPaymentFailed ?? (existing ? Boolean(existing.alert_on_payment_failed) : true),
      onCriticalAgentAction:
        input.alerts?.onCriticalAgentAction ?? (existing ? Boolean(existing.alert_on_critical_agent_action) : true),
      onNewContactRequest:
        input.alerts?.onNewContactRequest ?? (existing ? Boolean(existing.alert_on_new_contact_request) : true),
      onSensitiveSecurityEvent:
        input.alerts?.onSensitiveSecurityEvent ?? (existing ? Boolean(existing.alert_on_sensitive_security_event) : true),
    };

    await this.db.run(
      `INSERT INTO owner_security_settings (
         id, owner_user_id, secondary_method, backup_codes_hashes_json,
         alert_on_new_client, alert_on_payment_received, alert_on_payment_failed,
         alert_on_critical_agent_action, alert_on_new_contact_request, alert_on_sensitive_security_event,
         updated_at
       ) VALUES ('OWNER_PRIMARY', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         secondary_method = excluded.secondary_method,
         backup_codes_hashes_json = excluded.backup_codes_hashes_json,
         alert_on_new_client = excluded.alert_on_new_client,
         alert_on_payment_received = excluded.alert_on_payment_received,
         alert_on_payment_failed = excluded.alert_on_payment_failed,
         alert_on_critical_agent_action = excluded.alert_on_critical_agent_action,
         alert_on_new_contact_request = excluded.alert_on_new_contact_request,
         alert_on_sensitive_security_event = excluded.alert_on_sensitive_security_event,
         updated_at = excluded.updated_at`,
      [
        ownerUserId,
        method,
        hashesJson,
        alerts.onNewClient ? 1 : 0,
        alerts.onPaymentReceived ? 1 : 0,
        alerts.onPaymentFailed ? 1 : 0,
        alerts.onCriticalAgentAction ? 1 : 0,
        alerts.onNewContactRequest ? 1 : 0,
        alerts.onSensitiveSecurityEvent ? 1 : 0,
        nowIso,
      ]
    );

    const summary = await this.getSecuritySummary(ownerUserId);
    if (!summary.ok) return summary;
    return { ok: true, security: summary.security, ...(generatedBackupCodes ? { generatedBackupCodes } : {}) };
  }

  async emitOwnerAlert(input: {
    ruleKey: OwnerAlertRuleKey;
    severity: 'info' | 'warning' | 'critical';
    title: string;
    body: string;
  }): Promise<void> {
    const owner = await this.db.get<{ id: string; email: string }>(
      `SELECT id, email FROM users WHERE role = 'admin' AND status = 'active' ORDER BY created_at ASC LIMIT 1`
    );
    if (!owner) return;

    const settings = await this.db.get<OwnerSecurityRow>(
      `SELECT * FROM owner_security_settings WHERE id = 'OWNER_PRIMARY'`
    );
    const ruleEnabled = !settings
      ? true
      : input.ruleKey === 'new_client'
        ? Boolean(settings.alert_on_new_client)
        : input.ruleKey === 'payment_received'
          ? Boolean(settings.alert_on_payment_received)
          : input.ruleKey === 'payment_failed'
            ? Boolean(settings.alert_on_payment_failed)
            : input.ruleKey === 'critical_agent_action'
              ? Boolean(settings.alert_on_critical_agent_action)
              : input.ruleKey === 'new_contact_request'
                ? Boolean(settings.alert_on_new_contact_request)
                : Boolean(settings.alert_on_sensitive_security_event);

    if (!ruleEnabled) return;

    const nowIso = new Date().toISOString();
    await this.db.run(
      `INSERT INTO owner_notifications (id, owner_user_id, event_type, severity, channel, delivery_status, title, body, created_at)
       VALUES (?, ?, ?, ?, 'in_app', 'recorded', ?, ?, ?)`,
      [genId('NX-NTF'), owner.id, input.ruleKey, input.severity, input.title, input.body, nowIso]
    );

    const centralDeliveries: Array<{
      channel: 'in_app' | 'email' | 'sms';
      maskedTarget: string;
      status: 'delivered' | 'sent' | 'failed' | 'provider_not_configured';
      provider: string;
      errorDetail?: string;
    }> = [
      {
        channel: 'in_app',
        maskedTarget: 'owner-control-center',
        status: 'delivered',
        provider: 'nexus_internal',
      },
    ];

    if (this.smsEnv.RESEND_API_KEY?.trim()) {
      const sent = await this.sendRealOwnerEmail(
        owner.email,
        `[NEXUS Alerte ${input.severity.toUpperCase()}] ${input.title}`,
        input.body
      );
      await this.db.run(
        `INSERT INTO owner_notifications (id, owner_user_id, event_type, severity, channel, delivery_status, title, body, created_at)
         VALUES (?, ?, ?, ?, 'email', ?, ?, ?, ?)`,
        [genId('NX-NTF'), owner.id, input.ruleKey, input.severity, sent ? 'sent' : 'failed', input.title, input.body, nowIso]
      );
      centralDeliveries.push({
        channel: 'email',
        maskedTarget: maskEmailAddress(owner.email),
        status: sent ? 'sent' : 'failed',
        provider: 'resend',
      });
    }

    if (input.severity === 'critical' || input.severity === 'warning') {
      const smsReady = this.resolveSmsReadiness();
      const phone = await decryptSecret(settings?.encrypted_phone, this.sessionSecret);
      if (smsReady.configured && phone && settings?.phone_verified) {
        const res = await this.sendRealSms(phone, `NEXUS [${input.severity.toUpperCase()}]: ${input.title}`);
        await this.db.run(
          `INSERT INTO owner_notifications (id, owner_user_id, event_type, severity, channel, delivery_status, title, body, created_at)
           VALUES (?, ?, ?, ?, 'sms', ?, ?, ?, ?)`,
          [genId('NX-NTF'), owner.id, input.ruleKey, input.severity, res.delivered ? 'sent' : 'failed', input.title, res.detail, nowIso]
        );
        centralDeliveries.push({
          channel: 'sms',
          maskedTarget: maskPhoneNumber(phone),
          status: res.delivered ? 'sent' : 'failed',
          provider: smsReady.provider,
          errorDetail: res.detail,
        });
      } else if (input.severity === 'critical') {
        const reason = smsReady.configured
          ? 'Numéro privé propriétaire absent ou non vérifié par OTP.'
          : 'Fournisseur SMS non configuré côté serveur (aucun SMS simulé).';
        await this.db.run(
          `INSERT INTO owner_notifications (id, owner_user_id, event_type, severity, channel, delivery_status, title, body, created_at)
           VALUES (?, ?, ?, ?, 'sms', 'provider_not_configured', ?, ?, ?)`,
          [genId('NX-NTF'), owner.id, input.ruleKey, input.severity, input.title, reason, nowIso]
        );
        centralDeliveries.push({
          channel: 'sms',
          maskedTarget: settings?.masked_phone || '***',
          status: 'provider_not_configured',
          provider: smsReady.provider,
          errorDetail: reason,
        });
      }
    }

    const category =
      input.ruleKey === 'new_client' || input.ruleKey === 'new_contact_request'
        ? 'clients'
        : input.ruleKey === 'payment_received' || input.ruleKey === 'payment_failed'
          ? 'finances'
          : input.ruleKey === 'critical_agent_action'
            ? 'ai_agents'
            : 'security';

    await safeRecordCentralNotification(this.db, {
      category,
      eventType: input.ruleKey,
      severity: input.severity,
      actorUserId: owner.id,
      title: input.title,
      body: input.body,
      deliveries: centralDeliveries,
    });
  }

  async listNotifications(
    ownerUserId: string
  ): Promise<{ ok: true; notifications: OwnerNotificationRecord[] } | ServiceError> {
    const owner = await this.verifyOwner(ownerUserId);
    if ('ok' in owner) return owner;

    const rows = await this.db.all<OwnerNotificationRow>(
      `SELECT * FROM owner_notifications WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 100`,
      [ownerUserId]
    );
    return {
      ok: true,
      notifications: rows.map((n) => ({
        id: n.id,
        eventType: n.event_type,
        severity: n.severity,
        channel: n.channel,
        deliveryStatus: n.delivery_status,
        title: n.title,
        body: n.body,
        readAt: n.read_at,
        createdAt: n.created_at,
      })),
    };
  }

  async markNotificationsRead(ownerUserId: string, notificationId?: string): Promise<{ ok: true } | ServiceError> {
    const owner = await this.verifyOwner(ownerUserId);
    if ('ok' in owner) return owner;

    const nowIso = new Date().toISOString();
    if (notificationId) {
      await this.db.run(
        `UPDATE owner_notifications SET read_at = ? WHERE id = ? AND owner_user_id = ? AND read_at IS NULL`,
        [nowIso, notificationId, ownerUserId]
      );
    } else {
      await this.db.run(
        `UPDATE owner_notifications SET read_at = ? WHERE owner_user_id = ? AND read_at IS NULL`,
        [nowIso, ownerUserId]
      );
    }
    return { ok: true };
  }
}
