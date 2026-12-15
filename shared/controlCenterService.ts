import type { ServiceError, SqlDatabase } from './authCore';
import type { NexusSaasService } from './saasService';
import type { SmsEnvConfig } from './ownerSecurityService';
import {
  getMultiProviderReadiness,
  getPayPalAccessToken,
  maskPhoneNumber,
  redactSensitiveValues,
  type PaymentEnvConfig,
} from './paymentProviders';
import type { FetchLike } from './waveService';
import { genId, validateSafeHttpsUrl } from './cryptoHelpers';
import { normalizeLanguage } from './i18n';
import {
  extractEmailProviderError,
  probeEmailProvider,
  resolveEmailReadiness,
} from '../server/emailService';
import {
  extractTwilioErrorDetail,
  probeSmsProvider,
  resolveSmsReadinessDetails,
} from './smsService';
import type {
  AppSettingsHistoryRecord,
  AuthDiagnosticsEnvEntry,
  AuthServiceDiagnosticItem,
  AuthServiceDiagnosticStatus,
  AuthServicesDiagnosticsReport,
  Language,
  BillingPlan,
  CentralNotificationRecord,
  FeatureFlagRecord,
  LiveActivityItem,
  OwnerPayPalStatus,
  PlanChangeLogRecord,
  PlanCode,
  PlatformComponentHealth,
  PublicAppConfig,
  SystemIncidentRecord,
  VerificationDeliveryLogRecord,
} from '../src/types/nexus';

export type VerificationCodeType =
  | 'registration_email'
  | 'registration_sms'
  | 'resend_email'
  | 'resend_sms'
  | 'password_reset_email'
  | 'owner_phone_otp'
  | 'owner_test_email'
  | 'owner_test_sms';

export type VerificationChannel = 'email' | 'sms' | 'preview';
export type VerificationDeliveryStatus =
  | 'created'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'provider_not_configured'
  | 'preview_only';

export type NotificationCategory =
  | 'users'
  | 'clients'
  | 'finances'
  | 'ai_agents'
  | 'technical'
  | 'security';

export type NotificationDeliveryStatus =
  | 'created'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'provider_not_configured';

const DEFAULT_PUBLIC_APP_CONFIG: PublicAppConfig = {
  appName: 'NEXUS AI GATEWAY',
  tagline: 'Confiance. Contrôle. Intelligence.',
  description:
    'Passerelle de gouvernance, sécurité et contrôle des agents IA pour les entreprises.',
  defaultLanguage: 'fr',
  maintenanceMode: false,
  maintenanceMessage: '',
  publicContactEnabled: true,
  tosNotice: 'Gouvernance déterministe NEXUS AI GATEWAY — Adama Watt.',
  privacyNotice: 'Chiffrement PBKDF2 / AES-GCM et isolation stricte multi-tenant.',
  updatedAt: '2026-01-01T00:00:00.000Z',
  flags: {
    public_contact_form: true,
    annual_billing: true,
    service_catalog: true,
    public_api_v1: true,
    connectors_outbound: true,
    client_messaging: true,
    registration_enabled: true,
  },
};

export function maskEmailAddress(raw: string): string {
  const email = raw.trim().toLowerCase();
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (!domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function maskRecipientForLog(raw: string, kind: 'email' | 'phone'): string {
  if (kind === 'email') return maskEmailAddress(raw);
  return maskPhoneNumber(raw);
}

function redactSummary(text: string, env?: PaymentEnvConfig): string {
  const base = redactSensitiveValues(text || '', env);
  return base
    .replace(/nxk_live_[a-zA-Z0-9_-]+/g, 'nxk_live_[REDACTED]')
    .replace(/nxw_sec_[a-zA-Z0-9_-]+/g, 'nxw_sec_[REDACTED]')
    .replace(/nxs_[A-Za-z0-9._-]+/g, 'nxs_[REDACTED]')
    .replace(/whsec_[a-zA-Z0-9_-]+/gi, 'whsec_[REDACTED]');
}

export async function safeLogVerificationDelivery(
  db: SqlDatabase,
  input: {
    userId?: string | null;
    codeType: VerificationCodeType;
    channel: VerificationChannel;
    recipient: string;
    recipientKind?: 'email' | 'phone';
    status: VerificationDeliveryStatus;
    provider: string;
    providerMessageId?: string | null;
    errorDetail?: string;
  }
): Promise<void> {
  try {
    const kind = input.recipientKind ?? (input.channel === 'sms' ? 'phone' : 'email');
    const masked = maskRecipientForLog(input.recipient, kind);
    const id = genId('NX-VLOG');
    const createdAt = new Date().toISOString();
    const maskedErr = (input.errorDetail ?? '').slice(0, 400);
    try {
      await db.run(
        `INSERT INTO verification_delivery_logs (
           id, user_id, code_type, channel, masked_recipient, status, provider, provider_message_id, error_detail, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.userId ?? null,
          input.codeType,
          input.channel,
          masked,
          input.status,
          input.provider,
          input.providerMessageId ?? null,
          maskedErr,
          createdAt,
        ]
      );
    } catch (insertErr) {
      const errMsg = insertErr instanceof Error ? insertErr.message : String(insertErr ?? '');
      if (/CHECK constraint/i.test(errMsg) && (input.codeType === 'registration_sms' || input.codeType === 'resend_sms')) {
        const legacyCodeType = input.codeType === 'registration_sms' ? 'registration_email' : 'resend_email';
        await db.run(
          `INSERT INTO verification_delivery_logs (
             id, user_id, code_type, channel, masked_recipient, status, provider, provider_message_id, error_detail, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            input.userId ?? null,
            legacyCodeType,
            input.channel,
            masked,
            input.status,
            input.provider,
            input.providerMessageId ?? null,
            `[SMS] ${maskedErr}`.slice(0, 400),
            createdAt,
          ]
        );
      } else {
        throw insertErr;
      }
    }
    if (
      input.status === 'failed' ||
      input.status === 'provider_not_configured' ||
      input.codeType.startsWith('owner_test_')
    ) {
      await safeRecordCentralNotification(db, {
        category: 'security',
        eventType: `verification_${input.codeType}_${input.status}`,
        severity: input.status === 'failed' || input.status === 'provider_not_configured' ? 'warning' : 'info',
        actorUserId: input.userId ?? null,
        title:
          input.status === 'sent'
            ? `Envoi code vérifié (${input.channel.toUpperCase()})`
            : input.status === 'provider_not_configured'
            ? `Fournisseur ${input.channel.toUpperCase()} non configuré`
            : `Échec envoi code (${input.channel.toUpperCase()})`,
        body: `${input.codeType} → ${masked} (${input.provider}) : ${input.errorDetail || input.status}`,
        deliveries: [
          {
            channel: input.channel === 'sms' ? 'sms' : 'email',
            maskedTarget: masked,
            status:
              input.status === 'sent'
                ? 'sent'
                : input.status === 'provider_not_configured'
                ? 'provider_not_configured'
                : 'failed',
            provider: input.provider,
            providerMessageId: input.providerMessageId ?? null,
            errorDetail: input.errorDetail,
          },
        ],
      });
    }
  } catch {
    // Non-blocking when 0011 migration is not yet applied on partial/0001-only DB
  }
}

export async function safeRecordCentralNotification(
  db: SqlDatabase,
  input: {
    category: NotificationCategory;
    eventType: string;
    severity?: 'info' | 'warning' | 'critical';
    actorUserId?: string | null;
    organizationId?: string | null;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
    deliveries?: Array<{
      channel: 'in_app' | 'email' | 'sms';
      maskedTarget: string;
      status: NotificationDeliveryStatus;
      provider: string;
      providerMessageId?: string | null;
      errorDetail?: string;
    }>;
  }
): Promise<string | null> {
  try {
    const eventId = genId('NX-EVT');
    const nowIso = new Date().toISOString();
    await db.run(
      `INSERT INTO notification_events (
         id, category, event_type, severity, actor_user_id, organization_id, title, body, metadata_json, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        eventId,
        input.category,
        input.eventType,
        input.severity ?? 'info',
        input.actorUserId ?? null,
        input.organizationId ?? null,
        input.title.slice(0, 240),
        redactSummary(input.body).slice(0, 1000),
        JSON.stringify(input.metadata ?? {}),
        nowIso,
      ]
    );

    const deliveries =
      input.deliveries && input.deliveries.length > 0
        ? input.deliveries
        : [
            {
              channel: 'in_app' as const,
              maskedTarget: 'owner-control-center',
              status: 'delivered' as const,
              provider: 'nexus_internal',
            },
          ];

    for (const del of deliveries) {
      await db.run(
        `INSERT INTO notification_deliveries (
           id, event_id, channel, masked_target, status, provider, provider_message_id, error_detail, delivered_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          genId('NX-DEL'),
          eventId,
          del.channel,
          del.maskedTarget,
          del.status,
          del.provider,
          del.providerMessageId ?? null,
          (del.errorDetail ?? '').slice(0, 400),
          del.status === 'sent' || del.status === 'delivered' ? nowIso : null,
          nowIso,
        ]
      );
    }
    return eventId;
  } catch {
    return null;
  }
}

export async function getPublicAppConfig(db: SqlDatabase): Promise<PublicAppConfig> {
  try {
    const settings = await db.get<{
      app_name: string;
      tagline: string;
      description: string;
      default_language: 'fr' | 'en';
      maintenance_mode: number;
      maintenance_message: string;
      public_contact_enabled: number;
      tos_notice: string;
      privacy_notice: string;
      updated_at: string;
    }>(`SELECT * FROM application_settings WHERE id = 'GLOBAL'`);

    const flagRows = await db.all<{ flag_key: string; enabled: number }>(
      `SELECT flag_key, enabled FROM feature_flags`
    );
    const flags: Record<string, boolean> = { ...DEFAULT_PUBLIC_APP_CONFIG.flags };
    for (const row of flagRows) {
      flags[row.flag_key] = Boolean(row.enabled);
    }

    if (!settings) {
      return { ...DEFAULT_PUBLIC_APP_CONFIG, flags };
    }

    return {
      appName: settings.app_name || DEFAULT_PUBLIC_APP_CONFIG.appName,
      tagline: settings.tagline || DEFAULT_PUBLIC_APP_CONFIG.tagline,
      description: settings.description || DEFAULT_PUBLIC_APP_CONFIG.description,
      defaultLanguage: normalizeLanguage(settings.default_language, 'fr'),
      maintenanceMode: Boolean(settings.maintenance_mode),
      maintenanceMessage: settings.maintenance_message || '',
      publicContactEnabled: Boolean(settings.public_contact_enabled),
      tosNotice: settings.tos_notice || DEFAULT_PUBLIC_APP_CONFIG.tosNotice,
      privacyNotice: settings.privacy_notice || DEFAULT_PUBLIC_APP_CONFIG.privacyNotice,
      updatedAt: settings.updated_at,
      flags,
    };
  } catch {
    return { ...DEFAULT_PUBLIC_APP_CONFIG };
  }
}

export class NexusControlCenterService {
  private readonly db: SqlDatabase;
  private readonly smsEnv: SmsEnvConfig;
  private readonly paymentEnv: PaymentEnvConfig;
  private readonly fetchFn: FetchLike;
  private readonly runtimeName: 'cloudflare_workers' | 'node_express';
  private readonly sessionSecretConfigured: boolean;
  private readonly allowPreviewCodes: boolean;

  constructor(
    db: SqlDatabase,
    options?: {
      smsEnv?: SmsEnvConfig;
      paymentEnv?: PaymentEnvConfig;
      fetchFn?: FetchLike;
      runtimeName?: 'cloudflare_workers' | 'node_express';
      sessionSecretConfigured?: boolean;
      allowPreviewCodes?: boolean;
    }
  ) {
    this.db = db;
    this.smsEnv = options?.smsEnv ?? {};
    this.paymentEnv = options?.paymentEnv ?? {};
    this.fetchFn = options?.fetchFn ?? fetch;
    this.runtimeName = options?.runtimeName ?? 'node_express';
    this.sessionSecretConfigured = options?.sessionSecretConfigured ?? true;
    this.allowPreviewCodes =
      options?.allowPreviewCodes ?? this.smsEnv.ALLOW_DEV_MAIL_PREVIEW === 'true';
  }

  private async verifyOwner(ownerUserId: string): Promise<{ ok: true; email: string } | ServiceError> {
    const row = await this.db.get<{ role: string; status: string; email: string }>(
      `SELECT role, status, email FROM users WHERE id = ?`,
      [ownerUserId]
    );
    if (!row || row.role !== 'admin' || row.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'OWNER_ONLY',
        error: 'Accès strictement réservé au propriétaire NEXUS.',
      };
    }
    return { ok: true, email: row.email };
  }

  // ==================== VERIFICATION CODE LOGS & REAL DELIVERY TEST ====================

  async listVerificationLogs(
    ownerUserId: string,
    filters?: { status?: string; codeType?: string; limit?: number }
  ): Promise<{ ok: true; logs: VerificationDeliveryLogRecord[] } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const where: string[] = [];
    const params: unknown[] = [];
    if (filters?.status && filters.status !== 'ALL') {
      where.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.codeType && filters.codeType !== 'ALL') {
      where.push('code_type = ?');
      params.push(filters.codeType);
    }
    const limit = Math.min(200, Math.max(10, Number(filters?.limit ?? 80)));
    const rows = await this.db.all<{
      id: string;
      user_id: string | null;
      code_type: VerificationDeliveryLogRecord['codeType'];
      channel: VerificationDeliveryLogRecord['channel'];
      masked_recipient: string;
      status: VerificationDeliveryLogRecord['status'];
      provider: string;
      provider_message_id: string | null;
      error_detail: string;
      created_at: string;
    }>(
      `SELECT * FROM verification_delivery_logs ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY created_at DESC LIMIT ${limit}`,
      params
    );

    return {
      ok: true,
      logs: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        codeType: r.code_type,
        channel: r.channel,
        maskedRecipient: r.masked_recipient,
        status: r.status,
        provider: r.provider,
        providerMessageId: r.provider_message_id,
        errorDetail: r.error_detail,
        createdAt: r.created_at,
      })),
    };
  }

  async testVerificationDelivery(
    ownerUserId: string,
    input: { channel: 'email' | 'sms'; recipient: string }
  ): Promise<{ ok: true; status: string; provider: string; detail: string } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const target = input.recipient.trim();
    if (!target) {
      return { ok: false, status: 400, code: 'RECIPIENT_REQUIRED', error: 'Destinataire requis pour le test.' };
    }

    if (input.channel === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_EMAIL',
          error: 'Adresse e-mail destinataire invalide.',
        };
      }
      const resendKey = this.smsEnv.RESEND_API_KEY?.trim();
      const brevoKey = this.smsEnv.BREVO_API_KEY?.trim();
      const from = this.smsEnv.MAIL_FROM?.trim() || 'NEXUS AI GATEWAY <onboarding@resend.dev>';
      if (!resendKey && !brevoKey) {
        const msg = 'Fournisseur e-mail non configuré (RESEND_API_KEY ou BREVO_API_KEY manquant). Aucun e-mail envoyé.';
        await safeLogVerificationDelivery(this.db, {
          userId: ownerUserId,
          codeType: 'owner_test_email',
          channel: 'email',
          recipient: target,
          recipientKind: 'email',
          status: 'provider_not_configured',
          provider: 'none',
          errorDetail: msg,
        });
        return { ok: false, status: 503, code: 'EMAIL_PROVIDER_NOT_CONFIGURED', error: msg };
      }

      if (resendKey) {
        try {
          const res = await this.fetchFn('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from,
              to: [target],
              subject: 'NEXUS Control Center — Test réel d’envoi e-mail',
              text: `Test de connectivité e-mail déclenché depuis NEXUS Control Center (${new Date().toISOString()}).`,
            }),
          });
          const rawText = await res.text().catch(() => '');
          let raw: Record<string, unknown> = {};
          try {
            raw = (rawText ? JSON.parse(rawText) : {}) as Record<string, unknown>;
          } catch {
            raw = {};
          }
          if (!res.ok) {
            const detail = extractEmailProviderError(rawText, res.status, 'resend', [resendKey]);
            await safeLogVerificationDelivery(this.db, {
              userId: ownerUserId,
              codeType: 'owner_test_email',
              channel: 'email',
              recipient: target,
              recipientKind: 'email',
              status: 'failed',
              provider: 'resend',
              errorDetail: detail,
            });
            return { ok: false, status: 502, code: 'RESEND_ERROR', error: detail };
          }
          const messageId = typeof raw.id === 'string' ? raw.id : null;
          await safeLogVerificationDelivery(this.db, {
            userId: ownerUserId,
            codeType: 'owner_test_email',
            channel: 'email',
            recipient: target,
            recipientKind: 'email',
            status: 'sent',
            provider: 'resend',
            providerMessageId: messageId,
            errorDetail: `Envoi accepté par l’API Resend (expéditeur : ${from})`,
          });
          return {
            ok: true,
            status: 'sent',
            provider: 'resend',
            detail: `E-mail de test envoyé via Resend (${messageId ?? 'HTTP 200'}).`,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Erreur réseau Resend';
          await safeLogVerificationDelivery(this.db, {
            userId: ownerUserId,
            codeType: 'owner_test_email',
            channel: 'email',
            recipient: target,
            recipientKind: 'email',
            status: 'failed',
            provider: 'resend',
            errorDetail: msg,
          });
          return { ok: false, status: 502, code: 'RESEND_NETWORK_ERROR', error: msg };
        }
      }

      // Brevo SMTP REST fallback when RESEND_API_KEY is absent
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
            'api-key': brevoKey!,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender,
            to: [{ email: target }],
            subject: 'NEXUS Control Center — Test réel d’envoi e-mail',
            textContent: `Test de connectivité e-mail déclenché depuis NEXUS Control Center (${new Date().toISOString()}).`,
          }),
        });
        const rawText = await res.text().catch(() => '');
        let raw: Record<string, unknown> = {};
        try {
          raw = (rawText ? JSON.parse(rawText) : {}) as Record<string, unknown>;
        } catch {
          raw = {};
        }
        if (!res.ok) {
          const detail = extractEmailProviderError(rawText, res.status, 'brevo', [brevoKey!]);
          await safeLogVerificationDelivery(this.db, {
            userId: ownerUserId,
            codeType: 'owner_test_email',
            channel: 'email',
            recipient: target,
            recipientKind: 'email',
            status: 'failed',
            provider: 'brevo',
            errorDetail: detail,
          });
          return { ok: false, status: 502, code: 'BREVO_ERROR', error: detail };
        }
        const messageId = typeof raw.messageId === 'string' ? raw.messageId : null;
        await safeLogVerificationDelivery(this.db, {
          userId: ownerUserId,
          codeType: 'owner_test_email',
          channel: 'email',
          recipient: target,
          recipientKind: 'email',
          status: 'sent',
          provider: 'brevo',
          providerMessageId: messageId,
          errorDetail: `Envoi accepté par l’API Brevo (expéditeur : ${sender.email})`,
        });
        return { ok: true, status: 'sent', provider: 'brevo', detail: 'E-mail de test envoyé via Brevo.' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur réseau Brevo';
        await safeLogVerificationDelivery(this.db, {
          userId: ownerUserId,
          codeType: 'owner_test_email',
          channel: 'email',
          recipient: target,
          recipientKind: 'email',
          status: 'failed',
          provider: 'brevo',
          errorDetail: msg,
        });
        return { ok: false, status: 502, code: 'BREVO_NETWORK_ERROR', error: msg };
      }
    }

    // SMS Test (Twilio or HTTPS SMS Webhook)
    const normalizedPhone = target.replace(/[\s().-]/g, '');
    if (!/^\+?[1-9]\d{7,14}$/.test(normalizedPhone)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PHONE',
        error: 'Numéro de téléphone invalide (format international +22177... requis).',
      };
    }

    const twilioSid = this.smsEnv.TWILIO_ACCOUNT_SID?.trim();
    const twilioToken = this.smsEnv.TWILIO_AUTH_TOKEN?.trim();
    const twilioFrom = this.smsEnv.TWILIO_FROM_NUMBER?.trim();
    const webhookUrl = this.smsEnv.SMS_WEBHOOK_URL?.trim();
    const webhookToken = this.smsEnv.SMS_WEBHOOK_AUTH_TOKEN?.trim();

    if (twilioSid && twilioToken && twilioFrom) {
      try {
        const auth = btoa(`${twilioSid}:${twilioToken}`);
        const body = new URLSearchParams({
          To: normalizedPhone,
          From: twilioFrom,
          Body: 'NEXUS AI GATEWAY — Test réel passerelle SMS propriétaire.',
        });
        const res = await this.fetchFn(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: body.toString(),
          }
        );
        const rawText = await res.text().catch(() => '');
        let data: Record<string, unknown> = {};
        try {
          data = (rawText ? JSON.parse(rawText) : {}) as Record<string, unknown>;
        } catch {
          data = {};
        }
        if (!res.ok) {
          const detail = extractTwilioErrorDetail(rawText, res.status, [twilioSid, twilioToken]);
          await safeLogVerificationDelivery(this.db, {
            userId: ownerUserId,
            codeType: 'owner_test_sms',
            channel: 'sms',
            recipient: normalizedPhone,
            recipientKind: 'phone',
            status: 'failed',
            provider: 'twilio',
            errorDetail: detail,
          });
          return { ok: false, status: 502, code: 'TWILIO_ERROR', error: detail };
        }
        const sid = typeof data.sid === 'string' ? data.sid : null;
        await safeLogVerificationDelivery(this.db, {
          userId: ownerUserId,
          codeType: 'owner_test_sms',
          channel: 'sms',
          recipient: normalizedPhone,
          recipientKind: 'phone',
          status: 'sent',
          provider: 'twilio',
          providerMessageId: sid,
          errorDetail: 'SMS accepté par Twilio',
        });
        return { ok: true, status: 'sent', provider: 'twilio', detail: 'SMS de test envoyé via Twilio.' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur réseau Twilio';
        await safeLogVerificationDelivery(this.db, {
          userId: ownerUserId,
          codeType: 'owner_test_sms',
          channel: 'sms',
          recipient: normalizedPhone,
          recipientKind: 'phone',
          status: 'failed',
          provider: 'twilio',
          errorDetail: msg,
        });
        return { ok: false, status: 502, code: 'TWILIO_NETWORK_ERROR', error: msg };
      }
    }

    if (webhookUrl) {
      const safeHook = validateSafeHttpsUrl(webhookUrl);
      if (!safeHook.ok) {
        return { ok: false, status: 400, code: 'INVALID_SMS_WEBHOOK_URL', error: safeHook.error };
      }
      try {
        const res = await this.fetchFn(safeHook.normalizedUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(webhookToken ? { Authorization: `Bearer ${webhookToken}` } : {}),
          },
          body: JSON.stringify({
            to: normalizedPhone,
            message: 'NEXUS AI GATEWAY — Test réel passerelle SMS propriétaire.',
            source: 'NEXUS AI GATEWAY',
          }),
        });
        if (!res.ok) {
          const detail = `Échec Webhook SMS HTTP ${res.status}`;
          await safeLogVerificationDelivery(this.db, {
            userId: ownerUserId,
            codeType: 'owner_test_sms',
            channel: 'sms',
            recipient: normalizedPhone,
            recipientKind: 'phone',
            status: 'failed',
            provider: 'sms_webhook',
            errorDetail: detail,
          });
          return { ok: false, status: 502, code: 'SMS_WEBHOOK_ERROR', error: detail };
        }
        await safeLogVerificationDelivery(this.db, {
          userId: ownerUserId,
          codeType: 'owner_test_sms',
          channel: 'sms',
          recipient: normalizedPhone,
          recipientKind: 'phone',
          status: 'sent',
          provider: 'sms_webhook',
          errorDetail: 'SMS accepté par Webhook SMS',
        });
        return { ok: true, status: 'sent', provider: 'sms_webhook', detail: 'SMS de test transmis au Webhook SMS.' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur réseau Webhook SMS';
        await safeLogVerificationDelivery(this.db, {
          userId: ownerUserId,
          codeType: 'owner_test_sms',
          channel: 'sms',
          recipient: normalizedPhone,
          recipientKind: 'phone',
          status: 'failed',
          provider: 'sms_webhook',
          errorDetail: msg,
        });
        return { ok: false, status: 502, code: 'SMS_WEBHOOK_NETWORK_ERROR', error: msg };
      }
    }

    const msg =
      'Fournisseur SMS non configuré (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER ou SMS_WEBHOOK_URL manquant). Aucun SMS envoyé.';
    await safeLogVerificationDelivery(this.db, {
      userId: ownerUserId,
      codeType: 'owner_test_sms',
      channel: 'sms',
      recipient: normalizedPhone,
      recipientKind: 'phone',
      status: 'provider_not_configured',
      provider: 'none',
      errorDetail: msg,
    });
    return { ok: false, status: 503, code: 'SMS_PROVIDER_NOT_CONFIGURED', error: msg };
  }

  // ==================== AUTH SERVICES DIAGNOSTICS ====================

  async getAuthServicesDiagnostics(
    ownerUserId: string,
    options?: { probeExternal?: boolean }
  ): Promise<{ ok: true; diagnostics: AuthServicesDiagnosticsReport } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const checkedAt = new Date().toISOString();
    const probeExternal = Boolean(options?.probeExternal);
    const databaseKind: 'cloudflare-d1' | 'sqlite' =
      this.runtimeName === 'cloudflare_workers' ? 'cloudflare-d1' : 'sqlite';

    // 1. Inspect core auth tables & DB readiness
    let dbHealthy = true;
    let dbErrorMsg: string | null = null;
    const requiredAuthTables = ['users', 'sessions', 'workspaces', 'rate_limits'];
    let existingTableSet = new Set<string>();
    try {
      const tableRows = await this.db.all<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table'`
      );
      existingTableSet = new Set(tableRows.map((r) => r.name));
    } catch (err) {
      dbHealthy = false;
      dbErrorMsg = err instanceof Error ? err.message : 'Erreur lecture base SQL';
    }
    const missingAuthTables = requiredAuthTables.filter((t) => !existingTableSet.has(t));
    if (missingAuthTables.length > 0) {
      dbHealthy = false;
      dbErrorMsg = `Tables d’authentification manquantes : ${missingAuthTables.join(', ')}`;
    }

    // 2. Collect real auth & delivery metrics (non-destructive SELECTs)
    let usersTotal = 0;
    let verifiedUsersTotal = 0;
    let activeSessions = 0;
    let activeRateLimitBlocks = 0;
    let deliverySentCount = 0;
    let deliveryFailedCount = 0;
    let deliveryUnconfiguredCount = 0;
    let recentDeliveryLogs: VerificationDeliveryLogRecord[] = [];

    if (dbHealthy) {
      try {
        const uStat = await this.db.get<{ total: number; verified: number }>(
          `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN email_verified = 1 THEN 1 ELSE 0 END), 0) AS verified FROM users`
        );
        usersTotal = Number(uStat?.total ?? 0);
        verifiedUsersTotal = Number(uStat?.verified ?? 0);

        const sStat = await this.db.get<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM sessions WHERE revoked_at IS NULL AND expires_at > ?`,
          [checkedAt]
        );
        activeSessions = Number(sStat?.cnt ?? 0);

        const nowMs = Date.now();
        const rlStat = await this.db.get<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM rate_limits WHERE blocked_until_ms IS NOT NULL AND blocked_until_ms > ?`,
          [nowMs]
        );
        activeRateLimitBlocks = Number(rlStat?.cnt ?? 0);
      } catch (err) {
        dbHealthy = false;
        dbErrorMsg = err instanceof Error ? err.message : 'Erreur requête authentification';
      }
    }

    if (existingTableSet.has('verification_delivery_logs')) {
      try {
        const counts = await this.db.all<{ status: string; cnt: number }>(
          `SELECT status, COUNT(*) AS cnt FROM verification_delivery_logs GROUP BY status`
        );
        for (const c of counts) {
          if (c.status === 'sent' || c.status === 'delivered') {
            deliverySentCount += Number(c.cnt ?? 0);
          } else if (c.status === 'failed') {
            deliveryFailedCount += Number(c.cnt ?? 0);
          } else if (c.status === 'provider_not_configured') {
            deliveryUnconfiguredCount += Number(c.cnt ?? 0);
          }
        }

        const logRows = await this.db.all<{
          id: string;
          user_id: string | null;
          code_type: VerificationDeliveryLogRecord['codeType'];
          channel: VerificationDeliveryLogRecord['channel'];
          masked_recipient: string;
          status: VerificationDeliveryLogRecord['status'];
          provider: string;
          provider_message_id: string | null;
          error_detail: string;
          created_at: string;
        }>(`SELECT * FROM verification_delivery_logs ORDER BY created_at DESC LIMIT 15`);

        recentDeliveryLogs = logRows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          codeType: r.code_type,
          channel: r.channel,
          maskedRecipient: r.masked_recipient,
          status: r.status,
          provider: r.provider,
          providerMessageId: r.provider_message_id,
          errorDetail: r.error_detail,
          createdAt: r.created_at,
        }));
      } catch {
        // Non-blocking if migration 0011 has restricted columns
      }
    }

    // 3. Evaluate Email (Resend / Brevo) & SMS (Twilio / Webhook) readiness (+ optional live API probe)
    const emailReadiness = resolveEmailReadiness({
      resendApiKey: this.smsEnv.RESEND_API_KEY,
      brevoApiKey: this.smsEnv.BREVO_API_KEY,
      mailFrom: this.smsEnv.MAIL_FROM,
    });
    const smsReadiness = resolveSmsReadinessDetails(this.smsEnv);

    const lastEmailFailure = recentDeliveryLogs.find(
      (l) => l.channel === 'email' && l.status === 'failed'
    );
    const lastSmsFailure = recentDeliveryLogs.find(
      (l) => l.channel === 'sms' && l.status === 'failed'
    );

    let emailStatus: AuthServiceDiagnosticItem['status'] = emailReadiness.configured
      ? 'operational'
      : 'unconfigured';
    let emailSummary = emailReadiness.configured
      ? `${emailReadiness.label} configuré (expéditeur : ${emailReadiness.effectiveFrom}).`
      : 'Aucun fournisseur e-mail configuré (RESEND_API_KEY ou BREVO_API_KEY absent). Aucun e-mail réel ne peut être envoyé.';
    let emailCheckedLive = false;

    if (probeExternal && emailReadiness.configured) {
      emailCheckedLive = true;
      const probe = await probeEmailProvider(
        {
          resendApiKey: this.smsEnv.RESEND_API_KEY,
          brevoApiKey: this.smsEnv.BREVO_API_KEY,
          mailFrom: this.smsEnv.MAIL_FROM,
        },
        this.fetchFn
      );
      emailStatus = probe.status;
      emailSummary = probe.detail;
    } else if (
      emailReadiness.configured &&
      recentDeliveryLogs.some(
        (l) =>
          l.channel === 'email' &&
          l.provider === emailReadiness.provider &&
          l.status === 'failed' &&
          recentDeliveryLogs[0]?.id === l.id
      )
    ) {
      emailStatus = 'error';
      emailSummary = `Le dernier envoi ${emailReadiness.label} a échoué : ${lastEmailFailure?.errorDetail || 'Erreur fournisseur'}`;
    }

    let smsStatus: AuthServiceDiagnosticItem['status'] = smsReadiness.configured
      ? 'operational'
      : smsReadiness.twilioPartialConfig || (smsReadiness.webhookUrlPresent && !smsReadiness.webhookUrlValid)
        ? 'error'
        : 'unconfigured';
    let smsSummary = smsReadiness.configured
      ? `${smsReadiness.label} configuré côté serveur.`
      : smsStatus === 'error'
        ? smsReadiness.warning || 'Configuration SMS incomplète ou invalide.'
        : 'Aucun fournisseur SMS configuré (Twilio ou Webhook SMS HTTPS absent). Les inscriptions SMS renvoient HTTP 503 honnête.';
    let smsCheckedLive = false;

    if (probeExternal && (smsReadiness.configured || smsStatus === 'error')) {
      smsCheckedLive = true;
      const smsProbe = await probeSmsProvider(this.smsEnv, this.fetchFn);
      smsStatus = smsProbe.status;
      smsSummary = smsProbe.detail;
    } else if (
      smsReadiness.configured &&
      recentDeliveryLogs.some(
        (l) => l.channel === 'sms' && l.status === 'failed' && recentDeliveryLogs[0]?.id === l.id
      )
    ) {
      smsStatus = 'error';
      smsSummary = `Le dernier envoi SMS a échoué : ${lastSmsFailure?.errorDetail || 'Erreur fournisseur SMS'}`;
    }

    const services: AuthServiceDiagnosticItem[] = [
      {
        id: 'cloudflare_d1',
        label:
          databaseKind === 'cloudflare-d1'
            ? 'Cloudflare D1 (nexus-auth-db)'
            : 'Base SQL Auth (SQLite / D1)',
        status: dbHealthy ? 'operational' : 'error',
        provider: databaseKind,
        summary: dbHealthy
          ? `${usersTotal} compte(s) enregistré(s) (${verifiedUsersTotal} vérifié(s)) · Schéma Auth complet.`
          : dbErrorMsg || 'Base de données inaccessible ou migrations en attente.',
        missingKeys: missingAuthTables,
        checkedLive: true,
        lastErrorDetail: dbErrorMsg,
      },
      {
        id: 'auth_sessions',
        label: 'Authentification, PBKDF2 & Sessions HMAC',
        status: dbHealthy && this.sessionSecretConfigured ? 'operational' : 'error',
        provider: 'nexus-auth-core',
        summary:
          dbHealthy && this.sessionSecretConfigured
            ? `${activeSessions} session(s) active(s) · ${activeRateLimitBlocks} blocage(s) anti-brute-force actif(s).`
            : !this.sessionSecretConfigured
              ? 'SESSION_SECRET absent ou inférieur à 16 caractères : signature des sessions impossible.'
              : 'Service d’authentification bloqué par erreur base de données.',
        missingKeys: this.sessionSecretConfigured ? [] : ['SESSION_SECRET'],
        checkedLive: true,
      },
      {
        id: 'email_resend',
        label: 'E-mails transactionnels (Resend / Brevo)',
        status: emailStatus,
        provider: emailReadiness.provider,
        summary: emailSummary,
        warning: emailReadiness.warning,
        missingKeys: emailReadiness.missingKeys,
        checkedLive: emailCheckedLive,
        lastErrorAt: lastEmailFailure?.createdAt ?? null,
        lastErrorDetail: lastEmailFailure?.errorDetail ?? null,
      },
      {
        id: 'sms_provider',
        label: 'Codes de vérification SMS (Twilio / Webhook)',
        status: smsStatus,
        provider: smsReadiness.provider,
        summary: smsSummary,
        warning: smsReadiness.warning,
        missingKeys: smsReadiness.missingKeys,
        checkedLive: smsCheckedLive,
        lastErrorAt: lastSmsFailure?.createdAt ?? null,
        lastErrorDetail: lastSmsFailure?.errorDetail ?? null,
      },
      {
        id: 'otp_preview_mode',
        label: 'Politique d’exposition des codes OTP (ALLOW_DEV_MAIL_PREVIEW)',
        status:
          this.allowPreviewCodes && this.runtimeName === 'cloudflare_workers'
            ? 'error'
            : this.allowPreviewCodes
              ? 'unconfigured'
              : 'operational',
        provider: this.allowPreviewCodes ? 'dev_preview_enabled' : 'strict_server_only',
        summary: this.allowPreviewCodes
          ? this.runtimeName === 'cloudflare_workers'
            ? 'ALLOW_DEV_MAIL_PREVIEW=true est actif sur Cloudflare Workers : désactivez-le en production pour ne jamais exposer les codes dans la réponse API.'
            : 'Mode aperçu développement actif localement (aucun code exposé dès que ALLOW_DEV_MAIL_PREVIEW=false).'
          : 'Sécurisé : aucun code OTP n’est retourné dans les réponses HTTP (ALLOW_DEV_MAIL_PREVIEW=false).',
        warning:
          this.allowPreviewCodes && !emailReadiness.configured
            ? 'Tant que Resend ou Brevo n’est pas configuré en production, les utilisateurs ne recevront pas leurs codes par e-mail.'
            : undefined,
        missingKeys: [],
        checkedLive: true,
      },
    ];

    const overallStatus: AuthServiceDiagnosticStatus = services.some((s) => s.status === 'error')
      ? 'error'
      : services.some((s) => s.id !== 'otp_preview_mode' && s.status === 'unconfigured')
        ? 'unconfigured'
        : 'operational';

    const envChecklist: AuthDiagnosticsEnvEntry[] = [
      {
        key: 'SESSION_SECRET',
        category: 'core',
        requiredFor: 'Signature HMAC des sessions & jetons',
        present: this.sessionSecretConfigured,
        secret: true,
        note: 'Requis (>= 32 caractères aléatoires) sur Cloudflare Workers.',
      },
      {
        key: 'RESEND_API_KEY',
        category: 'email',
        requiredFor: 'Envoi réel des codes OTP et alertes par Resend',
        present: emailReadiness.resendKeyPresent,
        secret: true,
        note: 'Clé API Resend (re_...) obtenue sur resend.com/api-keys.',
      },
      {
        key: 'MAIL_FROM',
        category: 'email',
        requiredFor: 'Expéditeur vérifié Resend / Brevo',
        present: emailReadiness.mailFromConfigured,
        secret: false,
        note: 'Ex. "NEXUS AI GATEWAY <security@votre-domaine.com>" avec domaine vérifié.',
      },
      {
        key: 'BREVO_API_KEY',
        category: 'email',
        requiredFor: 'Fournisseur e-mail alternatif (Brevo v3)',
        present: emailReadiness.brevoKeyPresent,
        secret: true,
        note: 'Optionnel si RESEND_API_KEY est déjà configuré.',
      },
      {
        key: 'TWILIO_ACCOUNT_SID',
        category: 'sms',
        requiredFor: 'Envoi SMS OTP via Twilio',
        present: smsReadiness.twilioSidPresent,
        secret: true,
        note: 'Identifiant AC... du compte Twilio.',
      },
      {
        key: 'TWILIO_AUTH_TOKEN',
        category: 'sms',
        requiredFor: 'Authentification API Twilio',
        present: smsReadiness.twilioTokenPresent,
        secret: true,
        note: 'Jeton secret associé à TWILIO_ACCOUNT_SID.',
      },
      {
        key: 'TWILIO_FROM_NUMBER',
        category: 'sms',
        requiredFor: 'Numéro expéditeur SMS Twilio (E.164)',
        present: smsReadiness.twilioFromPresent,
        secret: false,
        note: 'Numéro Twilio ou Sender ID autorisé (ex. +1... ou +221...).',
      },
      {
        key: 'SMS_WEBHOOK_URL',
        category: 'sms',
        requiredFor: 'Passerelle SMS HTTPS alternative',
        present: smsReadiness.webhookUrlPresent,
        secret: false,
        note: 'URL HTTPS publique (anti-SSRF actif, jamais http:// ni IP privée).',
      },
      {
        key: 'SMS_WEBHOOK_AUTH_TOKEN',
        category: 'sms',
        requiredFor: 'Authentification Bearer du Webhook SMS',
        present: smsReadiness.webhookAuthTokenPresent,
        secret: true,
        note: 'Optionnel : envoyé dans Authorization: Bearer <token> vers SMS_WEBHOOK_URL.',
      },
    ];

    const cloudflareSecretsCommands = [
      'npx wrangler secret put RESEND_API_KEY',
      'npx wrangler secret put MAIL_FROM',
      'npx wrangler secret put TWILIO_ACCOUNT_SID',
      'npx wrangler secret put TWILIO_AUTH_TOKEN',
      'npx wrangler secret put TWILIO_FROM_NUMBER',
      '# Optionnel (si passerelle SMS HTTPS personnalisée au lieu de Twilio) :',
      'npx wrangler secret put SMS_WEBHOOK_URL',
      'npx wrangler secret put SMS_WEBHOOK_AUTH_TOKEN',
    ];

    return {
      ok: true,
      diagnostics: {
        checkedAt,
        runtime: this.runtimeName,
        databaseKind,
        probedExternal: probeExternal,
        overallStatus,
        services,
        emailReadiness: {
          configured: emailReadiness.configured,
          provider: emailReadiness.provider,
          mailFromConfigured: emailReadiness.mailFromConfigured,
          effectiveFrom: emailReadiness.effectiveFrom,
          usingSandboxSender: emailReadiness.usingSandboxSender,
          missingKeys: emailReadiness.missingKeys,
          warning: emailReadiness.warning,
        },
        smsReadiness: {
          configured: smsReadiness.configured,
          provider: smsReadiness.provider,
          twilioPartialConfig: smsReadiness.twilioPartialConfig,
          webhookUrlValid: smsReadiness.webhookUrlValid,
          webhookAuthTokenPresent: smsReadiness.webhookAuthTokenPresent,
          missingKeys: smsReadiness.missingKeys,
          warning: smsReadiness.warning,
        },
        metrics: {
          usersTotal,
          verifiedUsersTotal,
          activeSessions,
          activeRateLimitBlocks,
          deliverySentCount,
          deliveryFailedCount,
          deliveryUnconfiguredCount,
        },
        envChecklist,
        recentDeliveryLogs,
        cloudflareSecretsCommands,
      },
    };
  }

  // ==================== CENTRAL NOTIFICATIONS LEDGER ====================

  async listCentralNotifications(
    ownerUserId: string,
    filters?: { category?: string; deliveryStatus?: string; limit?: number }
  ): Promise<{ ok: true; events: CentralNotificationRecord[] } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const where: string[] = [];
    const params: unknown[] = [];
    if (filters?.category && filters.category !== 'ALL') {
      where.push('category = ?');
      params.push(filters.category);
    }
    const limit = Math.min(150, Math.max(10, Number(filters?.limit ?? 60)));

    const events = await this.db.all<{
      id: string;
      category: CentralNotificationRecord['category'];
      event_type: string;
      severity: 'info' | 'warning' | 'critical';
      actor_user_id: string | null;
      organization_id: string | null;
      title: string;
      body: string;
      created_at: string;
    }>(
      `SELECT * FROM notification_events ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY created_at DESC LIMIT ${limit}`,
      params
    );

    const out: CentralNotificationRecord[] = [];
    for (const ev of events) {
      const deliveries = await this.db.all<{
        id: string;
        channel: 'in_app' | 'email' | 'sms';
        masked_target: string;
        status: NotificationDeliveryStatus;
        provider: string;
        provider_message_id: string | null;
        error_detail: string;
        delivered_at: string | null;
        created_at: string;
      }>(`SELECT * FROM notification_deliveries WHERE event_id = ? ORDER BY created_at ASC`, [ev.id]);

      if (
        filters?.deliveryStatus &&
        filters.deliveryStatus !== 'ALL' &&
        !deliveries.some((d) => d.status === filters.deliveryStatus)
      ) {
        continue;
      }

      out.push({
        id: ev.id,
        category: ev.category,
        eventType: ev.event_type,
        severity: ev.severity,
        actorUserId: ev.actor_user_id,
        organizationId: ev.organization_id,
        title: ev.title,
        body: ev.body,
        createdAt: ev.created_at,
        deliveries: deliveries.map((d) => ({
          id: d.id,
          channel: d.channel,
          maskedTarget: d.masked_target,
          status: d.status,
          provider: d.provider,
          providerMessageId: d.provider_message_id,
          errorDetail: d.error_detail,
          deliveredAt: d.delivered_at,
          createdAt: d.created_at,
        })),
      });
    }

    return { ok: true, events: out };
  }

  // ==================== GLOBAL LIVE ACTIVITY FEED ====================

  async getLiveActivity(
    ownerUserId: string,
    filters?: {
      category?: string;
      userId?: string;
      organizationId?: string;
      priority?: string;
      dateFrom?: string;
      dateTo?: string;
      limit?: number;
    }
  ): Promise<{ ok: true; items: LiveActivityItem[] } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const items: LiveActivityItem[] = [];
    const safePush = (item: LiveActivityItem) => {
      items.push({
        ...item,
        detail: redactSummary(item.detail, this.paymentEnv),
      });
    };

    try {
      const users = await this.db.all<{
        id: string;
        full_name: string;
        email: string;
        organization: string;
        created_at: string;
      }>(`SELECT id, full_name, email, organization, created_at FROM users ORDER BY created_at DESC LIMIT 30`);
      for (const u of users) {
        safePush({
          id: `usr:${u.id}`,
          category: 'users',
          priority: 'normal',
          actorLabel: maskEmailAddress(u.email),
          userId: u.id,
          organizationId: null,
          title: `Compte utilisateur : ${u.full_name}`,
          detail: `Organisation : ${u.organization || 'Personnelle'}`,
          status: 'registered',
          createdAt: u.created_at,
        });
      }
    } catch {
      // ignore missing table
    }

    try {
      const payments = await this.db.all<{
        id: string;
        user_id: string;
        order_reference: string;
        amount_fcfa: number;
        provider: string;
        status: string;
        plan_code: string;
        created_at: string;
      }>(`SELECT id, user_id, order_reference, amount_fcfa, provider, status, plan_code, created_at FROM payments ORDER BY created_at DESC LIMIT 40`);
      for (const p of payments) {
        safePush({
          id: `pay:${p.id}`,
          category: 'finances',
          priority: p.status === 'failed' ? 'high' : 'normal',
          actorLabel: p.user_id,
          userId: p.user_id,
          organizationId: null,
          title: `Paiement ${p.provider} · ${Number(p.amount_fcfa).toLocaleString('fr-FR')} FCFA`,
          detail: `Référence ${p.order_reference} · Plan ${p.plan_code}`,
          status: p.status,
          createdAt: p.created_at,
        });
      }
    } catch {
      // ignore
    }

    try {
      const actions = await this.db.all<{
        id: string;
        request_id: string;
        user_id: string;
        organization_id: string | null;
        agent_name: string;
        requested_action: string;
        decision: string;
        risk_level: string;
        created_at: string;
      }>(
        `SELECT id, request_id, user_id, organization_id, agent_name, requested_action, decision, risk_level, created_at
         FROM gateway_actions ORDER BY created_at DESC LIMIT 40`
      );
      for (const a of actions) {
        safePush({
          id: `act:${a.id}`,
          category: 'ai_agents',
          priority:
            a.risk_level === 'high' || a.decision === 'blocked'
              ? 'critical'
              : a.decision === 'require_approval'
                ? 'high'
                : 'normal',
          actorLabel: a.agent_name,
          userId: a.user_id,
          organizationId: a.organization_id,
          title: `Action IA (${a.decision}) · ${a.agent_name}`,
          detail: `${a.requested_action} (${a.request_id})`,
          status: a.decision,
          createdAt: a.created_at,
        });
      }
    } catch {
      // ignore
    }

    try {
      const contacts = await this.db.all<{
        id: string;
        user_id: string | null;
        company_name: string;
        full_name: string;
        sector: string;
        country: string;
        status: string;
        created_at: string;
      }>(`SELECT id, user_id, company_name, full_name, sector, country, status, created_at FROM contact_requests ORDER BY created_at DESC LIMIT 30`);
      for (const c of contacts) {
        safePush({
          id: `cnt:${c.id}`,
          category: 'clients',
          priority: c.status === 'new' ? 'high' : 'normal',
          actorLabel: c.company_name,
          userId: c.user_id,
          organizationId: null,
          title: `Demande entreprise : ${c.company_name}`,
          detail: `${c.full_name} · ${c.sector} (${c.country})`,
          status: c.status,
          createdAt: c.created_at,
        });
      }
    } catch {
      // ignore
    }

    try {
      const orgs = await this.db.all<{
        id: string;
        owner_user_id: string;
        name: string;
        sector: string;
        country: string;
        created_at: string;
      }>(`SELECT id, owner_user_id, name, sector, country, created_at FROM organizations ORDER BY created_at DESC LIMIT 25`);
      for (const o of orgs) {
        safePush({
          id: `org:${o.id}`,
          category: 'clients',
          priority: 'normal',
          actorLabel: o.name,
          userId: o.owner_user_id,
          organizationId: o.id,
          title: `Organisation : ${o.name}`,
          detail: `Secteur ${o.sector} · Pays ${o.country}`,
          status: 'active',
          createdAt: o.created_at,
        });
      }
    } catch {
      // ignore
    }

    try {
      const vLogs = await this.db.all<{
        id: string;
        user_id: string | null;
        code_type: string;
        channel: string;
        masked_recipient: string;
        status: string;
        provider: string;
        created_at: string;
      }>(`SELECT id, user_id, code_type, channel, masked_recipient, status, provider, created_at FROM verification_delivery_logs ORDER BY created_at DESC LIMIT 30`);
      for (const v of vLogs) {
        safePush({
          id: `vlog:${v.id}`,
          category: 'security',
          priority: v.status === 'failed' ? 'high' : 'normal',
          actorLabel: v.masked_recipient,
          userId: v.user_id,
          organizationId: null,
          title: `Envoi code (${v.code_type}) via ${v.provider}`,
          detail: `Canal ${v.channel} → ${v.masked_recipient}`,
          status: v.status,
          createdAt: v.created_at,
        });
      }
    } catch {
      // ignore
    }

    try {
      const incidents = await this.db.all<{
        id: string;
        component: string;
        severity: string;
        status: string;
        title: string;
        detail: string;
        created_at: string;
      }>(`SELECT id, component, severity, status, title, detail, created_at FROM system_incidents ORDER BY created_at DESC LIMIT 20`);
      for (const inc of incidents) {
        safePush({
          id: `inc:${inc.id}`,
          category: 'technical',
          priority: inc.severity === 'critical' ? 'critical' : inc.severity === 'warning' ? 'high' : 'normal',
          actorLabel: inc.component,
          userId: null,
          organizationId: null,
          title: `Incident (${inc.component}) : ${inc.title}`,
          detail: inc.detail,
          status: inc.status,
          createdAt: inc.created_at,
        });
      }
    } catch {
      // ignore
    }

    let filtered = items;
    if (filters?.category && filters.category !== 'ALL') {
      filtered = filtered.filter((i) => i.category === filters.category);
    }
    if (filters?.userId?.trim()) {
      const q = filters.userId.trim().toLowerCase();
      filtered = filtered.filter((i) => (i.userId ?? '').toLowerCase().includes(q) || i.actorLabel.toLowerCase().includes(q));
    }
    if (filters?.organizationId?.trim()) {
      const q = filters.organizationId.trim().toLowerCase();
      filtered = filtered.filter((i) => (i.organizationId ?? '').toLowerCase().includes(q));
    }
    if (filters?.priority && filters.priority !== 'ALL') {
      filtered = filtered.filter((i) => i.priority === filters.priority);
    }
    if (filters?.dateFrom) {
      const t = Date.parse(filters.dateFrom);
      if (Number.isFinite(t)) filtered = filtered.filter((i) => Date.parse(i.createdAt) >= t);
    }
    if (filters?.dateTo) {
      const t = Date.parse(filters.dateTo);
      if (Number.isFinite(t)) filtered = filtered.filter((i) => Date.parse(i.createdAt) <= t);
    }

    filtered.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const limit = Math.min(200, Math.max(10, Number(filters?.limit ?? 80)));
    return { ok: true, items: filtered.slice(0, limit) };
  }

  // ==================== DYNAMIC APPLICATION SETTINGS & FEATURE FLAGS ====================

  async getOwnerAppConfig(ownerUserId: string): Promise<
    | {
        ok: true;
        config: PublicAppConfig;
        featureFlags: FeatureFlagRecord[];
        history: AppSettingsHistoryRecord[];
      }
    | ServiceError
  > {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const config = await getPublicAppConfig(this.db);
    const flagRows = await this.db.all<{
      flag_key: string;
      label_fr: string;
      label_en: string;
      enabled: number;
      updated_at: string;
    }>(`SELECT flag_key, label_fr, label_en, enabled, updated_at FROM feature_flags ORDER BY flag_key ASC`);

    const historyRows = await this.db.all<{
      id: string;
      section: string;
      change_summary: string;
      previous_json: string;
      next_json: string;
      changed_by_user_id: string;
      created_at: string;
    }>(`SELECT * FROM application_settings_history ORDER BY created_at DESC LIMIT 40`);

    return {
      ok: true,
      config,
      featureFlags: flagRows.map((f) => ({
        flagKey: f.flag_key,
        labelFr: f.label_fr,
        labelEn: f.label_en,
        enabled: Boolean(f.enabled),
        updatedAt: f.updated_at,
      })),
      history: historyRows.map((h) => ({
        id: h.id,
        section: h.section,
        changeSummary: h.change_summary,
        previousJson: h.previous_json,
        nextJson: h.next_json,
        changedByUserId: h.changed_by_user_id,
        createdAt: h.created_at,
      })),
    };
  }

  async updateOwnerAppConfig(
    ownerUserId: string,
    input: {
      appName?: string;
      tagline?: string;
      description?: string;
      defaultLanguage?: Language;
      maintenanceMode?: boolean;
      maintenanceMessage?: string;
      publicContactEnabled?: boolean;
      tosNotice?: string;
      privacyNotice?: string;
      flags?: Record<string, boolean>;
      changeSummary?: string;
    }
  ): Promise<
    | {
        ok: true;
        config: PublicAppConfig;
        featureFlags: FeatureFlagRecord[];
        history: AppSettingsHistoryRecord[];
      }
    | ServiceError
  > {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const prev = await getPublicAppConfig(this.db);
    const nowIso = new Date().toISOString();

    const nextAppName = (input.appName ?? prev.appName).trim().slice(0, 80) || prev.appName;
    const nextTagline = (input.tagline ?? prev.tagline).trim().slice(0, 140) || prev.tagline;
    const nextDescription = (input.description ?? prev.description).trim().slice(0, 500) || prev.description;
    const nextLang = input.defaultLanguage ? normalizeLanguage(input.defaultLanguage, prev.defaultLanguage) : prev.defaultLanguage;
    const nextMaint = input.maintenanceMode !== undefined ? input.maintenanceMode : prev.maintenanceMode;
    const nextMaintMsg = (input.maintenanceMessage ?? prev.maintenanceMessage).trim().slice(0, 400);
    const nextContact = input.publicContactEnabled !== undefined ? input.publicContactEnabled : prev.publicContactEnabled;
    const nextTos = (input.tosNotice ?? prev.tosNotice).trim().slice(0, 400) || prev.tosNotice;
    const nextPrivacy = (input.privacyNotice ?? prev.privacyNotice).trim().slice(0, 400) || prev.privacyNotice;

    await this.db.run(
      `INSERT INTO application_settings (
         id, app_name, tagline, description, default_language, maintenance_mode, maintenance_message,
         public_contact_enabled, tos_notice, privacy_notice, updated_by_user_id, updated_at
       ) VALUES ('GLOBAL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         app_name = excluded.app_name,
         tagline = excluded.tagline,
         description = excluded.description,
         default_language = excluded.default_language,
         maintenance_mode = excluded.maintenance_mode,
         maintenance_message = excluded.maintenance_message,
         public_contact_enabled = excluded.public_contact_enabled,
         tos_notice = excluded.tos_notice,
         privacy_notice = excluded.privacy_notice,
         updated_by_user_id = excluded.updated_by_user_id,
         updated_at = excluded.updated_at`,
      [
        nextAppName,
        nextTagline,
        nextDescription,
        nextLang,
        nextMaint ? 1 : 0,
        nextMaintMsg,
        nextContact ? 1 : 0,
        nextTos,
        nextPrivacy,
        ownerUserId,
        nowIso,
      ]
    );

    if (input.flags && typeof input.flags === 'object') {
      for (const [key, enabled] of Object.entries(input.flags)) {
        await this.db.run(
          `UPDATE feature_flags SET enabled = ?, updated_by_user_id = ?, updated_at = ? WHERE flag_key = ?`,
          [enabled ? 1 : 0, ownerUserId, nowIso, key]
        );
      }
    }

    const next = await getPublicAppConfig(this.db);
    await this.db.run(
      `INSERT INTO application_settings_history (
         id, section, change_summary, previous_json, next_json, changed_by_user_id, created_at
       ) VALUES (?, 'application_settings', ?, ?, ?, ?, ?)`,
      [
        genId('NX-HIST'),
        (input.changeSummary?.trim() || 'Mise à jour configuration plateforme NEXUS').slice(0, 240),
        JSON.stringify(prev),
        JSON.stringify(next),
        ownerUserId,
        nowIso,
      ]
    );

    await safeRecordCentralNotification(this.db, {
      category: 'technical',
      eventType: 'app_settings_updated',
      severity: next.maintenanceMode !== prev.maintenanceMode ? 'warning' : 'info',
      actorUserId: ownerUserId,
      title: `Configuration plateforme modifiée`,
      body: input.changeSummary?.trim() || `Maintenance=${next.maintenanceMode ? 'ON' : 'OFF'} · Langue=${next.defaultLanguage}`,
    });

    return this.getOwnerAppConfig(ownerUserId);
  }

  // ==================== TECHNICAL PLATFORM HEALTH & INCIDENTS ====================

  async getPlatformHealth(
    ownerUserId: string,
    requestOrigin?: string
  ): Promise<{ ok: true; components: PlatformComponentHealth[]; incidents: SystemIncidentRecord[] } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    let tablesCount = 0;
    let dbOk = true;
    try {
      const rows = await this.db.all<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'table'`
      );
      tablesCount = rows.length;
    } catch {
      dbOk = false;
    }

    let activeSessionsCount = 0;
    try {
      const sRow = await this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM sessions WHERE revoked_at IS NULL AND expires_at > ?`,
        [new Date().toISOString()]
      );
      activeSessionsCount = Number(sRow?.cnt ?? 0);
    } catch {
      activeSessionsCount = 0;
    }

    let failedVerifCount = 0;
    try {
      const vRow = await this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM verification_delivery_logs WHERE status = 'failed'`
      );
      failedVerifCount = Number(vRow?.cnt ?? 0);
    } catch {
      failedVerifCount = 0;
    }

    let openIncidentsCount = 0;
    let incidents: SystemIncidentRecord[] = [];
    try {
      const incRows = await this.db.all<{
        id: string;
        component: string;
        severity: 'info' | 'warning' | 'critical';
        status: 'open' | 'investigating' | 'resolved';
        title: string;
        detail: string;
        resolution_notes: string;
        created_by_user_id: string;
        resolved_at: string | null;
        created_at: string;
        updated_at: string;
      }>(`SELECT * FROM system_incidents ORDER BY created_at DESC LIMIT 50`);
      incidents = incRows.map((i) => ({
        id: i.id,
        component: i.component,
        severity: i.severity,
        status: i.status,
        title: i.title,
        detail: i.detail,
        resolutionNotes: i.resolution_notes,
        createdByUserId: i.created_by_user_id,
        resolvedAt: i.resolved_at,
        createdAt: i.created_at,
        updatedAt: i.updated_at,
      }));
      openIncidentsCount = incidents.filter((i) => i.status !== 'resolved').length;
    } catch {
      incidents = [];
    }

    const hasResend = Boolean(this.smsEnv.RESEND_API_KEY?.trim());
    const hasBrevo = Boolean(this.smsEnv.BREVO_API_KEY?.trim());
    const emailConfigured = hasResend || hasBrevo;
    const smsConfigured = Boolean(
      (this.smsEnv.TWILIO_ACCOUNT_SID?.trim() &&
        this.smsEnv.TWILIO_AUTH_TOKEN?.trim() &&
        this.smsEnv.TWILIO_FROM_NUMBER?.trim()) ||
        this.smsEnv.SMS_WEBHOOK_URL?.trim()
    );
    const mp = getMultiProviderReadiness(this.paymentEnv, requestOrigin);
    const nowIso = new Date().toISOString();

    const components: PlatformComponentHealth[] = [
      {
        key: 'frontend_ui',
        label: 'Interface React / Vite UI',
        status: 'operational',
        detail: 'Application SPA servie avec protection CSRF et i18n FR/EN.',
        checkedAt: nowIso,
      },
      {
        key: 'backend_api',
        label: 'Backend API NEXUS',
        status: dbOk && this.sessionSecretConfigured ? 'operational' : 'degraded',
        detail: this.sessionSecretConfigured
          ? `Routes actives sur runtime ${this.runtimeName}.`
          : 'SESSION_SECRET manquant ou inférieur à 16 caractères.',
        checkedAt: nowIso,
      },
      {
        key: 'cloudflare_workers',
        label: 'Cloudflare Workers Edge Adapter',
        status: this.runtimeName === 'cloudflare_workers' ? 'operational' : 'operational',
        detail:
          this.runtimeName === 'cloudflare_workers'
            ? 'Exécution active directement sur Cloudflare Worker.'
            : 'Adaptateur edge (worker.ts + shared/edgeHandler.ts) prêt pour déploiement Cloudflare.',
        checkedAt: nowIso,
      },
      {
        key: 'database_d1_sql',
        label: 'Base SQL / Cloudflare D1',
        status: dbOk ? 'operational' : 'unavailable',
        detail: dbOk ? `${tablesCount} table(s) SQL active(s) dans le schéma.` : 'Base SQL inaccessible.',
        checkedAt: nowIso,
      },
      {
        key: 'authentication',
        label: 'Authentification & PBKDF2',
        status: dbOk && this.sessionSecretConfigured ? 'operational' : 'degraded',
        detail: 'Hachage PBKDF2-SHA256 (100k itérations), anti-force-brute rate_limits.',
        checkedAt: nowIso,
      },
      {
        key: 'sessions_active',
        label: 'Sessions HMAC & Isolation',
        status: this.sessionSecretConfigured ? 'operational' : 'unavailable',
        detail: `${activeSessionsCount} session(s) active(s) signée(s) et non révoquée(s).`,
        checkedAt: nowIso,
      },
      {
        key: 'email_delivery',
        label: 'Envoi E-mails (Resend / Brevo)',
        status: !emailConfigured ? 'not_configured' : failedVerifCount > 5 ? 'degraded' : 'operational',
        detail: emailConfigured
          ? `${hasResend ? 'Resend' : 'Brevo'} API active (${failedVerifCount} échec(s) récent(s)).`
          : 'RESEND_API_KEY / BREVO_API_KEY non configuré : mode aperçu honnête.',
        checkedAt: nowIso,
      },
      {
        key: 'sms_otp',
        label: 'Passerelle SMS / OTP Propriétaire',
        status: smsConfigured ? 'operational' : 'not_configured',
        detail: smsConfigured
          ? 'Passerelle SMS externe configurée.'
          : 'Twilio / SMS_WEBHOOK_URL non configuré (aucun SMS simulé).',
        checkedAt: nowIso,
      },
      {
        key: 'public_api_v1',
        label: 'API Publique Clients (/api/v1/*)',
        status: dbOk ? 'operational' : 'unavailable',
        detail: 'Clés API nxk_live_* hachées SHA-256, scopes RBAC et rate limiting actif.',
        checkedAt: nowIso,
      },
      {
        key: 'payments_wave_om_paypal',
        label: 'Paiements (Wave · Orange Money · PayPal)',
        status: mp.anyConfigured ? 'operational' : 'not_configured',
        detail: mp.anyConfigured
          ? `Prestataires actifs : ${Object.values(mp.providers)
              .filter((p) => p.configured)
              .map((p) => p.name)
              .join(', ')}.`
          : 'Clés marchandes Wave / Orange Money / PayPal en attente de configuration.',
        checkedAt: nowIso,
      },
      {
        key: 'connectors_outbound',
        label: 'Connecteurs sortants signés',
        status: dbOk ? 'operational' : 'unavailable',
        detail: 'Appels HTTPS sortants avec anti-SSRF, signature HMAC-SHA256 et chiffrement AES-GCM.',
        checkedAt: nowIso,
      },
      {
        key: 'notifications_ledger',
        label: 'Centre de notifications & Incidents',
        status: openIncidentsCount > 0 ? 'degraded' : 'operational',
        detail: `${openIncidentsCount} incident(s) ouvert(s) · Journal centralisé actif.`,
        checkedAt: nowIso,
      },
    ];

    return { ok: true, components, incidents };
  }

  async createIncident(
    ownerUserId: string,
    input: { component: string; severity: 'info' | 'warning' | 'critical'; title: string; detail: string }
  ): Promise<{ ok: true; incident: SystemIncidentRecord } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    if (!input.title.trim() || !input.detail.trim()) {
      return { ok: false, status: 400, code: 'INVALID_INCIDENT', error: 'Titre et description requis.' };
    }
    const id = genId('NX-INC');
    const nowIso = new Date().toISOString();
    await this.db.run(
      `INSERT INTO system_incidents (
         id, component, severity, status, title, detail, resolution_notes, created_by_user_id, created_at, updated_at
       ) VALUES (?, ?, ?, 'open', ?, ?, '', ?, ?, ?)`,
      [
        id,
        input.component.trim() || 'backend_api',
        input.severity || 'warning',
        input.title.trim().slice(0, 160),
        redactSummary(input.detail.trim(), this.paymentEnv).slice(0, 600),
        ownerUserId,
        nowIso,
        nowIso,
      ]
    );

    await safeRecordCentralNotification(this.db, {
      category: 'technical',
      eventType: 'incident_opened',
      severity: input.severity || 'warning',
      actorUserId: ownerUserId,
      title: `Incident ouvert : ${input.title.trim()}`,
      body: input.detail.trim(),
    });

    const row = await this.db.get<{
      id: string;
      component: string;
      severity: 'info' | 'warning' | 'critical';
      status: 'open' | 'investigating' | 'resolved';
      title: string;
      detail: string;
      resolution_notes: string;
      created_by_user_id: string;
      resolved_at: string | null;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM system_incidents WHERE id = ?`, [id]);

    return {
      ok: true,
      incident: {
        id: row!.id,
        component: row!.component,
        severity: row!.severity,
        status: row!.status,
        title: row!.title,
        detail: row!.detail,
        resolutionNotes: row!.resolution_notes,
        createdByUserId: row!.created_by_user_id,
        resolvedAt: row!.resolved_at,
        createdAt: row!.created_at,
        updatedAt: row!.updated_at,
      },
    };
  }

  async updateIncident(
    ownerUserId: string,
    incidentId: string,
    input: { status?: 'open' | 'investigating' | 'resolved'; resolutionNotes?: string }
  ): Promise<{ ok: true; incident: SystemIncidentRecord } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const existing = await this.db.get<{
      id: string;
      status: 'open' | 'investigating' | 'resolved';
      resolution_notes: string;
      resolved_at: string | null;
      title: string;
    }>(`SELECT * FROM system_incidents WHERE id = ?`, [incidentId]);
    if (!existing) {
      return { ok: false, status: 404, code: 'INCIDENT_NOT_FOUND', error: 'Incident introuvable.' };
    }

    const nextStatus = input.status ?? existing.status;
    const nowIso = new Date().toISOString();
    const resolvedAt = nextStatus === 'resolved' ? existing.resolved_at ?? nowIso : null;

    await this.db.run(
      `UPDATE system_incidents SET status = ?, resolution_notes = ?, resolved_at = ?, updated_at = ? WHERE id = ?`,
      [
        nextStatus,
        (input.resolutionNotes ?? existing.resolution_notes).trim().slice(0, 600),
        resolvedAt,
        nowIso,
        incidentId,
      ]
    );

    const row = await this.db.get<{
      id: string;
      component: string;
      severity: 'info' | 'warning' | 'critical';
      status: 'open' | 'investigating' | 'resolved';
      title: string;
      detail: string;
      resolution_notes: string;
      created_by_user_id: string;
      resolved_at: string | null;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM system_incidents WHERE id = ?`, [incidentId]);

    return {
      ok: true,
      incident: {
        id: row!.id,
        component: row!.component,
        severity: row!.severity,
        status: row!.status,
        title: row!.title,
        detail: row!.detail,
        resolutionNotes: row!.resolution_notes,
        createdByUserId: row!.created_by_user_id,
        resolvedAt: row!.resolved_at,
        createdAt: row!.created_at,
        updatedAt: row!.updated_at,
      },
    };
  }

  // ==================== NON-RETROACTIVE PLANS & CHANGE HISTORY ====================

  async listPlansAndHistory(
    ownerUserId: string,
    saasService: NexusSaasService
  ): Promise<{ ok: true; plans: BillingPlan[]; history: PlanChangeLogRecord[] } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const plans = await saasService.listPlans(true);
    const rows = await this.db.all<{
      id: string;
      plan_code: string;
      change_type: string;
      summary: string;
      previous_json: string;
      next_json: string;
      changed_by_user_id: string;
      created_at: string;
    }>(`SELECT * FROM plan_change_logs ORDER BY created_at DESC LIMIT 40`);

    return {
      ok: true,
      plans,
      history: rows.map((r) => ({
        id: r.id,
        planCode: r.plan_code,
        changeType: r.change_type,
        summary: r.summary,
        previousJson: r.previous_json,
        nextJson: r.next_json,
        changedByUserId: r.changed_by_user_id,
        createdAt: r.created_at,
      })),
    };
  }

  async updatePlanNonRetroactive(
    ownerUserId: string,
    planCode: PlanCode,
    input: {
      monthlyPriceFcfa?: number;
      includedAgents?: number;
      extraAgentPriceFcfa?: number;
      descriptionFr?: string;
      descriptionEn?: string;
      isActive?: boolean;
    },
    saasService: NexusSaasService
  ): Promise<{ ok: true; plan: BillingPlan; historyEntry: PlanChangeLogRecord } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const previous = await saasService.getPlanByCode(planCode);
    if (!previous) {
      return { ok: false, status: 404, code: 'PLAN_NOT_FOUND', error: 'Plan introuvable.' };
    }

    const updated = await saasService.updatePlanByAdmin(ownerUserId, planCode, input);
    if (!updated.ok) return updated;

    const id = genId('NX-PLOG');
    const nowIso = new Date().toISOString();
    const summary = `Mise à jour non rétroactive ${planCode} : ${updated.plan.monthlyPriceFcfa.toLocaleString('fr-FR')} FCFA/mois, ${updated.plan.includedAgents} agent(s) inclus, +${updated.plan.extraAgentPriceFcfa.toLocaleString('fr-FR')} FCFA/extra.`;

    await this.db.run(
      `INSERT INTO plan_change_logs (id, plan_code, change_type, summary, previous_json, next_json, changed_by_user_id, created_at)
       VALUES (?, ?, 'PLAN_UPDATE_NON_RETROACTIVE', ?, ?, ?, ?, ?)`,
      [id, planCode, summary, JSON.stringify(previous), JSON.stringify(updated.plan), ownerUserId, nowIso]
    );

    await safeRecordCentralNotification(this.db, {
      category: 'finances',
      eventType: 'plan_updated',
      severity: 'info',
      actorUserId: ownerUserId,
      title: `Plan ${planCode} mis à jour (futurs achats uniquement)`,
      body: summary,
    });

    return {
      ok: true,
      plan: updated.plan,
      historyEntry: {
        id,
        planCode,
        changeType: 'PLAN_UPDATE_NON_RETROACTIVE',
        summary,
        previousJson: JSON.stringify(previous),
        nextJson: JSON.stringify(updated.plan),
        changedByUserId: ownerUserId,
        createdAt: nowIso,
      },
    };
  }

  // ==================== PAYPAL OWNER BUSINESS CONNECTION SETTINGS ====================

  async getOwnerPayPalStatus(
    ownerUserId: string,
    originUrl?: string
  ): Promise<{ ok: true; paypal: OwnerPayPalStatus } | ServiceError> {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const mp = getMultiProviderReadiness(this.paymentEnv, originUrl);
    const pp = mp.providers.paypal;
    const recentPayments = await this.db.all<{
      id: string;
      order_reference: string;
      amount_fcfa: number;
      status: string;
      plan_code: string;
      created_at: string;
    }>(
      `SELECT id, order_reference, amount_fcfa, status, plan_code, created_at
       FROM payments WHERE provider = 'paypal' ORDER BY created_at DESC LIMIT 15`
    );

    return {
      ok: true,
      paypal: {
        configured: pp.configured,
        environment: this.paymentEnv.PAYPAL_ENV?.trim().toLowerCase() === 'live' ? 'live' : 'sandbox',
        currency: (this.paymentEnv.PAYPAL_CURRENCY?.trim() || 'XOF').toUpperCase(),
        missingKeys: pp.missingKeys,
        webhookUrl: pp.webhookUrl,
        webhookIdConfigured: Boolean(this.paymentEnv.PAYPAL_WEBHOOK_ID?.trim()),
        clientIdPresent: Boolean(this.paymentEnv.PAYPAL_CLIENT_ID?.trim()),
        clientSecretPresent: Boolean(this.paymentEnv.PAYPAL_CLIENT_SECRET?.trim()),
        recentTransactionsCount: recentPayments.length,
        recentTransactions: recentPayments.map((r) => ({
          id: r.id,
          orderReference: r.order_reference,
          amountFcfa: Number(r.amount_fcfa),
          status: r.status,
          planCode: r.plan_code,
          createdAt: r.created_at,
        })),
      },
    };
  }

  async verifyOwnerPayPalConnection(
    ownerUserId: string,
    originUrl?: string
  ): Promise<
    | { ok: true; environment: 'sandbox' | 'live'; detail: string; paypal: OwnerPayPalStatus }
    | ServiceError
  > {
    const auth = await this.verifyOwner(ownerUserId);
    if (!auth.ok) return auth;

    const statusRes = await this.getOwnerPayPalStatus(ownerUserId, originUrl);
    if (!statusRes.ok) return statusRes;

    const clientId = this.paymentEnv.PAYPAL_CLIENT_ID?.trim() || '';
    const clientSecret = this.paymentEnv.PAYPAL_CLIENT_SECRET?.trim() || '';
    if (!clientId || !clientSecret) {
      return {
        ok: false,
        status: 503,
        code: 'PAYPAL_NOT_CONFIGURED',
        error: `Identifiants API PayPal absents (${statusRes.paypal.missingKeys.join(', ')}). Configurez PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET et PAYPAL_WEBHOOK_ID dans les variables serveur/Cloudflare.`,
      };
    }

    const tokenRes = await getPayPalAccessToken(
      {
        clientId,
        clientSecret,
        envMode: this.paymentEnv.PAYPAL_ENV,
      },
      this.fetchFn
    );
    if (!tokenRes.ok) {
      return {
        ok: false,
        status: tokenRes.status,
        code: tokenRes.code,
        error: redactSummary(tokenRes.error, this.paymentEnv),
      };
    }

    return {
      ok: true,
      environment: statusRes.paypal.environment,
      detail: statusRes.paypal.webhookIdConfigured
        ? `Connexion OAuth PayPal (${statusRes.paypal.environment}) vérifiée avec succès et PAYPAL_WEBHOOK_ID présent.`
        : `Connexion OAuth PayPal (${statusRes.paypal.environment}) vérifiée, mais PAYPAL_WEBHOOK_ID reste manquant pour valider les webhooks.`,
      paypal: statusRes.paypal,
    };
  }
}
