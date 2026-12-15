import type {
  ClientDataExportBundle,
  ClientProfile,
  CurrencyCode,
  DateFormatCode,
  Language,
  LoginHistoryEntry,
  UserRole,
  UserStatus,
} from '../src/types/nexus';
import {
  normalizeCurrency,
  normalizeDateFormat,
  normalizeLanguage,
  normalizeTimezone,
} from './i18n';
import {
  generateVerificationCode,
  hashPassword,
  isValidEmail,
  normalizeDeviceLabel,
  sha256Hex,
  timingSafeEqualStrings,
  validatePasswordStrength,
  verifyPassword,
  type AuthEmailHooks,
  type ServiceError,
  type SqlDatabase,
} from './authCore';
import { safeLogVerificationDelivery, safeRecordCentralNotification } from './controlCenterService';
import { genId } from './cryptoHelpers';

interface UserAccountRow {
  id: string;
  full_name: string;
  email: string;
  organization: string;
  password_hash: string;
  role: UserRole;
  status: UserStatus;
  email_verified: number;
  created_at: string;
  last_login_at: string | null;
}

interface UserProfileRow {
  user_id: string;
  country: string;
  sector: string;
  phone: string;
  avatar_data: string;
  terms_accepted: number;
  terms_accepted_at: string | null;
  security_notifications_enabled: number;
  preferred_language?: string;
  timezone?: string;
  date_format?: string;
  preferred_currency?: string;
  pending_email: string | null;
  pending_email_code_hash: string | null;
  pending_email_expires_at: string | null;
  deletion_requested_at: string | null;
  deletion_reason: string;
  created_at: string;
  updated_at: string;
}

interface LoginHistoryRow {
  id: string;
  user_id: string;
  email: string;
  ip_masked: string;
  device_label: string;
  success: number;
  failure_reason: string;
  created_at: string;
}

export interface ClientAccountOptions {
  allowPreviewCodes?: boolean;
  emailHooks?: AuthEmailHooks;
}

const EMAIL_CHANGE_TTL_MINUTES = 20;

export function maskIpAddress(ipRaw?: string): string {
  const ip = (ipRaw ?? '').trim();
  if (!ip || ip === 'unknown') return 'unknown';
  if (ip.includes('.')) {
    const parts = ip.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.x.x`;
    }
  }
  if (ip.includes(':')) {
    const segs = ip.split(':').filter(Boolean);
    return `${segs.slice(0, 2).join(':') || '::'}::x`;
  }
  return 'masked';
}

export function validateAvatarInput(avatarRaw: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = avatarRaw.trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.length > 260_000) {
    return { ok: false, error: 'Image de profil trop volumineuse (max ~190 Ko).' };
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return { ok: true, value: trimmed };
  }
  if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed) && trimmed.length <= 500) {
    return { ok: true, value: trimmed };
  }
  return {
    ok: false,
    error: 'Format d’avatar invalide (PNG, JPEG, WEBP base64 ou URL HTTPS uniquement).',
  };
}

function isMissingSchemaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /no such table|no such column|has no column named/i.test(msg);
}

export class NexusClientAccountService {
  private readonly db: SqlDatabase;
  private readonly options: ClientAccountOptions;

  constructor(db: SqlDatabase, options: ClientAccountOptions = {}) {
    this.db = db;
    this.options = options;
  }

  private async ensureProfileRowExists(
    userId: string,
    defaults: { country?: string; sector?: string; termsAccepted?: boolean } = {}
  ): Promise<UserProfileRow | null> {
    const existing = await this.db.get<UserProfileRow>(
      'SELECT * FROM user_profiles WHERE user_id = ?',
      [userId]
    );
    if (existing) return existing;

    const now = new Date().toISOString();
    const country = (defaults.country ?? '').trim().slice(0, 80);
    const sector = (defaults.sector ?? '').trim().slice(0, 80);
    const terms = defaults.termsAccepted ? 1 : 0;
    await this.db.run(
      `INSERT OR IGNORE INTO user_profiles (
        user_id, country, sector, phone, avatar_data, terms_accepted, terms_accepted_at,
        security_notifications_enabled, deletion_reason, created_at, updated_at
      ) VALUES (?, ?, ?, '', '', ?, ?, 1, '', ?, ?)`,
      [userId, country, sector, terms, terms ? now : null, now, now]
    );
    return await this.db.get<UserProfileRow>('SELECT * FROM user_profiles WHERE user_id = ?', [
      userId,
    ]);
  }

  async safeUpsertRegistrationProfile(
    userId: string,
    input: { country?: string; sector?: string; phone?: string; termsAccepted?: boolean }
  ): Promise<void> {
    try {
      const now = new Date().toISOString();
      const country = (input.country ?? '').trim().slice(0, 80);
      const sector = (input.sector ?? '').trim().slice(0, 80);
      const phone = (input.phone ?? '').trim().slice(0, 32);
      const terms = input.termsAccepted ? 1 : 0;
      await this.db.run(
        `INSERT INTO user_profiles (
          user_id, country, sector, phone, avatar_data, terms_accepted, terms_accepted_at,
          security_notifications_enabled, deletion_reason, created_at, updated_at
        ) VALUES (?, ?, ?, ?, '', ?, ?, 1, '', ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          country = CASE WHEN excluded.country <> '' THEN excluded.country ELSE user_profiles.country END,
          sector = CASE WHEN excluded.sector <> '' THEN excluded.sector ELSE user_profiles.sector END,
          phone = CASE WHEN excluded.phone <> '' THEN excluded.phone ELSE user_profiles.phone END,
          terms_accepted = CASE WHEN excluded.terms_accepted = 1 THEN 1 ELSE user_profiles.terms_accepted END,
          terms_accepted_at = COALESCE(user_profiles.terms_accepted_at, excluded.terms_accepted_at),
          updated_at = excluded.updated_at`,
        [userId, country, sector, phone, terms, terms ? now : null, now, now]
      );
    } catch (err) {
      if (!isMissingSchemaError(err)) {
        console.error('NEXUS safeUpsertRegistrationProfile error:', err);
      }
    }
  }

  async safeRecordLoginAttempt(input: {
    email: string;
    userId?: string;
    ipHint?: string;
    userAgent?: string;
    success: boolean;
    failureReason?: string;
  }): Promise<void> {
    try {
      const email = input.email.trim().toLowerCase();
      let resolvedUserId = input.userId;
      if (!resolvedUserId && email) {
        const user = await this.db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [
          email,
        ]);
        resolvedUserId = user?.id;
      }
      if (!resolvedUserId) return;

      await this.db.run(
        `INSERT INTO login_history (
          id, user_id, email, ip_masked, device_label, success, failure_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          genId('NX-LOG'),
          resolvedUserId,
          email,
          maskIpAddress(input.ipHint),
          normalizeDeviceLabel(input.userAgent),
          input.success ? 1 : 0,
          (input.failureReason ?? '').slice(0, 120),
          new Date().toISOString(),
        ]
      );
    } catch (err) {
      if (!isMissingSchemaError(err)) {
        console.error('NEXUS safeRecordLoginAttempt error:', err);
      }
    }
  }

  private mapProfile(user: UserAccountRow, profile: UserProfileRow | null): ClientProfile {
    return {
      userId: user.id,
      fullName: user.full_name,
      email: user.email,
      organization: user.organization,
      role: user.role,
      status: user.status,
      emailVerified: Boolean(user.email_verified),
      country: profile?.country ?? '',
      sector: profile?.sector ?? '',
      phone: profile?.phone ?? '',
      avatarData: profile?.avatar_data ?? '',
      termsAccepted: Boolean(profile?.terms_accepted),
      termsAcceptedAt: profile?.terms_accepted_at ?? null,
      securityNotificationsEnabled:
        profile ? Boolean(profile.security_notifications_enabled) : true,
      preferredLanguage: normalizeLanguage(profile?.preferred_language, 'fr'),
      timezone: normalizeTimezone(profile?.timezone, 'Africa/Dakar'),
      dateFormat: normalizeDateFormat(profile?.date_format, 'DD/MM/YYYY'),
      preferredCurrency: normalizeCurrency(profile?.preferred_currency, 'XOF'),
      pendingEmail: profile?.pending_email ?? null,
      deletionRequestedAt: profile?.deletion_requested_at ?? null,
      createdAt: user.created_at,
      lastLoginAt: user.last_login_at ?? undefined,
    };
  }

  async getFullProfile(userId: string): Promise<{ ok: true; profile: ClientProfile } | ServiceError> {
    const user = await this.db.get<UserAccountRow>(
      'SELECT id, full_name, email, organization, password_hash, role, status, email_verified, created_at, last_login_at FROM users WHERE id = ?',
      [userId]
    );
    if (!user) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte introuvable.' };
    }

    let profile: UserProfileRow | null = null;
    try {
      profile = await this.ensureProfileRowExists(userId);
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    return { ok: true, profile: this.mapProfile(user, profile) };
  }

  async updateProfile(
    userId: string,
    input: {
      fullName?: string;
      organization?: string;
      country?: string;
      sector?: string;
      phone?: string;
      avatarData?: string;
      securityNotificationsEnabled?: boolean;
      preferredLanguage?: Language;
      timezone?: string;
      dateFormat?: DateFormatCode;
      preferredCurrency?: CurrencyCode;
    }
  ): Promise<{ ok: true; profile: ClientProfile } | ServiceError> {
    const user = await this.db.get<UserAccountRow>(
      'SELECT id, full_name, email, organization, password_hash, role, status, email_verified, created_at, last_login_at FROM users WHERE id = ?',
      [userId]
    );
    if (!user) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte introuvable.' };
    }

    const nextName =
      input.fullName !== undefined ? input.fullName.trim() : user.full_name;
    if (nextName.length < 2 || nextName.length > 120) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_NAME',
        error: 'Le nom complet doit contenir entre 2 et 120 caractères.',
      };
    }

    const nextOrg =
      input.organization !== undefined ? input.organization.trim().slice(0, 120) : user.organization;

    if (input.avatarData !== undefined) {
      const checkAvatar = validateAvatarInput(input.avatarData);
      if (!checkAvatar.ok) {
        return { ok: false, status: 400, code: 'INVALID_AVATAR', error: checkAvatar.error };
      }
    }

    const now = new Date().toISOString();
    await this.db.run(
      'UPDATE users SET full_name = ?, organization = ?, updated_at = ? WHERE id = ?',
      [nextName, nextOrg, now, userId]
    );

    const existing = await this.ensureProfileRowExists(userId);
    const nextCountry =
      input.country !== undefined ? input.country.trim().slice(0, 80) : (existing?.country ?? '');
    const nextSector =
      input.sector !== undefined ? input.sector.trim().slice(0, 80) : (existing?.sector ?? '');
    const nextPhone =
      input.phone !== undefined ? input.phone.trim().slice(0, 32) : (existing?.phone ?? '');
    const nextAvatar =
      input.avatarData !== undefined
        ? validateAvatarInput(input.avatarData).ok
          ? input.avatarData.trim()
          : (existing?.avatar_data ?? '')
        : (existing?.avatar_data ?? '');
    const nextSecAlerts =
      input.securityNotificationsEnabled !== undefined
        ? input.securityNotificationsEnabled
          ? 1
          : 0
        : (existing?.security_notifications_enabled ?? 1);

    await this.db.run(
      `UPDATE user_profiles
       SET country = ?, sector = ?, phone = ?, avatar_data = ?,
           security_notifications_enabled = ?, updated_at = ?
       WHERE user_id = ?`,
      [nextCountry, nextSector, nextPhone, nextAvatar, nextSecAlerts, now, userId]
    );

    if (
      input.preferredLanguage !== undefined ||
      input.timezone !== undefined ||
      input.dateFormat !== undefined ||
      input.preferredCurrency !== undefined
    ) {
      await this.updateLocalePreferences(userId, {
        preferredLanguage: input.preferredLanguage,
        timezone: input.timezone,
        dateFormat: input.dateFormat,
        preferredCurrency: input.preferredCurrency,
      });
    }

    return this.getFullProfile(userId);
  }

  async updateLocalePreferences(
    userId: string,
    input: {
      preferredLanguage?: string;
      timezone?: string;
      dateFormat?: string;
      preferredCurrency?: string;
    }
  ): Promise<{ ok: true; profile: ClientProfile } | ServiceError> {
    const existing = await this.ensureProfileRowExists(userId);
    const nextLanguage = normalizeLanguage(
      input.preferredLanguage,
      normalizeLanguage(existing?.preferred_language, 'fr')
    );
    const nextTimezone = normalizeTimezone(
      input.timezone,
      normalizeTimezone(existing?.timezone, 'Africa/Dakar')
    );
    const nextDateFormat = normalizeDateFormat(
      input.dateFormat,
      normalizeDateFormat(existing?.date_format, 'DD/MM/YYYY')
    );
    const nextCurrency = normalizeCurrency(
      input.preferredCurrency,
      normalizeCurrency(existing?.preferred_currency, 'XOF')
    );
    const now = new Date().toISOString();

    try {
      await this.db.run(
        `UPDATE user_profiles
         SET preferred_language = ?, timezone = ?, date_format = ?, preferred_currency = ?, updated_at = ?
         WHERE user_id = ?`,
        [nextLanguage, nextTimezone, nextDateFormat, nextCurrency, now, userId]
      );
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    // Sync workspace settings_json so authenticated reloads match immediately
    try {
      const ws = await this.db.get<{ settings_json: string }>(
        'SELECT settings_json FROM workspaces WHERE user_id = ?',
        [userId]
      );
      if (ws) {
        const parsed = JSON.parse(ws.settings_json || '{}') as Record<string, unknown>;
        parsed.language = nextLanguage;
        parsed.timezone = nextTimezone;
        parsed.dateFormat = nextDateFormat;
        parsed.currency = nextCurrency;
        await this.db.run(
          'UPDATE workspaces SET settings_json = ?, updated_at = ? WHERE user_id = ?',
          [JSON.stringify(parsed), now, userId]
        );
      }
    } catch {
      // Ignore workspace sync issues if workspace row does not exist yet
    }

    return this.getFullProfile(userId);
  }

  async requestEmailChange(
    userId: string,
    input: { newEmail: string; currentPassword: string }
  ): Promise<
    | {
        ok: true;
        pendingEmail: string;
        emailDelivery: 'resend' | 'brevo' | 'preview';
        verificationPreviewCode?: string;
      }
    | ServiceError
  > {
    const newEmail = input.newEmail.trim().toLowerCase();
    if (!isValidEmail(newEmail)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_EMAIL',
        error: 'Veuillez saisir une nouvelle adresse e-mail valide.',
      };
    }

    const user = await this.db.get<UserAccountRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte introuvable.' };
    }

    if (newEmail === user.email.toLowerCase()) {
      return {
        ok: false,
        status: 400,
        code: 'SAME_EMAIL',
        error: 'Cette adresse e-mail est déjà associée à votre compte.',
      };
    }

    const validPassword = await verifyPassword(input.currentPassword, user.password_hash);
    if (!validPassword) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_PASSWORD',
        error: 'Mot de passe actuel incorrect.',
      };
    }

    const conflict = await this.db.get<{ id: string }>(
      'SELECT id FROM users WHERE email = ? AND id <> ?',
      [newEmail, userId]
    );
    if (conflict) {
      return {
        ok: false,
        status: 409,
        code: 'EMAIL_EXISTS',
        error: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
      };
    }

    await this.ensureProfileRowExists(userId);
    const code = generateVerificationCode();
    const codeHash = await sha256Hex(`email_change:${userId}:${newEmail}:${code}`);
    const expiresAt = new Date(Date.now() + EMAIL_CHANGE_TTL_MINUTES * 60_000).toISOString();
    const now = new Date().toISOString();

    await this.db.run(
      `UPDATE user_profiles
       SET pending_email = ?, pending_email_code_hash = ?, pending_email_expires_at = ?, updated_at = ?
       WHERE user_id = ?`,
      [newEmail, codeHash, expiresAt, now, userId]
    );

    let delivery: { delivered: boolean; channel: 'resend' | 'brevo' | 'preview'; detail?: string } = {
      delivered: false,
      channel: 'preview',
    };
    if (this.options.emailHooks?.sendVerificationEmail) {
      delivery = await this.options.emailHooks.sendVerificationEmail({
        to: newEmail,
        fullName: user.full_name,
        code,
        expiresMinutes: EMAIL_CHANGE_TTL_MINUTES,
      });
    }

    await safeLogVerificationDelivery(this.db, {
      userId,
      codeType: 'resend_email',
      channel: delivery.delivered ? 'email' : delivery.channel === 'preview' ? 'preview' : 'email',
      recipient: newEmail,
      recipientKind: 'email',
      provider: delivery.channel === 'resend' || delivery.channel === 'brevo' ? delivery.channel : 'none',
      status: delivery.delivered
        ? 'sent'
        : delivery.channel === 'preview'
          ? 'provider_not_configured'
          : 'failed',
      errorDetail: delivery.detail || 'Demande de changement adresse e-mail client',
    });

    await safeRecordCentralNotification(this.db, {
      category: 'security',
      eventType: 'email_change_requested',
      severity: 'info',
      actorUserId: userId,
      title: 'Demande de modification d’adresse e-mail',
      body: `Un code de confirmation a été généré pour le changement d’e-mail du compte ${user.full_name}.`,
    });

    return {
      ok: true,
      pendingEmail: newEmail,
      emailDelivery: delivery.channel,
      ...(delivery.channel === 'preview' && this.options.allowPreviewCodes
        ? { verificationPreviewCode: code }
        : {}),
    };
  }

  async confirmEmailChange(
    userId: string,
    codeInput: string
  ): Promise<{ ok: true; profile: ClientProfile } | ServiceError> {
    const code = codeInput.trim();
    if (!/^\d{6}$/.test(code)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_CODE',
        error: 'Veuillez saisir le code à 6 chiffres envoyé à votre nouvelle adresse.',
      };
    }

    const profile = await this.ensureProfileRowExists(userId);
    if (
      !profile?.pending_email ||
      !profile.pending_email_code_hash ||
      !profile.pending_email_expires_at
    ) {
      return {
        ok: false,
        status: 400,
        code: 'NO_PENDING_EMAIL',
        error: 'Aucune demande de changement d’adresse e-mail en attente.',
      };
    }

    if (Date.parse(profile.pending_email_expires_at) < Date.now()) {
      return {
        ok: false,
        status: 400,
        code: 'EMAIL_CHANGE_EXPIRED',
        error: 'Le code de changement d’e-mail a expiré. Veuillez recommencer.',
      };
    }

    const candidateHash = await sha256Hex(
      `email_change:${userId}:${profile.pending_email}:${code}`
    );
    if (!timingSafeEqualStrings(candidateHash, profile.pending_email_code_hash)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_CODE',
        error: 'Code de confirmation incorrect.',
      };
    }

    const conflict = await this.db.get<{ id: string }>(
      'SELECT id FROM users WHERE email = ? AND id <> ?',
      [profile.pending_email, userId]
    );
    if (conflict) {
      return {
        ok: false,
        status: 409,
        code: 'EMAIL_EXISTS',
        error: 'Cette adresse e-mail vient d’être enregistrée sur un autre compte.',
      };
    }

    const now = new Date().toISOString();
    await this.db.run(
      'UPDATE users SET email = ?, email_verified = 1, updated_at = ? WHERE id = ?',
      [profile.pending_email, now, userId]
    );
    await this.db.run(
      `UPDATE user_profiles
       SET pending_email = NULL, pending_email_code_hash = NULL, pending_email_expires_at = NULL, updated_at = ?
       WHERE user_id = ?`,
      [now, userId]
    );

    await safeRecordCentralNotification(this.db, {
      category: 'security',
      eventType: 'email_changed',
      severity: 'warning',
      actorUserId: userId,
      title: 'Adresse e-mail client modifiée',
      body: `L’adresse e-mail du compte ${userId} a été mise à jour et vérifiée.`,
    });

    return this.getFullProfile(userId);
  }

  async changePasswordAuthenticated(
    userId: string,
    currentSessionId: string,
    input: { currentPassword: string; newPassword: string; confirmPassword?: string; revokeOthers?: boolean }
  ): Promise<{ ok: true; revokedOtherSessions: number } | ServiceError> {
    const user = await this.db.get<UserAccountRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte introuvable.' };
    }

    const validCurrent = await verifyPassword(input.currentPassword, user.password_hash);
    if (!validCurrent) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_PASSWORD',
        error: 'Mot de passe actuel incorrect.',
      };
    }

    if (input.confirmPassword !== undefined && input.confirmPassword !== input.newPassword) {
      return {
        ok: false,
        status: 400,
        code: 'PASSWORD_MISMATCH',
        error: 'La confirmation du nouveau mot de passe ne correspond pas.',
      };
    }

    const pwError = validatePasswordStrength(input.newPassword);
    if (pwError) {
      return { ok: false, status: 400, code: 'WEAK_PASSWORD', error: pwError };
    }

    const newHash = await hashPassword(input.newPassword);
    const now = new Date().toISOString();
    await this.db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
      newHash,
      now,
      userId,
    ]);

    let revokedOtherSessions = 0;
    if (input.revokeOthers !== false) {
      const res = await this.db.run(
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL',
        [now, userId, currentSessionId]
      );
      revokedOtherSessions = res.changes;
    }

    await safeRecordCentralNotification(this.db, {
      category: 'security',
      eventType: 'password_changed',
      severity: 'warning',
      actorUserId: userId,
      title: 'Mot de passe modifié',
      body: `Le compte ${user.full_name} a mis à jour son mot de passe (${revokedOtherSessions} autre(s) session(s) révoquée(s)).`,
    });

    return { ok: true, revokedOtherSessions };
  }

  async revokeOtherSessions(
    userId: string,
    currentSessionId: string
  ): Promise<{ ok: true; revokedCount: number }> {
    const now = new Date().toISOString();
    const res = await this.db.run(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id <> ? AND revoked_at IS NULL',
      [now, userId, currentSessionId]
    );
    return { ok: true, revokedCount: res.changes };
  }

  async listLoginHistory(userId: string, limit = 30): Promise<LoginHistoryEntry[]> {
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    try {
      const rows = await this.db.all<LoginHistoryRow>(
        `SELECT id, user_id, email, ip_masked, device_label, success, failure_reason, created_at
         FROM login_history
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT ?`,
        [userId, safeLimit]
      );
      return rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        ipMasked: row.ip_masked,
        deviceLabel: row.device_label,
        success: Boolean(row.success),
        failureReason: row.failure_reason,
        createdAt: row.created_at,
      }));
    } catch (err) {
      if (isMissingSchemaError(err)) return [];
      throw err;
    }
  }

  async exportClientData(
    userId: string
  ): Promise<{ ok: true; bundle: ClientDataExportBundle } | ServiceError> {
    const profileRes = await this.getFullProfile(userId);
    if (!profileRes.ok) return profileRes;

    const orgRows = await this.db
      .all<{ id: string; name: string; sector: string; country: string; role: string }>(
        `SELECT o.id, o.name, o.sector, o.country, m.role
         FROM organizations o
         INNER JOIN organization_members m ON m.organization_id = o.id
         WHERE m.user_id = ? AND m.status = 'active'
         ORDER BY o.created_at DESC`,
        [userId]
      )
      .catch(() => []);

    const subRows = await this.db
      .all<Record<string, unknown>>(
        `SELECT id, plan_code, status, included_agents_quota, extra_agents_quota,
                monthly_price_fcfa, current_period_start, current_period_end, created_at
         FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC`,
        [userId]
      )
      .catch(() => []);

    const paymentRows = await this.db
      .all<Record<string, unknown>>(
        `SELECT id, order_reference, provider, payment_method, plan_code, payment_kind,
                amount_fcfa, currency, status, created_at, paid_at
         FROM payments WHERE user_id = ? ORDER BY created_at DESC`,
        [userId]
      )
      .catch(() => []);

    const invoiceRows = await this.db
      .all<Record<string, unknown>>(
        `SELECT id, invoice_number, plan_code, total_fcfa, currency, status, issued_at, paid_at
         FROM invoices WHERE user_id = ? ORDER BY issued_at DESC`,
        [userId]
      )
      .catch(() => []);

    const wsRow = await this.db
      .get<{ agents_json: string; audit_logs_json: string }>(
        'SELECT agents_json, audit_logs_json FROM workspaces WHERE user_id = ?',
        [userId]
      )
      .catch(() => null);

    let agentsCount = 0;
    let auditLogsCount = 0;
    try {
      agentsCount = wsRow?.agents_json ? (JSON.parse(wsRow.agents_json) as unknown[]).length : 0;
    } catch {
      agentsCount = 0;
    }
    try {
      auditLogsCount = wsRow?.audit_logs_json
        ? (JSON.parse(wsRow.audit_logs_json) as unknown[]).length
        : 0;
    } catch {
      auditLogsCount = 0;
    }

    const loginHistory = await this.listLoginHistory(userId, 50);

    return {
      ok: true,
      bundle: {
        exportedAt: new Date().toISOString(),
        profile: profileRes.profile,
        organizations: orgRows,
        subscriptions: subRows,
        payments: paymentRows,
        invoices: invoiceRows,
        agentsCount,
        auditLogsCount,
        loginHistory,
      },
    };
  }

  async requestAccountDeletion(
    userId: string,
    input: { currentPassword: string; reason?: string }
  ): Promise<{ ok: true; requestedAt: string } | ServiceError> {
    const user = await this.db.get<UserAccountRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte introuvable.' };
    }

    const validPassword = await verifyPassword(input.currentPassword, user.password_hash);
    if (!validPassword) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_PASSWORD',
        error: 'Mot de passe incorrect pour confirmer la demande de suppression.',
      };
    }

    await this.ensureProfileRowExists(userId);
    const now = new Date().toISOString();
    const reason = (input.reason ?? '').trim().slice(0, 500);
    await this.db.run(
      'UPDATE user_profiles SET deletion_requested_at = ?, deletion_reason = ?, updated_at = ? WHERE user_id = ?',
      [now, reason, now, userId]
    );

    await safeRecordCentralNotification(this.db, {
      category: 'clients',
      eventType: 'account_deletion_requested',
      severity: 'warning',
      actorUserId: userId,
      title: `Demande de suppression de compte — ${user.full_name}`,
      body: `E-mail : ${user.email} · Motif : ${reason || 'Non précisé'}. Aucun enregistrement n’a été détruit automatiquement.`,
    });

    return { ok: true, requestedAt: now };
  }
}
