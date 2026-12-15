import type {
  ActionCategory,
  ActiveSessionInfo,
  AdminAuditEntry,
  AdminStatusInfo,
  AdminUserSummary,
  AppSettings,
  AuditLogEntry,
  AuthUser,
  DemoAgent,
  HumanApprovalRequest,
  PolicyConfig,
  UserPermissions,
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
  isValidRbacProfile,
  resolveRbacAccessPatch,
  type RbacProfileKey,
} from './rbac';
import { isValidPhoneNumber, normalizePhoneNumber, type ClientSmsHooks } from './smsService';

export interface SqlDatabase {
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
}

export interface UserWorkspaceData {
  agents: DemoAgent[];
  policy: PolicyConfig;
  approvals: HumanApprovalRequest[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
  updatedAt: string;
}

export interface MailDeliveryResult {
  delivered: boolean;
  channel: 'resend' | 'brevo' | 'preview';
  detail?: string;
}

export interface AuthEmailHooks {
  sendVerificationEmail?: (params: {
    to: string;
    fullName: string;
    code: string;
    expiresMinutes: number;
  }) => Promise<MailDeliveryResult>;
  sendPasswordResetEmail?: (params: {
    to: string;
    fullName: string;
    code: string;
    expiresMinutes: number;
  }) => Promise<MailDeliveryResult>;
}

export interface CodeDeliveryEvent {
  userId?: string;
  codeType:
    | 'registration_email'
    | 'registration_sms'
    | 'resend_email'
    | 'resend_sms'
    | 'password_reset_email';
  recipientEmail: string;
  recipientPhone?: string;
  delivered: boolean;
  channel: 'resend' | 'brevo' | 'twilio' | 'webhook' | 'preview';
  detail?: string;
}

export interface AuthServiceOptions {
  sessionSecret: string;
  adminBootstrapSecret?: string;
  allowPreviewCodes?: boolean;
  emailHooks?: AuthEmailHooks;
  smsHooks?: ClientSmsHooks;
  onCodeDelivery?: (event: CodeDeliveryEvent) => Promise<void>;
}

interface UserRow {
  id: string;
  full_name: string;
  email: string;
  organization: string;
  password_hash: string;
  role: UserRole;
  permissions_json?: string;
  status: UserStatus;
  email_verified: number;
  email_verification_hash: string | null;
  email_verification_expires_at: string | null;
  phone?: string;
  verification_channel?: 'email' | 'sms';
  phone_verified?: number;
  password_reset_hash: string | null;
  password_reset_expires_at: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

interface SessionJoinRow {
  session_id: string;
  user_id: string;
  token_hash: string;
  device_label: string;
  ip_hint: string;
  session_created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
  u_id: string;
  full_name: string;
  email: string;
  organization: string;
  role: UserRole;
  permissions_json?: string;
  status: UserStatus;
  email_verified: number;
  phone?: string;
  verification_channel?: 'email' | 'sms';
  phone_verified?: number;
  u_created_at: string;
  last_login_at: string | null;
}

interface WorkspaceRow {
  user_id: string;
  agents_json: string;
  policy_json: string;
  approvals_json: string;
  audit_logs_json: string;
  settings_json: string;
  updated_at: string;
}

interface RateLimitRow {
  bucket_key: string;
  attempts: number;
  window_start_ms: number;
  blocked_until_ms: number;
}

const encoder = new TextEncoder();

const DEFAULT_PERSONAL_POLICY: PolicyConfig = {
  maxTransactionAmount: 5000,
  prohibitedCategories: ['data_deletion', 'confidential_access'] as ActionCategory[],
  approvalRequiredCategories: ['external_communication', 'financial_transaction'] as ActionCategory[],
  allowedCategories: ['read_reporting', 'system_monitoring'] as ActionCategory[],
  agentPermissions: {},
};

const DEFAULT_PERSONAL_SETTINGS: AppSettings = {
  appName: 'NEXUS AI GATEWAY',
  language: 'fr',
  theme: 'dark',
  timezone: 'Africa/Dakar',
  dateFormat: 'DD/MM/YYYY',
  currency: 'XOF',
};

const PBKDF2_ITERATIONS = 100_000;
const SESSION_TTL_STANDARD_SECONDS = 60 * 60 * 12; // 12 hours when Remember Me is off
const SESSION_TTL_REMEMBER_SECONDS = 60 * 60 * 24 * 30; // 30 days when Remember Me is on
const VERIFY_CODE_TTL_MINUTES = 30;
const RESET_CODE_TTL_MINUTES = 20;

export const DEFAULT_CLIENT_PERMISSIONS: UserPermissions = {
  canManageAgents: true,
  canEditPolicies: true,
  canSimulate: true,
  canReviewApprovals: true,
};

export function parsePermissions(raw?: string | null): UserPermissions {
  if (!raw) return { ...DEFAULT_CLIENT_PERMISSIONS };
  try {
    const parsed = JSON.parse(raw) as Partial<UserPermissions>;
    return {
      canManageAgents: parsed.canManageAgents !== false,
      canEditPolicies: parsed.canEditPolicies !== false,
      canSimulate: parsed.canSimulate !== false,
      canReviewApprovals: parsed.canReviewApprovals !== false,
    };
  } catch {
    return { ...DEFAULT_CLIENT_PERMISSIONS };
  }
}

export function createEmptyPersonalWorkspace(): UserWorkspaceData {
  return {
    agents: [],
    policy: {
      ...DEFAULT_PERSONAL_POLICY,
      prohibitedCategories: [...DEFAULT_PERSONAL_POLICY.prohibitedCategories],
      approvalRequiredCategories: [...DEFAULT_PERSONAL_POLICY.approvalRequiredCategories],
      allowedCategories: [...DEFAULT_PERSONAL_POLICY.allowedCategories],
      agentPermissions: {},
    },
    approvals: [],
    auditLogs: [],
    settings: { ...DEFAULT_PERSONAL_SETTINGS },
    updatedAt: new Date().toISOString(),
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateVerificationCode(): string {
  const arr = new Uint32Array(1);
  globalThis.crypto.getRandomValues(arr);
  const num = 100000 + (arr[0] % 900000);
  return String(num);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function hmacSha256Hex(payload: string, secret: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return bytesToHex(new Uint8Array(sig));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(
    new Uint8Array(derivedBits)
  )}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
    return false;
  }
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10_000 || !salt || !expectedHex) {
    return false;
  }

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as Uint8Array<ArrayBuffer>,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const derivedHex = bytesToHex(new Uint8Array(derivedBits));
  return timingSafeEqualStrings(derivedHex, expectedHex);
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Le mot de passe doit contenir au moins 8 caractères.';
  }
  if (password.length > 128) {
    return 'Le mot de passe ne doit pas dépasser 128 caractères.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  }
  return null;
}

export function normalizeDeviceLabel(userAgent?: string): string {
  if (!userAgent) return 'Appareil inconnu';
  const ua = userAgent.toLowerCase();
  const browser = ua.includes('edg/')
    ? 'Edge'
    : ua.includes('firefox/')
      ? 'Firefox'
      : ua.includes('chrome/')
        ? 'Chrome'
        : ua.includes('safari/')
          ? 'Safari'
          : 'Client HTTP';
  const os = ua.includes('iphone') || ua.includes('ipad')
    ? 'iOS'
    : ua.includes('android')
      ? 'Android'
      : ua.includes('windows')
        ? 'Windows'
        : ua.includes('mac os')
          ? 'macOS'
          : ua.includes('linux')
            ? 'Linux'
            : 'Appareil';
  return `${browser} · ${os}`;
}

export function parseCookies(cookieHeader: string | null | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function toPublicUser(row: {
  id?: string;
  u_id?: string;
  full_name: string;
  email: string;
  organization: string;
  role: UserRole;
  permissions_json?: string;
  status: UserStatus;
  email_verified: number;
  phone?: string;
  verification_channel?: 'email' | 'sms';
  phone_verified?: number;
  created_at?: string;
  u_created_at?: string;
  last_login_at?: string | null;
}): AuthUser {
  return {
    id: row.id ?? row.u_id ?? '',
    fullName: row.full_name,
    email: row.email,
    organization: row.organization,
    phone: row.phone || undefined,
    phoneVerified: row.phone_verified !== undefined ? Boolean(row.phone_verified) : undefined,
    verificationChannel:
      row.verification_channel === 'sms' || row.verification_channel === 'email'
        ? row.verification_channel
        : undefined,
    role: row.role,
    permissions:
      row.role === 'admin'
        ? {
            canManageAgents: true,
            canEditPolicies: true,
            canSimulate: true,
            canReviewApprovals: true,
          }
        : parsePermissions(row.permissions_json),
    status: row.status,
    emailVerified: Boolean(row.email_verified),
    createdAt: row.created_at ?? row.u_created_at ?? '',
    lastLoginAt: row.last_login_at ?? undefined,
  };
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export type ServiceError = {
  ok: false;
  status: number;
  error: string;
  code?: string;
};

export class NexusAuthService {
  private readonly db: SqlDatabase;
  private readonly options: AuthServiceOptions;

  constructor(db: SqlDatabase, options: AuthServiceOptions) {
    this.db = db;
    this.options = options;
  }

  private async getUserExtendedColumnSupport(): Promise<{
    hasPhone: boolean;
    hasVerificationChannel: boolean;
    hasPhoneVerified: boolean;
  }> {
    try {
      const rows = await this.db.all<{ name?: string }>('PRAGMA table_info(users)');
      const cols = new Set(rows.map((r) => r.name).filter((n): n is string => Boolean(n)));
      return {
        hasPhone: cols.has('phone'),
        hasVerificationChannel: cols.has('verification_channel'),
        hasPhoneVerified: cols.has('phone_verified'),
      };
    } catch {
      return { hasPhone: false, hasVerificationChannel: false, hasPhoneVerified: false };
    }
  }

  private async checkRateLimit(
    bucketKey: string,
    maxAttempts: number,
    windowMs: number,
    blockMs: number
  ): Promise<ServiceError | null> {
    const now = Date.now();
    const row = await this.db.get<RateLimitRow>(
      'SELECT bucket_key, attempts, window_start_ms, blocked_until_ms FROM rate_limits WHERE bucket_key = ?',
      [bucketKey]
    );

    if (row && row.blocked_until_ms > now) {
      const waitSeconds = Math.max(1, Math.ceil((row.blocked_until_ms - now) / 1000));
      const waitMinutes = Math.ceil(waitSeconds / 60);
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMITED',
        error:
          waitSeconds >= 60
            ? `Trop de tentatives détectées. Veuillez patienter ${waitMinutes} minute(s) avant de réessayer.`
            : `Trop de tentatives détectées. Veuillez patienter ${waitSeconds} seconde(s) avant de réessayer.`,
      };
    }

    if (!row || now - row.window_start_ms > windowMs) {
      await this.db.run(
        'INSERT INTO rate_limits (bucket_key, attempts, window_start_ms, blocked_until_ms) VALUES (?, 1, ?, 0) ON CONFLICT(bucket_key) DO UPDATE SET attempts = 1, window_start_ms = ?, blocked_until_ms = 0',
        [bucketKey, now, now]
      );
      return null;
    }

    const nextAttempts = row.attempts + 1;
    const blockedUntil = nextAttempts > maxAttempts ? now + blockMs : 0;
    await this.db.run(
      'UPDATE rate_limits SET attempts = ?, blocked_until_ms = ? WHERE bucket_key = ?',
      [nextAttempts, blockedUntil, bucketKey]
    );

    if (blockedUntil > 0) {
      const waitMinutes = Math.ceil(blockMs / 60_000);
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMITED',
        error: `Trop de tentatives répétées. Accès temporairement bloqué pendant ${waitMinutes} minute(s).`,
      };
    }

    return null;
  }

  private async clearRateLimit(bucketKey: string): Promise<void> {
    await this.db.run('DELETE FROM rate_limits WHERE bucket_key = ?', [bucketKey]);
  }

  private async createSessionForUser(
    userId: string,
    meta: { userAgent?: string; ipHint?: string; rememberMe?: boolean }
  ): Promise<{ sessionId: string; token: string; expiresAt: string; ttlSeconds: number }> {
    const sessionId = `NX-SES-${globalThis.crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const rawSecret = randomHex(24);
    const sig = await hmacSha256Hex(`${sessionId}.${rawSecret}`, this.options.sessionSecret);
    const token = `nxs_${sessionId}.${rawSecret}.${sig}`;
    const tokenHash = await sha256Hex(token);
    const ttlSeconds = meta.rememberMe
      ? SESSION_TTL_REMEMBER_SECONDS
      : SESSION_TTL_STANDARD_SECONDS;
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

    await this.db.run(
      `INSERT INTO sessions (id, user_id, token_hash, device_label, ip_hint, created_at, last_seen_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        sessionId,
        userId,
        tokenHash,
        normalizeDeviceLabel(meta.userAgent),
        (meta.ipHint ?? '').slice(0, 64),
        nowIso,
        nowIso,
        expiresAt,
      ]
    );

    return { sessionId, token, expiresAt, ttlSeconds };
  }

  async registerUser(
    input: {
      fullName: string;
      email: string;
      phone?: string;
      verificationChannel?: 'email' | 'sms';
      organization?: string;
      password: string;
      confirmPassword?: string;
      termsAccepted?: boolean;
    },
    meta: { ipHint?: string } = {}
  ): Promise<
    | {
        ok: true;
        user: AuthUser;
        verificationChannel: 'email' | 'sms';
        verificationExpiresAt: string;
        delivered: boolean;
        deliveryDetail?: string;
        emailDelivery: 'resend' | 'brevo' | 'preview';
        smsDelivery?: 'twilio' | 'webhook' | 'none';
        verificationPreviewCode?: string;
      }
    | ServiceError
  > {
    const fullName = input.fullName.trim();
    const email = input.email.trim().toLowerCase();
    const rawPhone = (input.phone ?? '').trim();
    const phone = rawPhone ? normalizePhoneNumber(rawPhone) : '';
    const verificationChannel: 'email' | 'sms' =
      input.verificationChannel === 'sms' ? 'sms' : 'email';
    const organization = (input.organization ?? '').trim().slice(0, 120);
    const password = input.password;

    const rateErr = await this.checkRateLimit(
      `register:${meta.ipHint || 'unknown'}`,
      10,
      15 * 60_000,
      15 * 60_000
    );
    if (rateErr) return rateErr;

    if (input.termsAccepted === false) {
      return {
        ok: false,
        status: 400,
        code: 'TERMS_REQUIRED',
        error: 'Veuillez accepter les Conditions Générales d’Utilisation pour créer votre compte.',
      };
    }

    if (fullName.length < 2 || fullName.length > 120) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_NAME',
        error: 'Le nom complet doit contenir entre 2 et 120 caractères.',
      };
    }

    if (!isValidEmail(email)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_EMAIL',
        error: 'Veuillez saisir une adresse e-mail valide.',
      };
    }

    if ((verificationChannel === 'sms' || phone.length > 0) && !isValidPhoneNumber(phone)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PHONE',
        error: 'Veuillez saisir un numéro de téléphone international valide (ex. +221770000000).',
      };
    }

    if (verificationChannel === 'sms' && !this.options.smsHooks?.isConfigured()) {
      return {
        ok: false,
        status: 503,
        code: 'SMS_PROVIDER_NOT_CONFIGURED',
        error:
          'Aucun fournisseur SMS réel (Twilio ou Webhook SMS HTTPS) n’est configuré sur ce serveur. Choisissez la vérification par e-mail ou configurez Twilio.',
      };
    }

    if (input.confirmPassword !== undefined && input.confirmPassword !== password) {
      return {
        ok: false,
        status: 400,
        code: 'PASSWORD_MISMATCH',
        error: 'La confirmation du mot de passe ne correspond pas.',
      };
    }

    const pwError = validatePasswordStrength(password);
    if (pwError) {
      return { ok: false, status: 400, code: 'WEAK_PASSWORD', error: pwError };
    }

    const existing = await this.db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [
      email,
    ]);
    if (existing) {
      return {
        ok: false,
        status: 409,
        code: 'EMAIL_EXISTS',
        error: 'Un compte existe déjà avec cette adresse e-mail.',
      };
    }

    const nowIso = new Date().toISOString();
    const userId = `NX-USR-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const passwordHash = await hashPassword(password);
    const code = generateVerificationCode();
    const codeHash = await sha256Hex(`${email}:${code}`);
    const expiresAt = new Date(Date.now() + VERIFY_CODE_TTL_MINUTES * 60_000).toISOString();
    const defaultPermsJson = JSON.stringify(DEFAULT_CLIENT_PERMISSIONS);
    const extCols = await this.getUserExtendedColumnSupport();

    // Strictly hardcode role='client' — never read role from untrusted registration input
    if (extCols.hasPhone && extCols.hasVerificationChannel && extCols.hasPhoneVerified) {
      await this.db.run(
        `INSERT INTO users (
          id, full_name, email, organization, password_hash, role, permissions_json, status,
          email_verified, email_verification_hash, email_verification_expires_at,
          phone, verification_channel, phone_verified,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'client', ?, 'active', 0, ?, ?, ?, ?, 0, ?, ?)`,
        [
          userId,
          fullName,
          email,
          organization,
          passwordHash,
          defaultPermsJson,
          codeHash,
          expiresAt,
          phone,
          verificationChannel,
          nowIso,
          nowIso,
        ]
      );
    } else {
      await this.db.run(
        `INSERT INTO users (
          id, full_name, email, organization, password_hash, role, permissions_json, status,
          email_verified, email_verification_hash, email_verification_expires_at,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'client', ?, 'active', 0, ?, ?, ?, ?)`,
        [
          userId,
          fullName,
          email,
          organization,
          passwordHash,
          defaultPermsJson,
          codeHash,
          expiresAt,
          nowIso,
          nowIso,
        ]
      );
    }

    const emptyWs = createEmptyPersonalWorkspace();
    await this.db.run(
      `INSERT INTO workspaces (user_id, agents_json, policy_json, approvals_json, audit_logs_json, settings_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        JSON.stringify(emptyWs.agents),
        JSON.stringify(emptyWs.policy),
        JSON.stringify(emptyWs.approvals),
        JSON.stringify(emptyWs.auditLogs),
        JSON.stringify(emptyWs.settings),
        emptyWs.updatedAt,
      ]
    );
    await this.syncNormalizedGovernanceTables(userId, emptyWs);

    let delivery: MailDeliveryResult = { delivered: false, channel: 'preview' };
    let smsDeliveryProvider: 'twilio' | 'webhook' | 'none' | undefined;
    let deliveryDetail: string | undefined;

    if (verificationChannel === 'sms') {
      if (this.options.smsHooks?.isConfigured()) {
        const smsRes = await this.options.smsHooks.sendVerificationSms({
          to: phone,
          fullName,
          code,
          expiresMinutes: VERIFY_CODE_TTL_MINUTES,
        });
        smsDeliveryProvider = smsRes.provider;
        deliveryDetail = smsRes.detail;
        delivery = {
          delivered: smsRes.delivered,
          channel: 'preview',
          detail: smsRes.detail,
        };
        if (this.options.onCodeDelivery) {
          await this.options.onCodeDelivery({
            userId,
            codeType: 'registration_sms',
            recipientEmail: email,
            recipientPhone: phone,
            delivered: smsRes.delivered,
            channel: smsRes.provider === 'none' ? 'preview' : smsRes.provider,
            detail: smsRes.detail,
          });
        }
      } else {
        smsDeliveryProvider = 'none';
        deliveryDetail = 'Fournisseur SMS non configuré — code généré en mode aperçu développement.';
        if (this.options.onCodeDelivery) {
          await this.options.onCodeDelivery({
            userId,
            codeType: 'registration_sms',
            recipientEmail: email,
            recipientPhone: phone,
            delivered: false,
            channel: 'preview',
            detail: deliveryDetail,
          });
        }
      }
    } else {
      if (this.options.emailHooks?.sendVerificationEmail) {
        delivery = await this.options.emailHooks.sendVerificationEmail({
          to: email,
          fullName,
          code,
          expiresMinutes: VERIFY_CODE_TTL_MINUTES,
        });
        deliveryDetail = delivery.detail;
      }
      if (this.options.onCodeDelivery) {
        await this.options.onCodeDelivery({
          userId,
          codeType: 'registration_email',
          recipientEmail: email,
          delivered: delivery.delivered,
          channel: delivery.channel,
          detail: delivery.detail,
        });
      }
    }

    const createdRow = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!createdRow) {
      return {
        ok: false,
        status: 500,
        code: 'DB_ERROR',
        error: 'Impossible de finaliser la création du compte dans la base de données.',
      };
    }

    return {
      ok: true,
      user: toPublicUser({
        ...createdRow,
        phone: createdRow.phone ?? phone,
        verification_channel: createdRow.verification_channel ?? verificationChannel,
      }),
      verificationChannel,
      verificationExpiresAt: expiresAt,
      delivered: delivery.delivered,
      deliveryDetail,
      emailDelivery: delivery.channel,
      ...(smsDeliveryProvider ? { smsDelivery: smsDeliveryProvider } : {}),
      ...(!delivery.delivered && this.options.allowPreviewCodes
        ? { verificationPreviewCode: code }
        : {}),
    };
  }

  async verifyEmail(
    input: { email: string; code: string },
    meta: { userAgent?: string; ipHint?: string } = {}
  ): Promise<{ ok: true; user: AuthUser; sessionToken: string; sessionId: string } | ServiceError> {
    const email = input.email.trim().toLowerCase();
    const code = input.code.trim();

    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_VERIFICATION_INPUT',
        error: 'Veuillez saisir une adresse e-mail valide et le code à 6 chiffres.',
      };
    }

    const rateErr = await this.checkRateLimit(
      `verify:${email}:${meta.ipHint || 'unknown'}`,
      6,
      15 * 60_000,
      15 * 60_000
    );
    if (rateErr) return rateErr;

    const user = await this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_VERIFICATION_CODE',
        error: 'Code de vérification invalide ou expiré.',
      };
    }

    if (user.status === 'suspended') {
      return {
        ok: false,
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
        error: 'Ce compte a été suspendu par un administrateur NEXUS.',
      };
    }

    if (user.email_verified) {
      const session = await this.createSessionForUser(user.id, meta);
      return {
        ok: true,
        user: toPublicUser(user),
        sessionToken: session.token,
        sessionId: session.sessionId,
      };
    }

    if (
      !user.email_verification_hash ||
      !user.email_verification_expires_at ||
      Date.parse(user.email_verification_expires_at) < Date.now()
    ) {
      return {
        ok: false,
        status: 400,
        code: 'VERIFICATION_EXPIRED',
        error: 'Ce code de vérification a expiré. Veuillez demander un nouveau code.',
      };
    }

    const candidateHash = await sha256Hex(`${email}:${code}`);
    if (!timingSafeEqualStrings(candidateHash, user.email_verification_hash)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_VERIFICATION_CODE',
        error: 'Code de vérification incorrect.',
      };
    }

    const nowIso = new Date().toISOString();
    const extCols = await this.getUserExtendedColumnSupport();
    if (extCols.hasPhoneVerified && user.verification_channel === 'sms') {
      await this.db.run(
        `UPDATE users
         SET email_verified = 1, phone_verified = 1, email_verification_hash = NULL, email_verification_expires_at = NULL,
             updated_at = ?, last_login_at = ?
         WHERE id = ?`,
        [nowIso, nowIso, user.id]
      );
    } else {
      await this.db.run(
        `UPDATE users
         SET email_verified = 1, email_verification_hash = NULL, email_verification_expires_at = NULL,
             updated_at = ?, last_login_at = ?
         WHERE id = ?`,
        [nowIso, nowIso, user.id]
      );
    }
    await this.clearRateLimit(`verify:${email}:${meta.ipHint || 'unknown'}`);

    const session = await this.createSessionForUser(user.id, meta);
    const refreshed = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [user.id]);
    return {
      ok: true,
      user: toPublicUser(refreshed!),
      sessionToken: session.token,
      sessionId: session.sessionId,
    };
  }

  async resendVerificationCode(
    emailInput: string,
    meta: { ipHint?: string; channel?: 'email' | 'sms' } = {}
  ): Promise<
    | {
        ok: true;
        channel: 'email' | 'sms';
        verificationExpiresAt: string;
        delivered: boolean;
        deliveryDetail?: string;
        emailDelivery: 'resend' | 'brevo' | 'preview';
        smsDelivery?: 'twilio' | 'webhook' | 'none';
        verificationPreviewCode?: string;
      }
    | ServiceError
  > {
    const email = emailInput.trim().toLowerCase();
    if (!isValidEmail(email)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_EMAIL',
        error: 'Veuillez saisir une adresse e-mail valide.',
      };
    }

    const rateErr = await this.checkRateLimit(
      `resend:${email}:${meta.ipHint || 'unknown'}`,
      4,
      15 * 60_000,
      15 * 60_000
    );
    if (rateErr) return rateErr;

    const expiresAt = new Date(Date.now() + VERIFY_CODE_TTL_MINUTES * 60_000).toISOString();
    const user = await this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);
    if (!user || user.email_verified || user.status === 'suspended') {
      return {
        ok: true,
        channel: meta.channel === 'sms' ? 'sms' : 'email',
        verificationExpiresAt: expiresAt,
        delivered: false,
        emailDelivery: 'resend',
      };
    }

    const targetChannel: 'email' | 'sms' =
      meta.channel === 'sms' || meta.channel === 'email'
        ? meta.channel
        : user.verification_channel === 'sms'
          ? 'sms'
          : 'email';

    if (targetChannel === 'sms') {
      const targetPhone = (user.phone ?? '').trim();
      if (!targetPhone || !isValidPhoneNumber(targetPhone)) {
        return {
          ok: false,
          status: 400,
          code: 'PHONE_REQUIRED',
          error: 'Aucun numéro de téléphone valide n’est associé à ce compte pour l’envoi par SMS.',
        };
      }
      if (!this.options.smsHooks?.isConfigured()) {
        return {
          ok: false,
          status: 503,
          code: 'SMS_PROVIDER_NOT_CONFIGURED',
          error:
            'Aucun fournisseur SMS réel (Twilio ou Webhook SMS HTTPS) n’est configuré sur ce serveur.',
        };
      }
    }

    const code = generateVerificationCode();
    const codeHash = await sha256Hex(`${email}:${code}`);
    const extCols = await this.getUserExtendedColumnSupport();

    if (extCols.hasVerificationChannel) {
      await this.db.run(
        'UPDATE users SET email_verification_hash = ?, email_verification_expires_at = ?, verification_channel = ?, updated_at = ? WHERE id = ?',
        [codeHash, expiresAt, targetChannel, new Date().toISOString(), user.id]
      );
    } else {
      await this.db.run(
        'UPDATE users SET email_verification_hash = ?, email_verification_expires_at = ?, updated_at = ? WHERE id = ?',
        [codeHash, expiresAt, new Date().toISOString(), user.id]
      );
    }

    let delivery: MailDeliveryResult = { delivered: false, channel: 'preview' };
    let smsDeliveryProvider: 'twilio' | 'webhook' | 'none' | undefined;
    let deliveryDetail: string | undefined;

    if (targetChannel === 'sms') {
      const phone = user.phone!.trim();
      if (this.options.smsHooks?.isConfigured()) {
        const smsRes = await this.options.smsHooks.sendVerificationSms({
          to: phone,
          fullName: user.full_name,
          code,
          expiresMinutes: VERIFY_CODE_TTL_MINUTES,
        });
        smsDeliveryProvider = smsRes.provider;
        deliveryDetail = smsRes.detail;
        delivery = { delivered: smsRes.delivered, channel: 'preview', detail: smsRes.detail };
        if (this.options.onCodeDelivery) {
          await this.options.onCodeDelivery({
            userId: user.id,
            codeType: 'resend_sms',
            recipientEmail: email,
            recipientPhone: phone,
            delivered: smsRes.delivered,
            channel: smsRes.provider === 'none' ? 'preview' : smsRes.provider,
            detail: smsRes.detail,
          });
        }
      } else {
        smsDeliveryProvider = 'none';
        deliveryDetail = 'Fournisseur SMS non configuré — code généré en mode aperçu développement.';
        if (this.options.onCodeDelivery) {
          await this.options.onCodeDelivery({
            userId: user.id,
            codeType: 'resend_sms',
            recipientEmail: email,
            recipientPhone: phone,
            delivered: false,
            channel: 'preview',
            detail: deliveryDetail,
          });
        }
      }
    } else {
      if (this.options.emailHooks?.sendVerificationEmail) {
        delivery = await this.options.emailHooks.sendVerificationEmail({
          to: email,
          fullName: user.full_name,
          code,
          expiresMinutes: VERIFY_CODE_TTL_MINUTES,
        });
        deliveryDetail = delivery.detail;
      }
      if (this.options.onCodeDelivery) {
        await this.options.onCodeDelivery({
          userId: user.id,
          codeType: 'resend_email',
          recipientEmail: email,
          delivered: delivery.delivered,
          channel: delivery.channel,
          detail: delivery.detail,
        });
      }
    }

    return {
      ok: true,
      channel: targetChannel,
      verificationExpiresAt: expiresAt,
      delivered: delivery.delivered,
      deliveryDetail,
      emailDelivery: delivery.channel,
      ...(smsDeliveryProvider ? { smsDelivery: smsDeliveryProvider } : {}),
      ...(!delivery.delivered && this.options.allowPreviewCodes
        ? { verificationPreviewCode: code }
        : {}),
    };
  }

  async authenticateUser(
    input: { email: string; password: string; rememberMe?: boolean },
    meta: { userAgent?: string; ipHint?: string } = {}
  ): Promise<
    | {
        ok: true;
        user: AuthUser;
        sessionToken: string;
        sessionId: string;
        rememberMe: boolean;
        ttlSeconds: number;
      }
    | ServiceError
  > {
    const email = input.email.trim().toLowerCase();
    const password = input.password;
    const rememberMe = Boolean(input.rememberMe);

    if (!isValidEmail(email) || !password) {
      return {
        ok: false,
        status: 400,
        code: 'MISSING_CREDENTIALS',
        error: 'Veuillez saisir une adresse e-mail valide et votre mot de passe.',
      };
    }

    const bucketByEmail = `login:email:${email}`;
    const bucketByIp = `login:ip:${meta.ipHint || 'unknown'}`;
    const errEmailLimit = await this.checkRateLimit(bucketByEmail, 5, 15 * 60_000, 15 * 60_000);
    if (errEmailLimit) return errEmailLimit;
    const errIpLimit = await this.checkRateLimit(bucketByIp, 20, 15 * 60_000, 15 * 60_000);
    if (errIpLimit) return errIpLimit;

    const user = await this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      // Constant-time mitigation against user enumeration
      await verifyPassword(
        password,
        'pbkdf2_sha256$100000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000'
      );
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        error: 'Adresse e-mail ou mot de passe incorrect.',
      };
    }

    const validPassword = await verifyPassword(password, user.password_hash);
    if (!validPassword) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        error: 'Adresse e-mail ou mot de passe incorrect.',
      };
    }

    if (user.status === 'suspended') {
      return {
        ok: false,
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
        error: 'Votre compte a été suspendu par un administrateur NEXUS. Contactez le support.',
      };
    }

    if (!user.email_verified) {
      return {
        ok: false,
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Votre adresse e-mail n’est pas encore vérifiée. Saisissez le code de vérification.',
      };
    }

    await this.clearRateLimit(bucketByEmail);
    const nowIso = new Date().toISOString();
    await this.db.run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [
      nowIso,
      nowIso,
      user.id,
    ]);

    const session = await this.createSessionForUser(user.id, { ...meta, rememberMe });
    const refreshed = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [user.id]);
    return {
      ok: true,
      user: toPublicUser(refreshed ?? user),
      sessionToken: session.token,
      sessionId: session.sessionId,
      rememberMe,
      ttlSeconds: session.ttlSeconds,
    };
  }

  async getAuthenticatedSession(
    rawToken: string | null | undefined
  ): Promise<{ user: AuthUser; sessionId: string } | null> {
    if (!rawToken || !rawToken.startsWith('nxs_')) return null;

    // Verify optional HMAC signature bound to sessionSecret
    const body = rawToken.slice(4);
    const parts = body.split('.');
    if (parts.length !== 3) return null;
    const [sessionId, rawSecret, providedSig] = parts;
    if (!sessionId || !rawSecret || !providedSig) return null;
    const expectedSig = await hmacSha256Hex(`${sessionId}.${rawSecret}`, this.options.sessionSecret);
    if (!timingSafeEqualStrings(providedSig, expectedSig)) {
      return null;
    }

    const tokenHash = await sha256Hex(rawToken);
    const row = await this.db.get<SessionJoinRow>(
      `SELECT
         s.id AS session_id, s.user_id, s.token_hash, s.device_label, s.ip_hint,
         s.created_at AS session_created_at, s.last_seen_at, s.expires_at, s.revoked_at,
         u.id AS u_id, u.full_name, u.email, u.organization, u.role, u.permissions_json, u.status,
         u.email_verified, u.created_at AS u_created_at, u.last_login_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.token_hash = ?`,
      [sessionId, tokenHash]
    );

    if (!row) return null;
    if (row.revoked_at) return null;
    if (Date.parse(row.expires_at) <= Date.now()) return null;
    if (row.status !== 'active' || !row.email_verified) return null;

    await this.db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [
      new Date().toISOString(),
      row.session_id,
    ]);

    return {
      sessionId: row.session_id,
      user: toPublicUser(row),
    };
  }

  async revokeSessionByToken(rawToken: string | null | undefined): Promise<void> {
    if (!rawToken) return;
    const tokenHash = await sha256Hex(rawToken);
    await this.db.run('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL', [
      new Date().toISOString(),
      tokenHash,
    ]);
  }

  async listUserSessions(userId: string, currentSessionId: string): Promise<ActiveSessionInfo[]> {
    const nowIso = new Date().toISOString();
    const rows = await this.db.all<{
      id: string;
      device_label: string;
      ip_hint: string;
      created_at: string;
      last_seen_at: string;
      expires_at: string;
    }>(
      `SELECT id, device_label, ip_hint, created_at, last_seen_at, expires_at
       FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY last_seen_at DESC`,
      [userId, nowIso]
    );

    return rows.map((r) => ({
      id: r.id,
      deviceLabel: r.device_label,
      ipHint: r.ip_hint || undefined,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      expiresAt: r.expires_at,
      isCurrent: r.id === currentSessionId,
    }));
  }

  async revokeUserSessionById(
    userId: string,
    targetSessionId: string
  ): Promise<{ ok: true } | ServiceError> {
    const res = await this.db.run(
      'UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
      [new Date().toISOString(), targetSessionId, userId]
    );
    if (res.changes === 0) {
      return {
        ok: false,
        status: 404,
        code: 'SESSION_NOT_FOUND',
        error: 'Session introuvable ou déjà révoquée.',
      };
    }
    return { ok: true };
  }

  async requestPasswordReset(
    emailInput: string,
    meta: { ipHint?: string } = {}
  ): Promise<{ ok: true; emailDelivery: 'resend' | 'brevo' | 'preview'; resetPreviewCode?: string } | ServiceError> {
    const email = emailInput.trim().toLowerCase();
    if (!isValidEmail(email)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_EMAIL',
        error: 'Veuillez saisir une adresse e-mail valide.',
      };
    }

    const rateErr = await this.checkRateLimit(
      `forgot:${email}:${meta.ipHint || 'unknown'}`,
      5,
      15 * 60_000,
      15 * 60_000
    );
    if (rateErr) return rateErr;

    const user = await this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);
    if (!user || user.status === 'suspended') {
      return { ok: true, emailDelivery: 'resend' };
    }

    const code = generateVerificationCode();
    const codeHash = await sha256Hex(`reset:${email}:${code}`);
    const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60_000).toISOString();

    await this.db.run(
      'UPDATE users SET password_reset_hash = ?, password_reset_expires_at = ?, updated_at = ? WHERE id = ?',
      [codeHash, expiresAt, new Date().toISOString(), user.id]
    );

    let delivery: MailDeliveryResult = { delivered: false, channel: 'preview' };
    if (this.options.emailHooks?.sendPasswordResetEmail) {
      delivery = await this.options.emailHooks.sendPasswordResetEmail({
        to: email,
        fullName: user.full_name,
        code,
        expiresMinutes: RESET_CODE_TTL_MINUTES,
      });
    }
    if (this.options.onCodeDelivery) {
      await this.options.onCodeDelivery({
        userId: user.id,
        codeType: 'password_reset_email',
        recipientEmail: email,
        delivered: delivery.delivered,
        channel: delivery.channel,
        detail: delivery.detail,
      });
    }

    return {
      ok: true,
      emailDelivery: delivery.channel,
      ...(delivery.channel === 'preview' && this.options.allowPreviewCodes
        ? { resetPreviewCode: code }
        : {}),
    };
  }

  async resetPassword(
    input: { email: string; code: string; newPassword: string; confirmPassword?: string },
    meta: { ipHint?: string } = {}
  ): Promise<{ ok: true } | ServiceError> {
    const email = input.email.trim().toLowerCase();
    const code = input.code.trim();
    const newPassword = input.newPassword;

    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_RESET_INPUT',
        error: 'Veuillez saisir votre adresse e-mail et le code de réinitialisation à 6 chiffres.',
      };
    }

    if (input.confirmPassword !== undefined && input.confirmPassword !== newPassword) {
      return {
        ok: false,
        status: 400,
        code: 'PASSWORD_MISMATCH',
        error: 'La confirmation du mot de passe ne correspond pas.',
      };
    }

    const pwError = validatePasswordStrength(newPassword);
    if (pwError) {
      return { ok: false, status: 400, code: 'WEAK_PASSWORD', error: pwError };
    }

    const rateErr = await this.checkRateLimit(
      `reset:${email}:${meta.ipHint || 'unknown'}`,
      6,
      15 * 60_000,
      15 * 60_000
    );
    if (rateErr) return rateErr;

    const user = await this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email]);
    if (
      !user ||
      user.status === 'suspended' ||
      !user.password_reset_hash ||
      !user.password_reset_expires_at ||
      Date.parse(user.password_reset_expires_at) < Date.now()
    ) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_OR_EXPIRED_RESET_CODE',
        error: 'Code de réinitialisation invalide ou expiré.',
      };
    }

    const candidateHash = await sha256Hex(`reset:${email}:${code}`);
    if (!timingSafeEqualStrings(candidateHash, user.password_reset_hash)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_OR_EXPIRED_RESET_CODE',
        error: 'Code de réinitialisation incorrect.',
      };
    }

    const nextHash = await hashPassword(newPassword);
    const nowIso = new Date().toISOString();

    await this.db.run(
      `UPDATE users
       SET password_hash = ?, email_verified = 1,
           password_reset_hash = NULL, password_reset_expires_at = NULL, updated_at = ?
       WHERE id = ?`,
      [nextHash, nowIso, user.id]
    );

    // Revoke every active session on password reset
    await this.db.run(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
      [nowIso, user.id]
    );
    await this.clearRateLimit(`reset:${email}:${meta.ipHint || 'unknown'}`);
    await this.clearRateLimit(`login:email:${email}`);

    return { ok: true };
  }

  private async syncNormalizedGovernanceTables(
    userId: string,
    workspace: UserWorkspaceData
  ): Promise<void> {
    try {
    await this.db.run(
      `INSERT INTO security_policies (
         user_id, max_transaction_amount, prohibited_categories_json,
         approval_required_categories_json, allowed_categories_json, agent_permissions_json, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         max_transaction_amount = excluded.max_transaction_amount,
         prohibited_categories_json = excluded.prohibited_categories_json,
         approval_required_categories_json = excluded.approval_required_categories_json,
         allowed_categories_json = excluded.allowed_categories_json,
         agent_permissions_json = excluded.agent_permissions_json,
         updated_at = excluded.updated_at`,
      [
        userId,
        Number(workspace.policy.maxTransactionAmount ?? 5000),
        JSON.stringify(workspace.policy.prohibitedCategories ?? []),
        JSON.stringify(workspace.policy.approvalRequiredCategories ?? []),
        JSON.stringify(workspace.policy.allowedCategories ?? []),
        JSON.stringify(workspace.policy.agentPermissions ?? {}),
        workspace.updatedAt,
      ]
    );

    await this.db.run('DELETE FROM ai_agents WHERE user_id = ?', [userId]);
    for (const agent of workspace.agents) {
      await this.db.run(
        `INSERT INTO ai_agents (user_id, id, name, purpose, category, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          agent.id,
          agent.name,
          agent.purpose,
          agent.category,
          agent.status === 'disabled' ? 'disabled' : 'enabled',
          agent.createdAt,
        ]
      );
    }

    await this.db.run('DELETE FROM approval_requests WHERE user_id = ?', [userId]);
    for (const reqItem of workspace.approvals) {
      await this.db.run(
        `INSERT INTO approval_requests (
           user_id, request_id, agent_id, agent_name, requested_action, category,
           amount, description, reason_en, reason_fr, triggered_rule, created_at, status, reviewed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          reqItem.requestId,
          reqItem.agentId,
          reqItem.agentName,
          reqItem.requestedAction,
          reqItem.category,
          Number(reqItem.amount ?? 0),
          reqItem.description,
          reqItem.reasonEn,
          reqItem.reasonFr,
          reqItem.triggeredRule,
          reqItem.createdAt,
          reqItem.status,
          reqItem.reviewedAt ?? null,
        ]
      );
    }

    await this.db.run('DELETE FROM audit_logs WHERE user_id = ?', [userId]);
    for (const entry of workspace.auditLogs) {
      await this.db.run(
        `INSERT INTO audit_logs (
           user_id, id, request_id, agent_id, agent_name, requested_action, category,
           amount, decision, triggered_rule, rule_label, explanation_en, explanation_fr, timestamp, event_type
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          entry.id,
          entry.requestId,
          entry.agentId,
          entry.agentName,
          entry.requestedAction,
          entry.category,
          Number(entry.amount ?? 0),
          entry.decision,
          entry.triggeredRule,
          entry.ruleLabel,
          entry.explanationEn,
          entry.explanationFr,
          entry.timestamp,
          entry.eventType,
        ]
      );
    }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (/no such table/i.test(msg)) {
        return;
      }
      throw err;
    }
  }

  async getRelationalGovernanceRecords(userId: string): Promise<{
    agentsCount: number;
    hasPolicyRow: boolean;
    approvalsCount: number;
    auditLogsCount: number;
  }> {
    try {
      const [agentRow, policyRow, approvalRow, logRow] = await Promise.all([
        this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM ai_agents WHERE user_id = ?', [userId]),
        this.db.get<{ user_id: string }>('SELECT user_id FROM security_policies WHERE user_id = ?', [
          userId,
        ]),
        this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM approval_requests WHERE user_id = ?', [
          userId,
        ]),
        this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM audit_logs WHERE user_id = ?', [userId]),
      ]);
      return {
        agentsCount: Number(agentRow?.cnt ?? 0),
        hasPolicyRow: Boolean(policyRow),
        approvalsCount: Number(approvalRow?.cnt ?? 0),
        auditLogsCount: Number(logRow?.cnt ?? 0),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (/no such table/i.test(msg)) {
        return { agentsCount: 0, hasPolicyRow: false, approvalsCount: 0, auditLogsCount: 0 };
      }
      throw err;
    }
  }

  async getWorkspace(userId: string): Promise<UserWorkspaceData | null> {
    const userExists = await this.db.get<{ id: string }>('SELECT id FROM users WHERE id = ?', [userId]);
    if (!userExists) return null;

    const row = await this.db.get<WorkspaceRow>('SELECT * FROM workspaces WHERE user_id = ?', [userId]);
    if (!row) {
      const empty = createEmptyPersonalWorkspace();
      await this.db.run(
        `INSERT INTO workspaces (user_id, agents_json, policy_json, approvals_json, audit_logs_json, settings_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          JSON.stringify(empty.agents),
          JSON.stringify(empty.policy),
          JSON.stringify(empty.approvals),
          JSON.stringify(empty.auditLogs),
          JSON.stringify(empty.settings),
          empty.updatedAt,
        ]
      );
      await this.syncNormalizedGovernanceTables(userId, empty);
      return empty;
    }

    const fallback = createEmptyPersonalWorkspace();
    const rawSettings = safeJsonParse<AppSettings>(row.settings_json, fallback.settings);
    return {
      agents: safeJsonParse<DemoAgent[]>(row.agents_json, fallback.agents),
      policy: safeJsonParse<PolicyConfig>(row.policy_json, fallback.policy),
      approvals: safeJsonParse<HumanApprovalRequest[]>(row.approvals_json, fallback.approvals),
      auditLogs: safeJsonParse<AuditLogEntry[]>(row.audit_logs_json, fallback.auditLogs),
      settings: {
        appName: rawSettings?.appName || fallback.settings.appName,
        language: normalizeLanguage(rawSettings?.language, fallback.settings.language),
        theme: rawSettings?.theme === 'light' ? 'light' : 'dark',
        timezone: normalizeTimezone(rawSettings?.timezone, 'Africa/Dakar'),
        dateFormat: normalizeDateFormat(rawSettings?.dateFormat, 'DD/MM/YYYY'),
        currency: normalizeCurrency(rawSettings?.currency, 'XOF'),
      },
      updatedAt: row.updated_at,
    };
  }

  async saveWorkspace(
    userId: string,
    nextData: Omit<UserWorkspaceData, 'updatedAt'>
  ): Promise<{ ok: true; workspace: UserWorkspaceData } | ServiceError> {
    const userRow = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!userRow) {
      return {
        ok: false,
        status: 404,
        code: 'WORKSPACE_NOT_FOUND',
        error: 'Espace personnel introuvable.',
      };
    }

    const fallback = createEmptyPersonalWorkspace();
    const saved: UserWorkspaceData = {
      agents: Array.isArray(nextData.agents) ? nextData.agents : fallback.agents,
      policy: nextData.policy ?? fallback.policy,
      approvals: Array.isArray(nextData.approvals) ? nextData.approvals : fallback.approvals,
      auditLogs: Array.isArray(nextData.auditLogs) ? nextData.auditLogs : fallback.auditLogs,
      settings: nextData.settings ?? fallback.settings,
      updatedAt: new Date().toISOString(),
    };

    if (userRow.role !== 'admin') {
      const perms = parsePermissions(userRow.permissions_json);
      const prev = await this.getWorkspace(userId);
      if (prev) {
        if (!perms.canManageAgents && JSON.stringify(saved.agents) !== JSON.stringify(prev.agents)) {
          return {
            ok: false,
            status: 403,
            code: 'PERMISSION_DENIED',
            error: 'Permission « Gestion des agents » désactivée par votre administrateur.',
          };
        }
        const stripInherit = (p: PolicyConfig) => ({
          maxTransactionAmount: p.maxTransactionAmount,
          prohibitedCategories: p.prohibitedCategories,
          approvalRequiredCategories: p.approvalRequiredCategories,
          allowedCategories: p.allowedCategories,
          agentPermissions: Object.fromEntries(
            Object.entries(p.agentPermissions ?? {}).filter(([, val]) => val !== 'inherit')
          ),
        });
        if (
          !perms.canEditPolicies &&
          JSON.stringify(stripInherit(saved.policy)) !== JSON.stringify(stripInherit(prev.policy))
        ) {
          return {
            ok: false,
            status: 403,
            code: 'PERMISSION_DENIED',
            error: 'Permission « Politiques de sécurité » désactivée par votre administrateur.',
          };
        }
        const newSimAdded =
          saved.auditLogs.filter((l) => l.eventType === 'simulation').length >
          prev.auditLogs.filter((l) => l.eventType === 'simulation').length;
        if (!perms.canSimulate && newSimAdded) {
          return {
            ok: false,
            status: 403,
            code: 'PERMISSION_DENIED',
            error: 'Permission « Simulateur d’actions » désactivée par votre administrateur.',
          };
        }
        const approvalChanged =
          JSON.stringify(saved.approvals.map((a) => ({ id: a.requestId, status: a.status }))) !==
          JSON.stringify(prev.approvals.map((a) => ({ id: a.requestId, status: a.status })));
        const humanReviewAdded =
          saved.auditLogs.filter((l) => l.eventType !== 'simulation').length >
          prev.auditLogs.filter((l) => l.eventType !== 'simulation').length;
        if (!perms.canReviewApprovals && (humanReviewAdded || (approvalChanged && !newSimAdded))) {
          return {
            ok: false,
            status: 403,
            code: 'PERMISSION_DENIED',
            error: 'Permission « Validations humaines » désactivée par votre administrateur.',
          };
        }
      }
    }

    await this.db.run(
      `INSERT INTO workspaces (user_id, agents_json, policy_json, approvals_json, audit_logs_json, settings_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         agents_json = excluded.agents_json,
         policy_json = excluded.policy_json,
         approvals_json = excluded.approvals_json,
         audit_logs_json = excluded.audit_logs_json,
         settings_json = excluded.settings_json,
         updated_at = excluded.updated_at`,
      [
        userId,
        JSON.stringify(saved.agents),
        JSON.stringify(saved.policy),
        JSON.stringify(saved.approvals),
        JSON.stringify(saved.auditLogs),
        JSON.stringify(saved.settings),
        saved.updatedAt,
      ]
    );

    await this.syncNormalizedGovernanceTables(userId, saved);
    return { ok: true, workspace: saved };
  }

  async getAdminStatus(): Promise<AdminStatusInfo> {
    const row = await this.db.get<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
    );
    const hasAdmin = Number(row?.cnt ?? 0) > 0;
    const requiresSecret = Boolean(
      this.options.adminBootstrapSecret && this.options.adminBootstrapSecret.trim().length > 0
    );
    return { hasAdmin, requiresSecret };
  }

  async claimAdminRole(
    userId: string,
    providedSecret?: string
  ): Promise<{ ok: true; user: AuthUser } | ServiceError> {
    const caller = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!caller) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte introuvable.' };
    }
    if (caller.role === 'admin') {
      return { ok: true, user: toPublicUser(caller) };
    }

    const configuredSecret = this.options.adminBootstrapSecret?.trim() || '';
    if (configuredSecret) {
      if (!providedSecret || !timingSafeEqualStrings(providedSecret.trim(), configuredSecret)) {
        return {
          ok: false,
          status: 403,
          code: 'INVALID_ADMIN_SECRET',
          error: 'Clé administrateur invalide. Accès refusé.',
        };
      }
      await this.db.run("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?", [
        new Date().toISOString(),
        userId,
      ]);
      const updated = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
      return { ok: true, user: toPublicUser(updated!) };
    }

    // First-run atomic bootstrap only if ZERO admins exist yet
    const res = await this.db.run(
      `UPDATE users
       SET role = 'admin', updated_at = ?
       WHERE id = ?
         AND status = 'active'
         AND email_verified = 1
         AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')`,
      [new Date().toISOString(), userId]
    );

    if (res.changes === 0) {
      return {
        ok: false,
        status: 403,
        code: 'ADMIN_ALREADY_CLAIMED',
        error:
          'Un administrateur NEXUS existe déjà. Configurez ADMIN_BOOTSTRAP_SECRET côté serveur pour promouvoir un autre compte.',
      };
    }

    const updated = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    return { ok: true, user: toPublicUser(updated!) };
  }

  async updateOwnProfile(
    userId: string,
    input: { fullName: string; organization?: string }
  ): Promise<{ ok: true; user: AuthUser } | ServiceError> {
    const fullName = input.fullName.trim();
    const organization = (input.organization ?? '').trim().slice(0, 120);

    if (fullName.length < 2 || fullName.length > 120) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_NAME',
        error: 'Le nom complet doit contenir entre 2 et 120 caractères.',
      };
    }

    const user = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!user || user.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ACCOUNT_UNAVAILABLE',
        error: 'Compte introuvable ou suspendu.',
      };
    }

    await this.db.run(
      'UPDATE users SET full_name = ?, organization = ?, updated_at = ? WHERE id = ?',
      [fullName, organization, new Date().toISOString(), userId]
    );

    const updated = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    return { ok: true, user: toPublicUser(updated!) };
  }

  async listAdminUsers(adminUserId: string): Promise<{ ok: true; users: AdminUserSummary[] } | ServiceError> {
    const admin = await this.db.get<{ role: UserRole; status: UserStatus }>(
      'SELECT role, status FROM users WHERE id = ?',
      [adminUserId]
    );
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ADMIN_REQUIRED',
        error: 'Accès réservé à l’administrateur NEXUS.',
      };
    }

    const rows = await this.db.all<{
      id: string;
      full_name: string;
      email: string;
      organization: string;
      role: UserRole;
      permissions_json?: string;
      status: UserStatus;
      email_verified: number;
      created_at: string;
      last_login_at: string | null;
      agents_json: string | null;
      audit_logs_json: string | null;
      active_sessions: number;
    }>(
      `SELECT
         u.id, u.full_name, u.email, u.organization, u.role, u.permissions_json, u.status,
         u.email_verified, u.created_at, u.last_login_at,
         w.agents_json, w.audit_logs_json,
         (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
       FROM users u
       LEFT JOIN workspaces w ON w.user_id = u.id
       ORDER BY u.created_at DESC`,
      [new Date().toISOString()]
    );

    const users: AdminUserSummary[] = rows.map((r) => {
      const agents = r.agents_json ? safeJsonParse<DemoAgent[]>(r.agents_json, []) : [];
      const logs = r.audit_logs_json ? safeJsonParse<AuditLogEntry[]>(r.audit_logs_json, []) : [];
      return {
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        organization: r.organization,
        role: r.role,
        permissions:
          r.role === 'admin'
            ? { ...DEFAULT_CLIENT_PERMISSIONS }
            : parsePermissions(r.permissions_json),
        status: r.status,
        emailVerified: Boolean(r.email_verified),
        createdAt: r.created_at,
        lastLoginAt: r.last_login_at ?? undefined,
        agentsCount: agents.length,
        auditLogsCount: logs.length,
        activeSessionsCount: Number(r.active_sessions ?? 0),
      };
    });

    return { ok: true, users };
  }

  async updateUserStatusByAdmin(
    adminUserId: string,
    targetUserId: string,
    nextStatus: UserStatus
  ): Promise<{ ok: true; user: AuthUser } | ServiceError> {
    const admin = await this.db.get<{ role: UserRole; status: UserStatus }>(
      'SELECT role, status FROM users WHERE id = ?',
      [adminUserId]
    );
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ADMIN_REQUIRED',
        error: 'Action réservée à l’administrateur NEXUS.',
      };
    }

    if (adminUserId === targetUserId && nextStatus === 'suspended') {
      return {
        ok: false,
        status: 400,
        code: 'CANNOT_SUSPEND_SELF',
        error: 'Vous ne pouvez pas suspendre votre propre compte administrateur.',
      };
    }

    if (nextStatus !== 'active' && nextStatus !== 'suspended') {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_STATUS',
        error: 'Statut de compte invalide.',
      };
    }

    const nowIso = new Date().toISOString();
    const res = await this.db.run('UPDATE users SET status = ?, updated_at = ? WHERE id = ?', [
      nextStatus,
      nowIso,
      targetUserId,
    ]);
    if (res.changes === 0) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte client introuvable.' };
    }

    if (nextStatus === 'suspended') {
      await this.db.run(
        'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL',
        [nowIso, targetUserId]
      );
    }

    const updated = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [targetUserId]);
    return { ok: true, user: toPublicUser(updated!) };
  }

  async updateUserAccessByAdmin(
    adminUserId: string,
    targetUserId: string,
    input: {
      role?: UserRole;
      permissions?: Partial<UserPermissions>;
      rbacProfile?: RbacProfileKey;
    }
  ): Promise<{ ok: true; user: AuthUser } | ServiceError> {
    const admin = await this.db.get<{ role: UserRole; status: UserStatus }>(
      'SELECT role, status FROM users WHERE id = ?',
      [adminUserId]
    );
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ADMIN_REQUIRED',
        error: 'Action réservée à l’administrateur NEXUS.',
      };
    }

    const target = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [targetUserId]);
    if (!target) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Compte utilisateur introuvable.' };
    }

    let nextRole: UserRole = input.role ?? target.role;
    let nextPermsInput = input.permissions;

    if (input.rbacProfile !== undefined) {
      if (!isValidRbacProfile(input.rbacProfile)) {
        return { ok: false, status: 400, code: 'INVALID_ROLE', error: 'Profil RBAC invalide.' };
      }
      const resolved = resolveRbacAccessPatch(input.rbacProfile);
      nextRole = resolved.role;
      nextPermsInput = resolved.permissions;
    }

    if (nextRole !== 'client' && nextRole !== 'admin') {
      return { ok: false, status: 400, code: 'INVALID_ROLE', error: 'Rôle invalide.' };
    }
    if (adminUserId === targetUserId && nextRole !== 'admin') {
      return {
        ok: false,
        status: 400,
        code: 'CANNOT_DEMOTE_SELF',
        error: 'Vous ne pouvez pas retirer vos propres droits administrateur.',
      };
    }

    const currentPerms = parsePermissions(target.permissions_json);
    const nextPerms: UserPermissions = {
      canManageAgents: nextPermsInput?.canManageAgents ?? currentPerms.canManageAgents,
      canEditPolicies: nextPermsInput?.canEditPolicies ?? currentPerms.canEditPolicies,
      canSimulate: nextPermsInput?.canSimulate ?? currentPerms.canSimulate,
      canReviewApprovals: nextPermsInput?.canReviewApprovals ?? currentPerms.canReviewApprovals,
    };

    await this.db.run(
      'UPDATE users SET role = ?, permissions_json = ?, updated_at = ? WHERE id = ?',
      [nextRole, JSON.stringify(nextPerms), new Date().toISOString(), targetUserId]
    );

    const updated = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [targetUserId]);
    return { ok: true, user: toPublicUser(updated!) };
  }

  async listAuthorizedAdminAuditLogs(
    adminUserId: string
  ): Promise<{ ok: true; logs: AdminAuditEntry[] } | ServiceError> {
    const admin = await this.db.get<{ role: UserRole; status: UserStatus }>(
      'SELECT role, status FROM users WHERE id = ?',
      [adminUserId]
    );
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ADMIN_REQUIRED',
        error: 'Consultation des journaux réservée à l’administrateur NEXUS.',
      };
    }

    const rows = await this.db.all<{
      user_id: string;
      full_name: string;
      email: string;
      audit_logs_json: string;
    }>(
      `SELECT u.id AS user_id, u.full_name, u.email, w.audit_logs_json
       FROM workspaces w
       INNER JOIN users u ON u.id = w.user_id`
    );

    const entries: AdminAuditEntry[] = [];
    for (const r of rows) {
      const parsed = safeJsonParse<AuditLogEntry[]>(r.audit_logs_json, []);
      for (const item of parsed) {
        entries.push({
          logId: item.id,
          userId: r.user_id,
          userFullName: r.full_name,
          userEmail: r.email,
          requestId: item.requestId,
          agentName: item.agentName,
          requestedAction: item.requestedAction,
          decision: item.decision,
          triggeredRule: item.triggeredRule,
          timestamp: item.timestamp,
        });
      }
    }

    entries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return { ok: true, logs: entries.slice(0, 100) };
  }
}
