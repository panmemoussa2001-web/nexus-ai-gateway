import type { SqlDatabase } from './authCore';

function createRandomId(prefix: string): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${uuid.slice(0, 16)}`;
}

export const MF_CATEGORIES = [
  'Graphisme',
  'Programmation',
  'Développement web',
  'Traduction',
  'Rédaction',
  'Marketing digital',
  'Montage vidéo',
  'Assistance virtuelle',
  'Éducation',
  'Conseil',
  'Comptabilité',
  'Photographie',
  'Autres services professionnels',
] as const;

export type MfCategory = (typeof MF_CATEGORIES)[number];

export const MF_PRODUCT_TYPES = [
  'pdf',
  'ebook',
  'course',
  'document',
  'template',
  'resource',
] as const;

export type MfProductType = (typeof MF_PRODUCT_TYPES)[number];

export type MfPaymentProvider = 'paypal' | 'wave' | 'orange_money' | 'wallet';

export interface MfPlatformSettings {
  platformName: string;
  slogan: string;
  creatorName: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  goldColor: string;
  defaultLanguage: string;
  defaultCurrency: string;
  enabledLanguages: string[];
  enabledCurrencies: string[];
  commissionPct: number;
  minWithdrawalFcfa: number;
  supportEmail: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  tosText: string;
  privacyText: string;
  aiEnabled: boolean;
  aiDailyQuota: number;
  aiMonthlyQuota: number;
  paymentPaypalEnabled: boolean;
  paymentWaveEnabled: boolean;
  paymentOrangeMoneyEnabled: boolean;
  emailSenderName: string;
  notificationsEnabled: boolean;
  allowPublicRegistration: boolean;
  updatedAt: string;
}

export interface MfProfile {
  userId: string;
  fullName: string;
  email: string;
  role: 'client' | 'admin';
  status: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  city: string;
  country: string;
  phone: string;
  bio: string;
  avatarData: string;
  isClient: boolean;
  isSeller: boolean;
  isCompany: boolean;
  businessName: string;
  sellerDescription: string;
  skills: string[];
  categories: string[];
  availability: string;
  responseTime: string;
  hourlyRateFcfa: number;
  payoutMethod: string;
  payoutReferenceMasked: string;
  withdrawalPrefs: Record<string, unknown>;
  serviceTerms: string;
  profileVisibility: string;
  themePref: 'dark' | 'light' | 'auto';
  textSize: 'small' | 'normal' | 'large';
  preferredLanguage: string;
  preferredCurrency: string;
  timezone: string;
  notifPrefs: Record<string, boolean>;
  privacyConsents: Record<string, boolean>;
  deletionRequestedAt: string | null;
  updatedAt: string;
}

export interface MfServiceItem {
  id: string;
  sellerUserId: string;
  sellerName: string;
  sellerBusinessName: string;
  sellerCountry: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  priceFcfa: number;
  currency: string;
  deliveryDays: number;
  imageUrl: string;
  conditions: string;
  availabilityStatus: string;
  status: string;
  avgRating: number;
  reviewCount: number;
  isFavorite?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MfMissionItem {
  id: string;
  companyUserId: string;
  companyName: string;
  title: string;
  description: string;
  category: string;
  budgetFcfa: number;
  deadlineDate: string;
  requiredSkills: string[];
  status: string;
  selectedFreelancerId: string | null;
  applicationsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MfMissionApplication {
  id: string;
  missionId: string;
  missionTitle?: string;
  freelancerUserId: string;
  freelancerName?: string;
  coverLetter: string;
  proposedPriceFcfa: number;
  estimatedDays: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface MfDigitalProduct {
  id: string;
  sellerUserId: string;
  sellerName: string;
  title: string;
  description: string;
  productType: string;
  category: string;
  priceFcfa: number;
  imageUrl: string;
  fileName: string;
  fileMime: string;
  hasFile: boolean;
  downloadLimit: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface MfOrderItem {
  id: string;
  orderRef: string;
  buyerUserId: string;
  buyerName: string;
  sellerUserId: string;
  sellerName: string;
  itemType: string;
  itemId: string;
  title: string;
  amountFcfa: number;
  commissionFcfa: number;
  sellerNetFcfa: number;
  paymentProvider: string;
  paymentId: string | null;
  status: string;
  brief: string;
  deliveryNote: string;
  deliveryUrl: string;
  promoCode: string;
  discountFcfa: number;
  hasReview: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface MfWalletSummary {
  userId: string;
  availableFcfa: number;
  pendingFcfa: number;
  totalEarnedFcfa: number;
  totalSpentFcfa: number;
  totalCommissionFcfa: number;
  totalRefundedFcfa: number;
  totalWithdrawnFcfa: number;
  updatedAt: string;
}

export interface MfLedgerEntry {
  id: string;
  userId: string;
  orderId: string | null;
  withdrawalId: string | null;
  entryType: string;
  amountFcfa: number;
  balanceAfterFcfa: number;
  currency: string;
  reference: string;
  description: string;
  createdAt: string;
}

export interface MfWithdrawal {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  method: string;
  amountFcfa: number;
  destinationMasked: string;
  status: string;
  adminNote: string;
  createdAt: string;
  processedAt: string | null;
}

export interface ServiceResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  error?: string;
  code?: string;
  data?: T;
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'service';
}

function maskDestination(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '***';
  if (clean.includes('@')) {
    const [local, domain] = clean.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 3)}****${clean.slice(-2)}`;
}

function sanitizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed.slice(0, 500);
  }
  if (trimmed.startsWith('data:image/')) {
    return trimmed.slice(0, 350_000);
  }
  return '';
}

function makeOrderRef(): string {
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = createRandomId('MF').slice(3, 8).toUpperCase();
  return `MF-${ts}-${rand}`;
}

export class MoneyflowService {
  constructor(private readonly db: SqlDatabase) {}

  async getPlatformSettings(): Promise<MfPlatformSettings> {
    let row = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_platform_settings WHERE id = 1'
    );
    if (!row) {
      await this.db.run(
        `INSERT OR IGNORE INTO mf_platform_settings (id, updated_at) VALUES (1, ?)`,
        [nowIso()]
      );
      row = await this.db.get<Record<string, unknown>>(
        'SELECT * FROM mf_platform_settings WHERE id = 1'
      );
    }
    return {
      platformName: String(row?.platform_name ?? 'MONEYFLOW GLOBAL'),
      slogan: String(row?.slogan ?? 'Your Skills. Your Opportunities. Your Income.'),
      creatorName: String(row?.creator_name ?? 'Adama Watt'),
      logoUrl: String(row?.logo_url ?? '/icon.svg'),
      primaryColor: String(row?.primary_color ?? '#101B35'),
      accentColor: String(row?.accent_color ?? '#16C7B2'),
      goldColor: String(row?.gold_color ?? '#D9AD57'),
      defaultLanguage: String(row?.default_language ?? 'fr'),
      defaultCurrency: String(row?.default_currency ?? 'XOF'),
      enabledLanguages: parseJsonSafe<string[]>(row?.enabled_languages_json, [
        'fr',
        'en',
        'es',
        'ar',
        'pt',
      ]),
      enabledCurrencies: parseJsonSafe<string[]>(row?.enabled_currencies_json, [
        'XOF',
        'EUR',
        'USD',
        'GBP',
      ]),
      commissionPct: Number(row?.commission_pct ?? 10),
      minWithdrawalFcfa: Number(row?.min_withdrawal_fcfa ?? 5000),
      supportEmail: String(row?.support_email ?? 'support@moneyflowglobal.com'),
      maintenanceMode: Number(row?.maintenance_mode ?? 0) === 1,
      maintenanceMessage: String(row?.maintenance_message ?? ''),
      tosText: String(row?.tos_text ?? ''),
      privacyText: String(row?.privacy_text ?? ''),
      aiEnabled: Number(row?.ai_enabled ?? 1) === 1,
      aiDailyQuota: Number(row?.ai_daily_quota ?? 15),
      aiMonthlyQuota: Number(row?.ai_monthly_quota ?? 200),
      paymentPaypalEnabled: Number(row?.payment_paypal_enabled ?? 1) === 1,
      paymentWaveEnabled: Number(row?.payment_wave_enabled ?? 1) === 1,
      paymentOrangeMoneyEnabled: Number(row?.payment_orange_money_enabled ?? 1) === 1,
      emailSenderName: String(row?.email_sender_name ?? 'MONEYFLOW GLOBAL'),
      notificationsEnabled: Number(row?.notifications_enabled ?? 1) === 1,
      allowPublicRegistration: Number(row?.allow_public_registration ?? 1) === 1,
      updatedAt: String(row?.updated_at ?? nowIso()),
    };
  }

  async logAudit(params: {
    actorUserId?: string | null;
    actorEmail?: string;
    actionType: string;
    targetType?: string;
    targetId?: string;
    summary: string;
  }): Promise<void> {
    try {
      await this.db.run(
        `INSERT INTO mf_platform_audit_logs (id, actor_user_id, actor_email, action_type, target_type, target_id, summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          createRandomId('aud'),
          params.actorUserId ?? null,
          params.actorEmail ?? '',
          params.actionType,
          params.targetType ?? '',
          params.targetId ?? '',
          params.summary.slice(0, 500),
          nowIso(),
        ]
      );
    } catch {
      // Never break business flow on audit failure
    }
  }

  async createNotification(params: {
    userId: string;
    category: 'orders' | 'messages' | 'payments' | 'withdrawals' | 'missions' | 'security' | 'account';
    title: string;
    body: string;
    linkPage?: string;
  }): Promise<void> {
    try {
      await this.db.run(
        `INSERT INTO mf_notifications (id, user_id, category, title, body, link_page, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          createRandomId('ntf'),
          params.userId,
          params.category,
          params.title.slice(0, 140),
          params.body.slice(0, 500),
          params.linkPage ?? '',
          nowIso(),
        ]
      );
    } catch {
      // Non-blocking notification insert
    }
  }

  async ensureProfile(userId: string): Promise<MfProfile | null> {
    const user = await this.db.get<Record<string, unknown>>(
      'SELECT id, full_name, email, role, status, email_verified, phone FROM users WHERE id = ?',
      [userId]
    );
    if (!user) return null;

    let row = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_profiles WHERE user_id = ?',
      [userId]
    );
    if (!row) {
      const fullName = String(user.full_name ?? '').trim();
      const parts = fullName.split(/\s+/);
      const firstName = parts[0] ?? '';
      const lastName = parts.slice(1).join(' ');
      await this.db.run(
        `INSERT OR IGNORE INTO mf_profiles (user_id, first_name, last_name, phone, is_client, is_seller, updated_at)
         VALUES (?, ?, ?, ?, 1, 1, ?)`,
        [userId, firstName, lastName, String(user.phone ?? ''), nowIso()]
      );
      row = await this.db.get<Record<string, unknown>>(
        'SELECT * FROM mf_profiles WHERE user_id = ?',
        [userId]
      );
    }
    return {
      userId,
      fullName: String(user.full_name ?? ''),
      email: String(user.email ?? ''),
      role: user.role === 'admin' ? 'admin' : 'client',
      status: String(user.status ?? 'active'),
      emailVerified: Number(user.email_verified ?? 0) === 1,
      firstName: String(row?.first_name ?? ''),
      lastName: String(row?.last_name ?? ''),
      city: String(row?.city ?? ''),
      country: String(row?.country ?? ''),
      phone: String(row?.phone ?? user.phone ?? ''),
      bio: String(row?.bio ?? ''),
      avatarData: String(row?.avatar_data ?? ''),
      isClient: Number(row?.is_client ?? 1) === 1,
      isSeller: Number(row?.is_seller ?? 1) === 1,
      isCompany: Number(row?.is_company ?? 0) === 1,
      businessName: String(row?.business_name ?? ''),
      sellerDescription: String(row?.seller_description ?? ''),
      skills: parseJsonSafe<string[]>(row?.skills_json, []),
      categories: parseJsonSafe<string[]>(row?.categories_json, []),
      availability: String(row?.availability ?? 'available'),
      responseTime: String(row?.response_time ?? '24h'),
      hourlyRateFcfa: Number(row?.hourly_rate_fcfa ?? 0),
      payoutMethod: String(row?.payout_method ?? 'wave'),
      payoutReferenceMasked: String(row?.payout_reference_masked ?? ''),
      withdrawalPrefs: parseJsonSafe<Record<string, unknown>>(row?.withdrawal_prefs_json, {}),
      serviceTerms: String(row?.service_terms ?? ''),
      profileVisibility: String(row?.profile_visibility ?? 'public'),
      themePref:
        row?.theme_pref === 'light' || row?.theme_pref === 'auto' ? row.theme_pref : 'dark',
      textSize:
        row?.text_size === 'small' || row?.text_size === 'large' ? row.text_size : 'normal',
      preferredLanguage: String(row?.preferred_language ?? 'fr'),
      preferredCurrency: String(row?.preferred_currency ?? 'XOF'),
      timezone: String(row?.timezone ?? 'Africa/Dakar'),
      notifPrefs: parseJsonSafe<Record<string, boolean>>(row?.notif_prefs_json, {
        orders: true,
        messages: true,
        payments: true,
        security: true,
        missions: true,
        email: true,
        inApp: true,
      }),
      privacyConsents: parseJsonSafe<Record<string, boolean>>(row?.privacy_consents_json, {
        analytics: false,
        marketing: false,
        publicProfile: true,
      }),
      deletionRequestedAt: row?.deletion_requested_at ? String(row.deletion_requested_at) : null,
      updatedAt: String(row?.updated_at ?? nowIso()),
    };
  }

  async updateProfile(
    userId: string,
    patch: Record<string, unknown>
  ): Promise<ServiceResult<{ profile: MfProfile }>> {
    const existing = await this.ensureProfile(userId);
    if (!existing) return { ok: false, status: 404, error: 'Utilisateur introuvable.' };

    const firstName =
      typeof patch.firstName === 'string' ? patch.firstName.trim().slice(0, 80) : existing.firstName;
    const lastName =
      typeof patch.lastName === 'string' ? patch.lastName.trim().slice(0, 80) : existing.lastName;
    const city = typeof patch.city === 'string' ? patch.city.trim().slice(0, 100) : existing.city;
    const country =
      typeof patch.country === 'string' ? patch.country.trim().slice(0, 80) : existing.country;
    const phone =
      typeof patch.phone === 'string' ? patch.phone.trim().slice(0, 32) : existing.phone;
    const bio = typeof patch.bio === 'string' ? patch.bio.trim().slice(0, 1500) : existing.bio;
    const avatarData =
      typeof patch.avatarData === 'string'
        ? patch.avatarData.startsWith('data:image/')
          ? patch.avatarData.slice(0, 350_000)
          : ''
        : existing.avatarData;
    const isClient = typeof patch.isClient === 'boolean' ? patch.isClient : existing.isClient;
    const isSeller = typeof patch.isSeller === 'boolean' ? patch.isSeller : existing.isSeller;
    const isCompany = typeof patch.isCompany === 'boolean' ? patch.isCompany : existing.isCompany;
    const businessName =
      typeof patch.businessName === 'string'
        ? patch.businessName.trim().slice(0, 120)
        : existing.businessName;
    const sellerDescription =
      typeof patch.sellerDescription === 'string'
        ? patch.sellerDescription.trim().slice(0, 2000)
        : existing.sellerDescription;
    const skills = Array.isArray(patch.skills)
      ? patch.skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 30)
      : existing.skills;
    const categories = Array.isArray(patch.categories)
      ? patch.categories.map((s) => String(s).trim()).filter(Boolean).slice(0, 13)
      : existing.categories;
    const availability =
      typeof patch.availability === 'string' &&
      ['available', 'busy', 'away'].includes(patch.availability)
        ? patch.availability
        : existing.availability;
    const responseTime =
      typeof patch.responseTime === 'string'
        ? patch.responseTime.trim().slice(0, 40)
        : existing.responseTime;
    const hourlyRateFcfa =
      typeof patch.hourlyRateFcfa === 'number' && Number.isFinite(patch.hourlyRateFcfa)
        ? Math.max(0, Math.round(patch.hourlyRateFcfa))
        : existing.hourlyRateFcfa;
    const payoutMethod =
      typeof patch.payoutMethod === 'string' &&
      ['wave', 'orange_money', 'paypal'].includes(patch.payoutMethod)
        ? patch.payoutMethod
        : existing.payoutMethod;
    const payoutReferenceMasked =
      typeof patch.payoutReference === 'string' && patch.payoutReference.trim()
        ? maskDestination(patch.payoutReference)
        : existing.payoutReferenceMasked;
    const withdrawalPrefs =
      patch.withdrawalPrefs && typeof patch.withdrawalPrefs === 'object'
        ? (patch.withdrawalPrefs as Record<string, unknown>)
        : existing.withdrawalPrefs;
    const serviceTerms =
      typeof patch.serviceTerms === 'string'
        ? patch.serviceTerms.trim().slice(0, 2000)
        : existing.serviceTerms;
    const profileVisibility =
      typeof patch.profileVisibility === 'string' &&
      ['public', 'clients_only', 'private'].includes(patch.profileVisibility)
        ? patch.profileVisibility
        : existing.profileVisibility;
    const themePref =
      patch.themePref === 'light' || patch.themePref === 'dark' || patch.themePref === 'auto'
        ? patch.themePref
        : existing.themePref;
    const textSize =
      patch.textSize === 'small' || patch.textSize === 'normal' || patch.textSize === 'large'
        ? patch.textSize
        : existing.textSize;
    const preferredLanguage =
      typeof patch.preferredLanguage === 'string'
        ? patch.preferredLanguage.trim().slice(0, 8)
        : existing.preferredLanguage;
    const preferredCurrency =
      typeof patch.preferredCurrency === 'string' &&
      ['XOF', 'EUR', 'USD', 'GBP'].includes(patch.preferredCurrency)
        ? patch.preferredCurrency
        : existing.preferredCurrency;
    const timezone =
      typeof patch.timezone === 'string'
        ? patch.timezone.trim().slice(0, 64)
        : existing.timezone;
    const notifPrefs =
      patch.notifPrefs && typeof patch.notifPrefs === 'object'
        ? (patch.notifPrefs as Record<string, boolean>)
        : existing.notifPrefs;
    const privacyConsents =
      patch.privacyConsents && typeof patch.privacyConsents === 'object'
        ? (patch.privacyConsents as Record<string, boolean>)
        : existing.privacyConsents;

    await this.db.run(
      `UPDATE mf_profiles SET
        first_name = ?, last_name = ?, city = ?, country = ?, phone = ?, bio = ?, avatar_data = ?,
        is_client = ?, is_seller = ?, is_company = ?, business_name = ?, seller_description = ?,
        skills_json = ?, categories_json = ?, availability = ?, response_time = ?, hourly_rate_fcfa = ?,
        payout_method = ?, payout_reference_masked = ?, withdrawal_prefs_json = ?, service_terms = ?,
        profile_visibility = ?, theme_pref = ?, text_size = ?, preferred_language = ?,
        preferred_currency = ?, timezone = ?, notif_prefs_json = ?, privacy_consents_json = ?, updated_at = ?
       WHERE user_id = ?`,
      [
        firstName,
        lastName,
        city,
        country,
        phone,
        bio,
        avatarData,
        isClient ? 1 : 0,
        isSeller ? 1 : 0,
        isCompany ? 1 : 0,
        businessName,
        sellerDescription,
        JSON.stringify(skills),
        JSON.stringify(categories),
        availability,
        responseTime,
        hourlyRateFcfa,
        payoutMethod,
        payoutReferenceMasked,
        JSON.stringify(withdrawalPrefs),
        serviceTerms,
        profileVisibility,
        themePref,
        textSize,
        preferredLanguage,
        preferredCurrency,
        timezone,
        JSON.stringify(notifPrefs),
        JSON.stringify(privacyConsents),
        nowIso(),
        userId,
      ]
    );

    const combinedName = `${firstName} ${lastName}`.trim();
    if (combinedName) {
      await this.db.run('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?', [
        combinedName,
        nowIso(),
        userId,
      ]);
    }

    const updated = await this.ensureProfile(userId);
    return { ok: true, status: 200, data: { profile: updated! } };
  }

  async ensureWallet(userId: string): Promise<MfWalletSummary> {
    let row = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_wallet_accounts WHERE user_id = ?',
      [userId]
    );
    if (!row) {
      await this.db.run(
        `INSERT OR IGNORE INTO mf_wallet_accounts (user_id, updated_at) VALUES (?, ?)`,
        [userId, nowIso()]
      );
      row = await this.db.get<Record<string, unknown>>(
        'SELECT * FROM mf_wallet_accounts WHERE user_id = ?',
        [userId]
      );
    }
    return {
      userId,
      availableFcfa: Number(row?.available_fcfa ?? 0),
      pendingFcfa: Number(row?.pending_fcfa ?? 0),
      totalEarnedFcfa: Number(row?.total_earned_fcfa ?? 0),
      totalSpentFcfa: Number(row?.total_spent_fcfa ?? 0),
      totalCommissionFcfa: Number(row?.total_commission_fcfa ?? 0),
      totalRefundedFcfa: Number(row?.total_refunded_fcfa ?? 0),
      totalWithdrawnFcfa: Number(row?.total_withdrawn_fcfa ?? 0),
      updatedAt: String(row?.updated_at ?? nowIso()),
    };
  }

  async getWalletWithLedger(userId: string): Promise<{
    wallet: MfWalletSummary;
    ledger: MfLedgerEntry[];
    withdrawals: MfWithdrawal[];
  }> {
    const wallet = await this.ensureWallet(userId);
    const ledgerRows = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM mf_wallet_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
      [userId]
    );
    const withdrawalRows = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM mf_withdrawals WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [userId]
    );
    return {
      wallet,
      ledger: ledgerRows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        orderId: r.order_id ? String(r.order_id) : null,
        withdrawalId: r.withdrawal_id ? String(r.withdrawal_id) : null,
        entryType: String(r.entry_type),
        amountFcfa: Number(r.amount_fcfa),
        balanceAfterFcfa: Number(r.balance_after_fcfa),
        currency: String(r.currency ?? 'XOF'),
        reference: String(r.reference ?? ''),
        description: String(r.description ?? ''),
        createdAt: String(r.created_at),
      })),
      withdrawals: withdrawalRows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        method: String(r.method),
        amountFcfa: Number(r.amount_fcfa),
        destinationMasked: String(r.destination_masked),
        status: String(r.status),
        adminNote: String(r.admin_note ?? ''),
        createdAt: String(r.created_at),
        processedAt: r.processed_at ? String(r.processed_at) : null,
      })),
    };
  }

  // ==================== DASHBOARDS (REAL DB DATA ONLY) ====================

  async getClientDashboard(userId: string): Promise<Record<string, unknown>> {
    const profile = await this.ensureProfile(userId);
    const wallet = await this.ensureWallet(userId);
    const counts = await this.db.get<Record<string, unknown>>(
      `SELECT
        SUM(CASE WHEN status = 'in_progress' OR status = 'delivered' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END) AS pending,
        COALESCE(SUM(CASE WHEN status IN ('in_progress','delivered','completed') THEN amount_fcfa ELSE 0 END), 0) AS total_spent
       FROM mf_orders WHERE buyer_user_id = ?`,
      [userId]
    );
    const favoritesCount = await this.db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM mf_favorites WHERE user_id = ?',
      [userId]
    );
    const unreadNotifs = await this.db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM mf_notifications WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    const recentOrders = await this.listOrdersForUser(userId, 'buyer');
    const recentNotifs = await this.listNotifications(userId, 5);
    const recommendedServices = await this.listServices({ status: 'active', limit: 4 });
    return {
      profile,
      wallet,
      summary: {
        ordersInProgress: Number(counts?.in_progress ?? 0),
        ordersCompleted: Number(counts?.completed ?? 0),
        ordersPending: Number(counts?.pending ?? 0),
        totalSpentFcfa: Number(counts?.total_spent ?? 0),
        favoritesCount: Number(favoritesCount?.cnt ?? 0),
        unreadNotifications: Number(unreadNotifs?.cnt ?? 0),
      },
      recentOrders: recentOrders.slice(0, 6),
      recentNotifications: recentNotifs,
      recommendedServices,
    };
  }

  async getSellerDashboard(userId: string): Promise<Record<string, unknown>> {
    const profile = await this.ensureProfile(userId);
    const wallet = await this.ensureWallet(userId);
    const orderStats = await this.db.get<Record<string, unknown>>(
      `SELECT
        SUM(CASE WHEN status = 'in_progress' OR status = 'delivered' THEN 1 ELSE 0 END) AS active_orders,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_orders,
        COUNT(DISTINCT buyer_user_id) AS clients_count,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN seller_net_fcfa ELSE 0 END), 0) AS completed_revenue
       FROM mf_orders WHERE seller_user_id = ?`,
      [userId]
    );
    const servicesCount = await this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mf_services WHERE seller_user_id = ? AND status != 'archived'`,
      [userId]
    );
    const reviewsStats = await this.db.get<{ avg_rating: number; cnt: number }>(
      'SELECT COALESCE(AVG(rating), 0) AS avg_rating, COUNT(*) AS cnt FROM mf_reviews WHERE target_user_id = ?',
      [userId]
    );
    const sellerOrders = await this.listOrdersForUser(userId, 'seller');
    const appsCount = await this.db.get<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM mf_mission_applications WHERE freelancer_user_id = ?',
      [userId]
    );
    return {
      profile,
      wallet,
      summary: {
        totalRevenueFcfa: Number(orderStats?.completed_revenue ?? 0),
        availableBalanceFcfa: wallet.availableFcfa,
        pendingRevenueFcfa: wallet.pendingFcfa,
        activeOrders: Number(orderStats?.active_orders ?? 0),
        completedOrders: Number(orderStats?.completed_orders ?? 0),
        publishedServices: Number(servicesCount?.cnt ?? 0),
        clientsCount: Number(orderStats?.clients_count ?? 0),
        avgRating: Number((reviewsStats?.avg_rating ?? 0).toFixed(2)),
        reviewsCount: Number(reviewsStats?.cnt ?? 0),
        applicationsCount: Number(appsCount?.cnt ?? 0),
      },
      recentOrders: sellerOrders.slice(0, 8),
    };
  }

  // ==================== MARKETPLACE SERVICES ====================

  async listServices(filters: {
    search?: string;
    category?: string;
    minPrice?: number;
    maxPrice?: number;
    sort?: string;
    sellerUserId?: string;
    status?: string;
    viewerUserId?: string;
    limit?: number;
  }): Promise<MfServiceItem[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.sellerUserId) {
      clauses.push('s.seller_user_id = ?');
      params.push(filters.sellerUserId);
    } else {
      clauses.push(`s.status = ?`);
      params.push(filters.status || 'active');
    }
    if (filters.category && filters.category !== 'all') {
      clauses.push('s.category = ?');
      params.push(filters.category);
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(s.title) LIKE ? OR LOWER(s.description) LIKE ? OR LOWER(s.category) LIKE ?)');
      params.push(q, q, q);
    }
    if (typeof filters.minPrice === 'number' && Number.isFinite(filters.minPrice)) {
      clauses.push('s.price_fcfa >= ?');
      params.push(Math.max(0, filters.minPrice));
    }
    if (typeof filters.maxPrice === 'number' && Number.isFinite(filters.maxPrice) && filters.maxPrice > 0) {
      clauses.push('s.price_fcfa <= ?');
      params.push(filters.maxPrice);
    }

    let orderBy = 's.created_at DESC';
    if (filters.sort === 'price_asc') orderBy = 's.price_fcfa ASC';
    else if (filters.sort === 'price_desc') orderBy = 's.price_fcfa DESC';
    else if (filters.sort === 'delivery') orderBy = 's.delivery_days ASC';
    else if (filters.sort === 'rating') orderBy = 'avg_rating DESC, review_count DESC';

    const limit = Math.min(Math.max(filters.limit ?? 60, 1), 100);
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT
        s.*,
        u.full_name AS seller_name,
        COALESCE(p.business_name, '') AS seller_business_name,
        COALESCE(p.country, '') AS seller_country,
        COALESCE((SELECT AVG(r.rating) FROM mf_reviews r WHERE r.service_id = s.id), 0) AS avg_rating,
        (SELECT COUNT(*) FROM mf_reviews r WHERE r.service_id = s.id) AS review_count
       FROM mf_services s
       LEFT JOIN users u ON u.id = s.seller_user_id
       LEFT JOIN mf_profiles p ON p.user_id = s.seller_user_id
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ?`,
      [...params, limit]
    );

    const favSet = new Set<string>();
    if (filters.viewerUserId) {
      const favRows = await this.db.all<{ item_id: string }>(
        `SELECT item_id FROM mf_favorites WHERE user_id = ? AND item_type = 'service'`,
        [filters.viewerUserId]
      );
      for (const f of favRows) favSet.add(f.item_id);
    }

    return rows.map((r) => ({
      id: String(r.id),
      sellerUserId: String(r.seller_user_id),
      sellerName: String(r.seller_name ?? 'Prestataire'),
      sellerBusinessName: String(r.seller_business_name ?? ''),
      sellerCountry: String(r.seller_country ?? ''),
      title: String(r.title),
      slug: String(r.slug),
      description: String(r.description),
      category: String(r.category),
      priceFcfa: Number(r.price_fcfa),
      currency: String(r.currency ?? 'XOF'),
      deliveryDays: Number(r.delivery_days),
      imageUrl: String(r.image_url ?? ''),
      conditions: String(r.conditions ?? ''),
      availabilityStatus: String(r.availability_status ?? 'available'),
      status: String(r.status),
      avgRating: Number(Number(r.avg_rating ?? 0).toFixed(2)),
      reviewCount: Number(r.review_count ?? 0),
      isFavorite: favSet.has(String(r.id)),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createService(
    sellerUserId: string,
    input: Record<string, unknown>
  ): Promise<ServiceResult<{ service: MfServiceItem }>> {
    const title = String(input.title ?? '').trim().slice(0, 140);
    const description = String(input.description ?? '').trim().slice(0, 4000);
    const category = String(input.category ?? '').trim();
    const priceFcfa = Math.round(Number(input.priceFcfa ?? 0));
    const deliveryDays = Math.min(Math.max(Math.round(Number(input.deliveryDays ?? 3)), 1), 180);
    const imageUrl = sanitizeUrl(String(input.imageUrl ?? ''));
    const conditions = String(input.conditions ?? '').trim().slice(0, 1500);

    if (title.length < 4) {
      return { ok: false, status: 400, error: 'Le titre doit contenir au moins 4 caractères.' };
    }
    if (description.length < 15) {
      return {
        ok: false,
        status: 400,
        error: 'La description doit contenir au moins 15 caractères.',
      };
    }
    if (!MF_CATEGORIES.includes(category as MfCategory)) {
      return { ok: false, status: 400, error: 'Catégorie invalide.' };
    }
    if (!Number.isFinite(priceFcfa) || priceFcfa < 500) {
      return { ok: false, status: 400, error: 'Le prix minimum est de 500 FCFA.' };
    }

    const id = createRandomId('srv');
    const now = nowIso();
    await this.db.run(
      `INSERT INTO mf_services (id, seller_user_id, title, slug, description, category, price_fcfa, currency, delivery_days, image_url, conditions, availability_status, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'XOF', ?, ?, ?, 'available', 'active', ?, ?)`,
      [id, sellerUserId, title, `${slugify(title)}-${id.slice(-4)}`, description, category, priceFcfa, deliveryDays, imageUrl, conditions, now, now]
    );
    await this.logAudit({
      actorUserId: sellerUserId,
      actionType: 'SERVICE_CREATED',
      targetType: 'service',
      targetId: id,
      summary: `Service publié : ${title} (${priceFcfa} FCFA)`,
    });
    const [service] = await this.listServices({ sellerUserId, limit: 100 });
    const created = (await this.listServices({ sellerUserId, limit: 100 })).find((s) => s.id === id) || service;
    return { ok: true, status: 201, data: { service: created } };
  }

  async updateService(
    actorUserId: string,
    actorRole: string,
    serviceId: string,
    patch: Record<string, unknown>
  ): Promise<ServiceResult> {
    const existing = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_services WHERE id = ?',
      [serviceId]
    );
    if (!existing) return { ok: false, status: 404, error: 'Service introuvable.' };
    if (existing.seller_user_id !== actorUserId && actorRole !== 'admin') {
      return { ok: false, status: 403, error: 'Accès refusé à ce service.' };
    }

    const title =
      typeof patch.title === 'string' && patch.title.trim().length >= 4
        ? patch.title.trim().slice(0, 140)
        : String(existing.title);
    const description =
      typeof patch.description === 'string' && patch.description.trim().length >= 10
        ? patch.description.trim().slice(0, 4000)
        : String(existing.description);
    const category =
      typeof patch.category === 'string' && MF_CATEGORIES.includes(patch.category as MfCategory)
        ? patch.category
        : String(existing.category);
    const priceFcfa =
      patch.priceFcfa !== undefined && Number.isFinite(Number(patch.priceFcfa))
        ? Math.max(500, Math.round(Number(patch.priceFcfa)))
        : Number(existing.price_fcfa);
    const deliveryDays =
      patch.deliveryDays !== undefined && Number.isFinite(Number(patch.deliveryDays))
        ? Math.min(Math.max(Math.round(Number(patch.deliveryDays)), 1), 180)
        : Number(existing.delivery_days);
    const status =
      typeof patch.status === 'string' && ['active', 'paused', 'draft', 'archived'].includes(patch.status)
        ? patch.status
        : String(existing.status);
    const conditions =
      typeof patch.conditions === 'string'
        ? patch.conditions.trim().slice(0, 1500)
        : String(existing.conditions ?? '');
    const imageUrl =
      typeof patch.imageUrl === 'string'
        ? sanitizeUrl(patch.imageUrl)
        : String(existing.image_url ?? '');

    await this.db.run(
      `UPDATE mf_services SET title = ?, description = ?, category = ?, price_fcfa = ?, delivery_days = ?, status = ?, conditions = ?, image_url = ?, updated_at = ? WHERE id = ?`,
      [title, description, category, priceFcfa, deliveryDays, status, conditions, imageUrl, nowIso(), serviceId]
    );
    return { ok: true, status: 200, data: { updated: true } };
  }

  async toggleFavorite(
    userId: string,
    itemType: 'service' | 'product' | 'freelancer',
    itemId: string
  ): Promise<{ isFavorite: boolean }> {
    const existing = await this.db.get(
      'SELECT item_id FROM mf_favorites WHERE user_id = ? AND item_type = ? AND item_id = ?',
      [userId, itemType, itemId]
    );
    if (existing) {
      await this.db.run(
        'DELETE FROM mf_favorites WHERE user_id = ? AND item_type = ? AND item_id = ?',
        [userId, itemType, itemId]
      );
      return { isFavorite: false };
    }
    await this.db.run(
      'INSERT INTO mf_favorites (user_id, item_type, item_id, created_at) VALUES (?, ?, ?, ?)',
      [userId, itemType, itemId, nowIso()]
    );
    return { isFavorite: true };
  }

  async listFavorites(userId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      `SELECT f.item_type, f.item_id, f.created_at,
        COALESCE(s.title, p.title, u.full_name, '') AS title,
        COALESCE(s.category, p.category, '') AS category,
        COALESCE(s.price_fcfa, p.price_fcfa, 0) AS price_fcfa
       FROM mf_favorites f
       LEFT JOIN mf_services s ON f.item_type = 'service' AND s.id = f.item_id
       LEFT JOIN mf_digital_products p ON f.item_type = 'product' AND p.id = f.item_id
       LEFT JOIN users u ON f.item_type = 'freelancer' AND u.id = f.item_id
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`,
      [userId]
    );
  }

  async listFreelancers(filters: { search?: string; category?: string }): Promise<Array<Record<string, unknown>>> {
    const params: unknown[] = [];
    const clauses: string[] = [`p.is_seller = 1`, `p.profile_visibility = 'public'`, `u.status = 'active'`];
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(u.full_name) LIKE ? OR LOWER(p.business_name) LIKE ? OR LOWER(p.skills_json) LIKE ? OR LOWER(p.seller_description) LIKE ?)');
      params.push(q, q, q, q);
    }
    if (filters.category && filters.category !== 'all') {
      clauses.push('p.categories_json LIKE ?');
      params.push(`%${filters.category}%`);
    }
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT u.id, u.full_name, p.business_name, p.country, p.city, p.seller_description, p.skills_json, p.categories_json, p.availability, p.response_time, p.hourly_rate_fcfa,
        (SELECT COUNT(*) FROM mf_services s WHERE s.seller_user_id = u.id AND s.status = 'active') AS services_count,
        COALESCE((SELECT AVG(r.rating) FROM mf_reviews r WHERE r.target_user_id = u.id), 0) AS avg_rating,
        (SELECT COUNT(*) FROM mf_reviews r WHERE r.target_user_id = u.id) AS review_count
       FROM users u
       INNER JOIN mf_profiles p ON p.user_id = u.id
       WHERE ${clauses.join(' AND ')}
       ORDER BY services_count DESC, avg_rating DESC
       LIMIT 60`,
      params
    );
    return rows.map((r) => ({
      userId: String(r.id),
      fullName: String(r.full_name),
      businessName: String(r.business_name ?? ''),
      country: String(r.country ?? ''),
      city: String(r.city ?? ''),
      sellerDescription: String(r.seller_description ?? ''),
      skills: parseJsonSafe<string[]>(r.skills_json, []),
      categories: parseJsonSafe<string[]>(r.categories_json, []),
      availability: String(r.availability ?? 'available'),
      responseTime: String(r.response_time ?? '24h'),
      hourlyRateFcfa: Number(r.hourly_rate_fcfa ?? 0),
      servicesCount: Number(r.services_count ?? 0),
      avgRating: Number(Number(r.avg_rating ?? 0).toFixed(2)),
      reviewCount: Number(r.review_count ?? 0),
    }));
  }

  // ==================== ORDERS & ESCROW LEDGER ====================

  async createOrder(
    buyerUserId: string,
    input: {
      serviceId: string;
      brief?: string;
      paymentProvider: MfPaymentProvider;
      promoCode?: string;
    }
  ): Promise<ServiceResult<{ order: MfOrderItem }>> {
    const service = await this.db.get<Record<string, unknown>>(
      `SELECT * FROM mf_services WHERE id = ? AND status = 'active'`,
      [input.serviceId]
    );
    if (!service) return { ok: false, status: 404, error: 'Service introuvable ou inactif.' };
    if (service.seller_user_id === buyerUserId) {
      return { ok: false, status: 400, error: 'Vous ne pouvez pas commander votre propre service.' };
    }

    const settings = await this.getPlatformSettings();
    let baseAmount = Number(service.price_fcfa);
    let discountFcfa = 0;
    let appliedPromo = '';

    if (input.promoCode && input.promoCode.trim()) {
      const code = input.promoCode.trim().toUpperCase();
      const promo = await this.db.get<Record<string, unknown>>(
        `SELECT * FROM mf_promotions WHERE code = ? AND seller_user_id = ? AND is_active = 1 AND used_count < max_uses`,
        [code, service.seller_user_id]
      );
      if (promo) {
        const notExpired = !promo.expires_at || String(promo.expires_at) > nowIso();
        const matchesService = !promo.service_id || promo.service_id === service.id;
        if (notExpired && matchesService) {
          discountFcfa = Math.floor((baseAmount * Number(promo.discount_pct)) / 100);
          appliedPromo = code;
          await this.db.run(
            'UPDATE mf_promotions SET used_count = used_count + 1 WHERE id = ?',
            [promo.id]
          );
        }
      }
    }

    const finalAmount = Math.max(0, baseAmount - discountFcfa);
    const commissionFcfa = Math.round((finalAmount * settings.commissionPct) / 100);
    const sellerNetFcfa = Math.max(0, finalAmount - commissionFcfa);
    const orderId = createRandomId('ord');
    const orderRef = makeOrderRef();
    const now = nowIso();
    let status = 'pending_payment';

    if (input.paymentProvider === 'wallet') {
      await this.ensureWallet(buyerUserId);
      const debitRes = await this.db.run(
        `UPDATE mf_wallet_accounts
         SET available_fcfa = available_fcfa - ?, total_spent_fcfa = total_spent_fcfa + ?, updated_at = ?
         WHERE user_id = ? AND available_fcfa >= ?`,
        [finalAmount, finalAmount, now, buyerUserId, finalAmount]
      );
      if (debitRes.changes === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Solde portefeuille insuffisant. Veuillez choisir PayPal, Wave ou Orange Money.',
          code: 'INSUFFICIENT_WALLET_BALANCE',
        };
      }
      const buyerWallet = await this.ensureWallet(buyerUserId);
      await this.db.run(
        `INSERT INTO mf_wallet_ledger (id, user_id, order_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
         VALUES (?, ?, ?, 'expense', ?, ?, 'XOF', ?, ?, ?)`,
        [
          createRandomId('led'),
          buyerUserId,
          orderId,
          -finalAmount,
          buyerWallet.availableFcfa,
          orderRef,
          `Paiement commande : ${String(service.title)}`,
          now,
        ]
      );

      await this.ensureWallet(String(service.seller_user_id));
      await this.db.run(
        `UPDATE mf_wallet_accounts SET pending_fcfa = pending_fcfa + ?, updated_at = ? WHERE user_id = ?`,
        [sellerNetFcfa, now, service.seller_user_id]
      );
      const sellerWallet = await this.ensureWallet(String(service.seller_user_id));
      await this.db.run(
        `INSERT INTO mf_wallet_ledger (id, user_id, order_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
         VALUES (?, ?, ?, 'pending_credit', ?, ?, 'XOF', ?, ?, ?)`,
        [
          createRandomId('led'),
          String(service.seller_user_id),
          orderId,
          sellerNetFcfa,
          sellerWallet.availableFcfa,
          orderRef,
          `Revenu en attente (net après ${settings.commissionPct}% commission) : ${String(service.title)}`,
          now,
        ]
      );
      status = 'in_progress';
    }

    await this.db.run(
      `INSERT INTO mf_orders (id, order_ref, buyer_user_id, seller_user_id, item_type, item_id, title, amount_fcfa, commission_fcfa, seller_net_fcfa, payment_provider, status, brief, promo_code, discount_fcfa, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'service', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        orderRef,
        buyerUserId,
        String(service.seller_user_id),
        String(service.id),
        String(service.title),
        finalAmount,
        commissionFcfa,
        sellerNetFcfa,
        input.paymentProvider,
        status,
        String(input.brief ?? '').trim().slice(0, 2000),
        appliedPromo,
        discountFcfa,
        now,
        now,
      ]
    );

    await this.createNotification({
      userId: String(service.seller_user_id),
      category: 'orders',
      title: `Nouvelle commande : ${orderRef}`,
      body:
        status === 'in_progress'
          ? `Commande payée pour « ${String(service.title)} ».`
          : `Commande créée en attente de paiement (${input.paymentProvider}) pour « ${String(service.title)} ».`,
      linkPage: 'seller-orders',
    });
    await this.logAudit({
      actorUserId: buyerUserId,
      actionType: 'ORDER_CREATED',
      targetType: 'order',
      targetId: orderId,
      summary: `Commande ${orderRef} (${finalAmount} FCFA, ${input.paymentProvider}, ${status})`,
    });

    const orders = await this.listOrdersForUser(buyerUserId, 'buyer');
    const created = orders.find((o) => o.id === orderId)!;
    return { ok: true, status: 201, data: { order: created } };
  }

  async listOrdersForUser(
    userId: string,
    side: 'buyer' | 'seller' | 'all' = 'all'
  ): Promise<MfOrderItem[]> {
    let where = '(o.buyer_user_id = ? OR o.seller_user_id = ?)';
    let params: unknown[] = [userId, userId];
    if (side === 'buyer') {
      where = 'o.buyer_user_id = ?';
      params = [userId];
    } else if (side === 'seller') {
      where = 'o.seller_user_id = ?';
      params = [userId];
    }
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT o.*,
        ub.full_name AS buyer_name,
        us.full_name AS seller_name,
        (SELECT COUNT(*) FROM mf_reviews r WHERE r.order_id = o.id) AS review_cnt
       FROM mf_orders o
       LEFT JOIN users ub ON ub.id = o.buyer_user_id
       LEFT JOIN users us ON us.id = o.seller_user_id
       WHERE ${where}
       ORDER BY o.created_at DESC
       LIMIT 100`,
      params
    );
    return rows.map((r) => ({
      id: String(r.id),
      orderRef: String(r.order_ref),
      buyerUserId: String(r.buyer_user_id),
      buyerName: String(r.buyer_name ?? 'Client'),
      sellerUserId: String(r.seller_user_id),
      sellerName: String(r.seller_name ?? 'Vendeur'),
      itemType: String(r.item_type),
      itemId: String(r.item_id),
      title: String(r.title),
      amountFcfa: Number(r.amount_fcfa),
      commissionFcfa: Number(r.commission_fcfa),
      sellerNetFcfa: Number(r.seller_net_fcfa),
      paymentProvider: String(r.payment_provider),
      paymentId: r.payment_id ? String(r.payment_id) : null,
      status: String(r.status),
      brief: String(r.brief ?? ''),
      deliveryNote: String(r.delivery_note ?? ''),
      deliveryUrl: String(r.delivery_url ?? ''),
      promoCode: String(r.promo_code ?? ''),
      discountFcfa: Number(r.discount_fcfa ?? 0),
      hasReview: Number(r.review_cnt ?? 0) > 0,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
    }));
  }

  async deliverOrder(
    sellerUserId: string,
    orderId: string,
    deliveryNote: string,
    deliveryUrl = ''
  ): Promise<ServiceResult> {
    const order = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_orders WHERE id = ?',
      [orderId]
    );
    if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
    if (order.seller_user_id !== sellerUserId) {
      return { ok: false, status: 403, error: 'Seul le vendeur peut livrer cette commande.' };
    }
    if (order.status !== 'in_progress') {
      return { ok: false, status: 400, error: 'Cette commande ne peut pas être livrée dans son état actuel.' };
    }
    await this.db.run(
      `UPDATE mf_orders SET status = 'delivered', delivery_note = ?, delivery_url = ?, updated_at = ? WHERE id = ?`,
      [deliveryNote.trim().slice(0, 3000), sanitizeUrl(deliveryUrl), nowIso(), orderId]
    );
    await this.createNotification({
      userId: String(order.buyer_user_id),
      category: 'orders',
      title: `Commande livrée : ${String(order.order_ref)}`,
      body: `Le vendeur a livré « ${String(order.title)} ». Veuillez vérifier et valider.`,
      linkPage: 'client-orders',
    });
    return { ok: true, status: 200, data: { status: 'delivered' } };
  }

  async completeOrder(
    actorUserId: string,
    actorRole: string,
    orderId: string
  ): Promise<ServiceResult> {
    const order = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_orders WHERE id = ?',
      [orderId]
    );
    if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
    if (order.buyer_user_id !== actorUserId && actorRole !== 'admin') {
      return { ok: false, status: 403, error: 'Seul le client (ou un administrateur) peut valider la livraison.' };
    }
    if (order.status !== 'delivered') {
      return { ok: false, status: 400, error: 'La commande doit être livrée avant validation.' };
    }

    const now = nowIso();
    const cas = await this.db.run(
      `UPDATE mf_orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ? AND status = 'delivered'`,
      [now, now, orderId]
    );
    if (cas.changes === 0) {
      return { ok: false, status: 409, error: 'Commande déjà validée.' };
    }

    const sellerId = String(order.seller_user_id);
    const sellerNet = Number(order.seller_net_fcfa);
    const commission = Number(order.commission_fcfa);
    await this.ensureWallet(sellerId);
    await this.db.run(
      `UPDATE mf_wallet_accounts
       SET pending_fcfa = CASE WHEN pending_fcfa >= ? THEN pending_fcfa - ? ELSE 0 END,
           available_fcfa = available_fcfa + ?,
           total_earned_fcfa = total_earned_fcfa + ?,
           total_commission_fcfa = total_commission_fcfa + ?,
           updated_at = ?
       WHERE user_id = ?`,
      [sellerNet, sellerNet, sellerNet, sellerNet, commission, now, sellerId]
    );
    const walletAfter = await this.ensureWallet(sellerId);
    await this.db.run(
      `INSERT INTO mf_wallet_ledger (id, user_id, order_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
       VALUES (?, ?, ?, 'pending_release', ?, ?, 'XOF', ?, ?, ?)`,
      [
        createRandomId('led'),
        sellerId,
        orderId,
        sellerNet,
        walletAfter.availableFcfa,
        String(order.order_ref),
        `Libération revenu commande validée : ${String(order.title)}`,
        now,
      ]
    );
    if (order.item_type === 'mission') {
      await this.db.run(`UPDATE mf_missions SET status = 'completed', updated_at = ? WHERE id = ?`, [
        now,
        order.item_id,
      ]);
    }
    await this.createNotification({
      userId: sellerId,
      category: 'payments',
      title: `Revenu libéré : ${sellerNet.toLocaleString('fr-FR')} FCFA`,
      body: `Commande ${String(order.order_ref)} validée par le client. Commission plateforme : ${commission.toLocaleString('fr-FR')} FCFA.`,
      linkPage: 'seller-wallet',
    });
    return { ok: true, status: 200, data: { status: 'completed', sellerNetFcfa: sellerNet } };
  }

  async cancelOrder(
    actorUserId: string,
    actorRole: string,
    orderId: string
  ): Promise<ServiceResult> {
    const order = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_orders WHERE id = ?',
      [orderId]
    );
    if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
    const isParty = order.buyer_user_id === actorUserId || order.seller_user_id === actorUserId;
    if (!isParty && actorRole !== 'admin') {
      return { ok: false, status: 403, error: 'Accès refusé.' };
    }
    if (order.status !== 'pending_payment' && actorRole !== 'admin') {
      return {
        ok: false,
        status: 400,
        error: 'Seules les commandes en attente de paiement peuvent être annulées directement. Ouvrez une réclamation pour une commande payée.',
      };
    }
    const now = nowIso();
    const prevStatus = String(order.status);
    await this.db.run(`UPDATE mf_orders SET status = 'cancelled', updated_at = ? WHERE id = ?`, [
      now,
      orderId,
    ]);
    // Refund wallet balance if admin cancels an in_progress/delivered wallet order
    if (
      actorRole === 'admin' &&
      (prevStatus === 'in_progress' || prevStatus === 'delivered') &&
      order.payment_provider === 'wallet'
    ) {
      const buyerId = String(order.buyer_user_id);
      const sellerId = String(order.seller_user_id);
      const amount = Number(order.amount_fcfa);
      const sellerNet = Number(order.seller_net_fcfa);
      await this.ensureWallet(buyerId);
      await this.db.run(
        `UPDATE mf_wallet_accounts SET available_fcfa = available_fcfa + ?, total_refunded_fcfa = total_refunded_fcfa + ?, updated_at = ? WHERE user_id = ?`,
        [amount, amount, now, buyerId]
      );
      const bWallet = await this.ensureWallet(buyerId);
      await this.db.run(
        `INSERT INTO mf_wallet_ledger (id, user_id, order_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
         VALUES (?, ?, ?, 'refund', ?, ?, 'XOF', ?, ?, ?)`,
        [createRandomId('led'), buyerId, orderId, amount, bWallet.availableFcfa, String(order.order_ref), 'Remboursement commande annulée', now]
      );
      await this.db.run(
        `UPDATE mf_wallet_accounts SET pending_fcfa = CASE WHEN pending_fcfa >= ? THEN pending_fcfa - ? ELSE 0 END, updated_at = ? WHERE user_id = ?`,
        [sellerNet, sellerNet, now, sellerId]
      );
    }
    return { ok: true, status: 200, data: { status: 'cancelled' } };
  }

  async createReview(
    buyerUserId: string,
    orderId: string,
    rating: number,
    comment: string
  ): Promise<ServiceResult> {
    const order = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_orders WHERE id = ?',
      [orderId]
    );
    if (!order) return { ok: false, status: 404, error: 'Commande introuvable.' };
    if (order.buyer_user_id !== buyerUserId) {
      return { ok: false, status: 403, error: 'Seul le client peut laisser une évaluation.' };
    }
    if (order.status !== 'completed') {
      return { ok: false, status: 400, error: 'Vous pouvez évaluer une commande uniquement après sa validation.' };
    }
    const existing = await this.db.get('SELECT id FROM mf_reviews WHERE order_id = ?', [orderId]);
    if (existing) return { ok: false, status: 409, error: 'Vous avez déjà évalué cette commande.' };

    const safeRating = Math.min(Math.max(Math.round(rating), 1), 5);
    await this.db.run(
      `INSERT INTO mf_reviews (id, order_id, reviewer_user_id, target_user_id, service_id, rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        createRandomId('rev'),
        orderId,
        buyerUserId,
        String(order.seller_user_id),
        order.item_type === 'service' ? String(order.item_id) : null,
        safeRating,
        comment.trim().slice(0, 1200),
        nowIso(),
      ]
    );
    return { ok: true, status: 201, data: { rating: safeRating } };
  }

  async listReviewsForUser(userId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      `SELECT r.*, u.full_name AS reviewer_name, o.title AS order_title
       FROM mf_reviews r
       LEFT JOIN users u ON u.id = r.reviewer_user_id
       LEFT JOIN mf_orders o ON o.id = r.order_id
       WHERE r.target_user_id = ?
       ORDER BY r.created_at DESC LIMIT 100`,
      [userId]
    );
  }

  // ==================== PROFESSIONAL MISSIONS ====================

  async listMissions(filters: {
    search?: string;
    category?: string;
    status?: string;
    companyUserId?: string;
  }): Promise<MfMissionItem[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filters.companyUserId) {
      clauses.push('m.company_user_id = ?');
      params.push(filters.companyUserId);
    } else if (filters.status && filters.status !== 'all') {
      clauses.push('m.status = ?');
      params.push(filters.status);
    }
    if (filters.category && filters.category !== 'all') {
      clauses.push('m.category = ?');
      params.push(filters.category);
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(m.title) LIKE ? OR LOWER(m.description) LIKE ?)');
      params.push(q, q);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT m.*, u.full_name AS company_name,
        (SELECT COUNT(*) FROM mf_mission_applications a WHERE a.mission_id = m.id) AS apps_count
       FROM mf_missions m
       LEFT JOIN users u ON u.id = m.company_user_id
       ${whereSql}
       ORDER BY m.created_at DESC LIMIT 80`,
      params
    );
    return rows.map((r) => ({
      id: String(r.id),
      companyUserId: String(r.company_user_id),
      companyName: String(r.company_name ?? 'Entreprise'),
      title: String(r.title),
      description: String(r.description),
      category: String(r.category),
      budgetFcfa: Number(r.budget_fcfa),
      deadlineDate: String(r.deadline_date ?? ''),
      requiredSkills: parseJsonSafe<string[]>(r.required_skills_json, []),
      status: String(r.status),
      selectedFreelancerId: r.selected_freelancer_id ? String(r.selected_freelancer_id) : null,
      applicationsCount: Number(r.apps_count ?? 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createMission(
    companyUserId: string,
    input: Record<string, unknown>
  ): Promise<ServiceResult<{ mission: MfMissionItem }>> {
    const title = String(input.title ?? '').trim().slice(0, 150);
    const description = String(input.description ?? '').trim().slice(0, 4000);
    const category = String(input.category ?? 'Autres services professionnels').trim();
    const budgetFcfa = Math.round(Number(input.budgetFcfa ?? 0));
    const deadlineDate = String(input.deadlineDate ?? '').trim().slice(0, 32);
    const skills = Array.isArray(input.requiredSkills)
      ? input.requiredSkills.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : [];
    if (title.length < 5) return { ok: false, status: 400, error: 'Titre de mission trop court.' };
    if (description.length < 20) {
      return { ok: false, status: 400, error: 'Décrivez la mission avec au moins 20 caractères.' };
    }
    if (!Number.isFinite(budgetFcfa) || budgetFcfa < 1000) {
      return { ok: false, status: 400, error: 'Le budget minimum est de 1 000 FCFA.' };
    }
    const id = createRandomId('msn');
    const now = nowIso();
    await this.db.run(
      `INSERT INTO mf_missions (id, company_user_id, title, description, category, budget_fcfa, deadline_date, required_skills_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      [id, companyUserId, title, description, category, budgetFcfa, deadlineDate, JSON.stringify(skills), now, now]
    );
    await this.db.run('UPDATE mf_profiles SET is_company = 1 WHERE user_id = ?', [companyUserId]);
    const list = await this.listMissions({ companyUserId });
    return { ok: true, status: 201, data: { mission: list.find((m) => m.id === id) || list[0] } };
  }

  async applyToMission(
    freelancerUserId: string,
    missionId: string,
    input: { coverLetter: string; proposedPriceFcfa: number; estimatedDays: number }
  ): Promise<ServiceResult> {
    const mission = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_missions WHERE id = ?',
      [missionId]
    );
    if (!mission) return { ok: false, status: 404, error: 'Mission introuvable.' };
    if (mission.status !== 'open') {
      return { ok: false, status: 400, error: 'Cette mission n’accepte plus de candidatures.' };
    }
    if (mission.company_user_id === freelancerUserId) {
      return { ok: false, status: 400, error: 'Vous ne pouvez pas postuler à votre propre mission.' };
    }
    const coverLetter = input.coverLetter.trim().slice(0, 3000);
    if (coverLetter.length < 20) {
      return { ok: false, status: 400, error: 'Votre proposition doit contenir au moins 20 caractères.' };
    }
    const proposedPrice = Math.max(500, Math.round(input.proposedPriceFcfa || Number(mission.budget_fcfa)));
    const estimatedDays = Math.min(Math.max(Math.round(input.estimatedDays || 7), 1), 365);
    const id = createRandomId('app');
    const now = nowIso();
    try {
      await this.db.run(
        `INSERT INTO mf_mission_applications (id, mission_id, freelancer_user_id, cover_letter, proposed_price_fcfa, estimated_days, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [id, missionId, freelancerUserId, coverLetter, proposedPrice, estimatedDays, now, now]
      );
    } catch {
      return { ok: false, status: 409, error: 'Vous avez déjà postulé à cette mission.' };
    }
    await this.createNotification({
      userId: String(mission.company_user_id),
      category: 'missions',
      title: `Nouvelle candidature : ${String(mission.title)}`,
      body: `Un freelance a proposé ${proposedPrice.toLocaleString('fr-FR')} FCFA (${estimatedDays}j).`,
      linkPage: 'missions',
    });
    return { ok: true, status: 201, data: { applicationId: id } };
  }

  async listMissionApplications(
    userId: string,
    mode: 'freelancer' | 'mission',
    missionId?: string
  ): Promise<MfMissionApplication[]> {
    if (mode === 'mission' && missionId) {
      const mission = await this.db.get<Record<string, unknown>>(
        'SELECT company_user_id FROM mf_missions WHERE id = ?',
        [missionId]
      );
      if (!mission || mission.company_user_id !== userId) return [];
      const rows = await this.db.all<Record<string, unknown>>(
        `SELECT a.*, u.full_name AS freelancer_name, m.title AS mission_title
         FROM mf_mission_applications a
         LEFT JOIN users u ON u.id = a.freelancer_user_id
         LEFT JOIN mf_missions m ON m.id = a.mission_id
         WHERE a.mission_id = ?
         ORDER BY a.created_at DESC`,
        [missionId]
      );
      return rows.map((r) => ({
        id: String(r.id),
        missionId: String(r.mission_id),
        missionTitle: String(r.mission_title ?? ''),
        freelancerUserId: String(r.freelancer_user_id),
        freelancerName: String(r.freelancer_name ?? 'Freelance'),
        coverLetter: String(r.cover_letter),
        proposedPriceFcfa: Number(r.proposed_price_fcfa),
        estimatedDays: Number(r.estimated_days),
        status: String(r.status),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    }
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT a.*, m.title AS mission_title
       FROM mf_mission_applications a
       LEFT JOIN mf_missions m ON m.id = a.mission_id
       WHERE a.freelancer_user_id = ?
       ORDER BY a.created_at DESC`,
      [userId]
    );
    return rows.map((r) => ({
      id: String(r.id),
      missionId: String(r.mission_id),
      missionTitle: String(r.mission_title ?? ''),
      freelancerUserId: String(r.freelancer_user_id),
      coverLetter: String(r.cover_letter),
      proposedPriceFcfa: Number(r.proposed_price_fcfa),
      estimatedDays: Number(r.estimated_days),
      status: String(r.status),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async acceptMissionApplication(
    companyUserId: string,
    applicationId: string,
    paymentProvider: MfPaymentProvider = 'wave'
  ): Promise<ServiceResult<{ orderId: string; orderRef: string }>> {
    const app = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_mission_applications WHERE id = ?',
      [applicationId]
    );
    if (!app) return { ok: false, status: 404, error: 'Candidature introuvable.' };
    const mission = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_missions WHERE id = ?',
      [app.mission_id]
    );
    if (!mission || mission.company_user_id !== companyUserId) {
      return { ok: false, status: 403, error: 'Seule l’entreprise créatrice peut sélectionner un freelance.' };
    }
    if (mission.status !== 'open') {
      return { ok: false, status: 400, error: 'Cette mission a déjà été attribuée.' };
    }
    const now = nowIso();
    const settings = await this.getPlatformSettings();
    const amount = Number(app.proposed_price_fcfa);
    const commission = Math.round((amount * settings.commissionPct) / 100);
    const sellerNet = Math.max(0, amount - commission);
    const orderId = createRandomId('ord');
    const orderRef = makeOrderRef();
    let orderStatus = 'pending_payment';

    if (paymentProvider === 'wallet') {
      await this.ensureWallet(companyUserId);
      const debit = await this.db.run(
        `UPDATE mf_wallet_accounts SET available_fcfa = available_fcfa - ?, total_spent_fcfa = total_spent_fcfa + ?, updated_at = ? WHERE user_id = ? AND available_fcfa >= ?`,
        [amount, amount, now, companyUserId, amount]
      );
      if (debit.changes === 0) {
        return { ok: false, status: 400, error: 'Solde portefeuille insuffisant pour financer cette mission.' };
      }
      await this.ensureWallet(String(app.freelancer_user_id));
      await this.db.run(
        `UPDATE mf_wallet_accounts SET pending_fcfa = pending_fcfa + ?, updated_at = ? WHERE user_id = ?`,
        [sellerNet, now, app.freelancer_user_id]
      );
      orderStatus = 'in_progress';
    }

    await this.db.run(
      `UPDATE mf_mission_applications SET status = 'accepted', updated_at = ? WHERE id = ?`,
      [now, applicationId]
    );
    await this.db.run(
      `UPDATE mf_mission_applications SET status = 'rejected', updated_at = ? WHERE mission_id = ? AND id != ?`,
      [now, mission.id, applicationId]
    );
    await this.db.run(
      `UPDATE mf_missions SET status = 'in_progress', selected_freelancer_id = ?, updated_at = ? WHERE id = ?`,
      [app.freelancer_user_id, now, mission.id]
    );
    await this.db.run(
      `INSERT INTO mf_orders (id, order_ref, buyer_user_id, seller_user_id, item_type, item_id, title, amount_fcfa, commission_fcfa, seller_net_fcfa, payment_provider, status, brief, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'mission', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        orderRef,
        companyUserId,
        String(app.freelancer_user_id),
        String(mission.id),
        String(mission.title),
        amount,
        commission,
        sellerNet,
        paymentProvider,
        orderStatus,
        String(mission.description).slice(0, 1500),
        now,
        now,
      ]
    );
    await this.createNotification({
      userId: String(app.freelancer_user_id),
      category: 'missions',
      title: `Candidature retenue : ${String(mission.title)}`,
      body: `Votre candidature a été acceptée (${amount.toLocaleString('fr-FR')} FCFA).`,
      linkPage: 'seller-orders',
    });
    return { ok: true, status: 200, data: { orderId, orderRef } };
  }

  // ==================== DIGITAL SHOP ====================

  async listProducts(filters: {
    search?: string;
    category?: string;
    productType?: string;
    sellerUserId?: string;
  }): Promise<MfDigitalProduct[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filters.sellerUserId) {
      clauses.push('p.seller_user_id = ?');
      params.push(filters.sellerUserId);
    } else {
      clauses.push(`p.status = 'active'`);
    }
    if (filters.category && filters.category !== 'all') {
      clauses.push('p.category = ?');
      params.push(filters.category);
    }
    if (filters.productType && filters.productType !== 'all') {
      clauses.push('p.product_type = ?');
      params.push(filters.productType);
    }
    if (filters.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(p.title) LIKE ? OR LOWER(p.description) LIKE ?)');
      params.push(q, q);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.all<Record<string, unknown>>(
      `SELECT p.id, p.seller_user_id, p.title, p.description, p.product_type, p.category, p.price_fcfa, p.image_url, p.file_name, p.file_mime,
        CASE WHEN LENGTH(p.file_content_base64) > 0 THEN 1 ELSE 0 END AS has_file,
        p.download_limit, p.status, p.created_at, p.updated_at, u.full_name AS seller_name
       FROM mf_digital_products p
       LEFT JOIN users u ON u.id = p.seller_user_id
       ${whereSql}
       ORDER BY p.created_at DESC LIMIT 80`,
      params
    );
    return rows.map((r) => ({
      id: String(r.id),
      sellerUserId: String(r.seller_user_id),
      sellerName: String(r.seller_name ?? 'Créateur'),
      title: String(r.title),
      description: String(r.description),
      productType: String(r.product_type),
      category: String(r.category),
      priceFcfa: Number(r.price_fcfa),
      imageUrl: String(r.image_url ?? ''),
      fileName: String(r.file_name ?? ''),
      fileMime: String(r.file_mime ?? 'application/octet-stream'),
      hasFile: Number(r.has_file ?? 0) === 1,
      downloadLimit: Number(r.download_limit ?? 5),
      status: String(r.status),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async createProduct(
    sellerUserId: string,
    input: Record<string, unknown>
  ): Promise<ServiceResult<{ product: MfDigitalProduct }>> {
    const title = String(input.title ?? '').trim().slice(0, 140);
    const description = String(input.description ?? '').trim().slice(0, 4000);
    const productType = MF_PRODUCT_TYPES.includes(String(input.productType) as MfProductType)
      ? String(input.productType)
      : 'pdf';
    const category = String(input.category ?? 'Éducation').trim();
    const priceFcfa = Math.max(0, Math.round(Number(input.priceFcfa ?? 0)));
    const imageUrl = sanitizeUrl(String(input.imageUrl ?? ''));
    const fileName = String(input.fileName ?? '').trim().slice(0, 120);
    const fileMime = String(input.fileMime ?? 'application/octet-stream').trim().slice(0, 80);
    const fileContentBase64 =
      typeof input.fileContentBase64 === 'string'
        ? input.fileContentBase64.slice(0, 400_000)
        : '';
    const downloadLimit = Math.min(Math.max(Math.round(Number(input.downloadLimit ?? 5)), 1), 50);

    if (title.length < 4) return { ok: false, status: 400, error: 'Titre trop court.' };
    if (description.length < 15) {
      return { ok: false, status: 400, error: 'Description trop courte (min 15 caractères).' };
    }
    const id = createRandomId('prd');
    const now = nowIso();
    await this.db.run(
      `INSERT INTO mf_digital_products (id, seller_user_id, title, description, product_type, category, price_fcfa, image_url, file_name, file_mime, file_content_base64, download_limit, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [id, sellerUserId, title, description, productType, category, priceFcfa, imageUrl, fileName, fileMime, fileContentBase64, downloadLimit, now, now]
    );
    const list = await this.listProducts({ sellerUserId });
    return { ok: true, status: 201, data: { product: list.find((p) => p.id === id) || list[0] } };
  }

  async addToCart(userId: string, productId: string): Promise<ServiceResult> {
    const product = await this.db.get<Record<string, unknown>>(
      `SELECT id, seller_user_id FROM mf_digital_products WHERE id = ? AND status = 'active'`,
      [productId]
    );
    if (!product) return { ok: false, status: 404, error: 'Produit introuvable.' };
    if (product.seller_user_id === userId) {
      return { ok: false, status: 400, error: 'Vous ne pouvez pas acheter votre propre produit.' };
    }
    await this.db.run(
      `INSERT OR IGNORE INTO mf_cart_items (id, user_id, product_id, quantity, created_at) VALUES (?, ?, ?, 1, ?)`,
      [createRandomId('crt'), userId, productId, nowIso()]
    );
    return { ok: true, status: 200, data: { added: true } };
  }

  async removeFromCart(userId: string, productId: string): Promise<void> {
    await this.db.run('DELETE FROM mf_cart_items WHERE user_id = ? AND product_id = ?', [
      userId,
      productId,
    ]);
  }

  async getCart(userId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      `SELECT c.id AS cart_id, c.product_id, p.title, p.product_type, p.category, p.price_fcfa, p.image_url, u.full_name AS seller_name
       FROM mf_cart_items c
       INNER JOIN mf_digital_products p ON p.id = c.product_id
       LEFT JOIN users u ON u.id = p.seller_user_id
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC`,
      [userId]
    );
  }

  async checkoutCartWithWallet(userId: string): Promise<ServiceResult<{ purchasedCount: number; totalFcfa: number }>> {
    const cart = await this.db.all<Record<string, unknown>>(
      `SELECT p.id, p.seller_user_id, p.title, p.price_fcfa
       FROM mf_cart_items c
       INNER JOIN mf_digital_products p ON p.id = c.product_id
       WHERE c.user_id = ? AND p.status = 'active'`,
      [userId]
    );
    if (cart.length === 0) return { ok: false, status: 400, error: 'Votre panier est vide.' };

    const total = cart.reduce((acc, item) => acc + Number(item.price_fcfa), 0);
    const settings = await this.getPlatformSettings();
    const now = nowIso();

    if (total > 0) {
      await this.ensureWallet(userId);
      const debit = await this.db.run(
        `UPDATE mf_wallet_accounts SET available_fcfa = available_fcfa - ?, total_spent_fcfa = total_spent_fcfa + ?, updated_at = ? WHERE user_id = ? AND available_fcfa >= ?`,
        [total, total, now, userId, total]
      );
      if (debit.changes === 0) {
        return {
          ok: false,
          status: 400,
          error: 'Solde portefeuille insuffisant pour finaliser le panier.',
          code: 'INSUFFICIENT_WALLET_BALANCE',
        };
      }
      const buyerW = await this.ensureWallet(userId);
      await this.db.run(
        `INSERT INTO mf_wallet_ledger (id, user_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
         VALUES (?, ?, 'expense', ?, ?, 'XOF', ?, ?, ?)`,
        [createRandomId('led'), userId, -total, buyerW.availableFcfa, makeOrderRef(), `Achat boutique numérique (${cart.length} produit(s))`, now]
      );
    }

    for (const item of cart) {
      const price = Number(item.price_fcfa);
      const comm = Math.round((price * settings.commissionPct) / 100);
      const net = Math.max(0, price - comm);
      const sellerId = String(item.seller_user_id);
      await this.db.run(
        `INSERT INTO mf_product_purchases (id, buyer_user_id, product_id, seller_user_id, amount_fcfa, commission_fcfa, download_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
        [createRandomId('pur'), userId, String(item.id), sellerId, price, comm, now]
      );
      if (net > 0) {
        await this.ensureWallet(sellerId);
        await this.db.run(
          `UPDATE mf_wallet_accounts SET available_fcfa = available_fcfa + ?, total_earned_fcfa = total_earned_fcfa + ?, total_commission_fcfa = total_commission_fcfa + ?, updated_at = ? WHERE user_id = ?`,
          [net, net, comm, now, sellerId]
        );
        const sW = await this.ensureWallet(sellerId);
        await this.db.run(
          `INSERT INTO mf_wallet_ledger (id, user_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
           VALUES (?, ?, 'earning', ?, ?, 'XOF', ?, ?, ?)`,
          [createRandomId('led'), sellerId, net, sW.availableFcfa, makeOrderRef(), `Vente boutique : ${String(item.title)}`, now]
        );
      }
      await this.createNotification({
        userId: sellerId,
        category: 'payments',
        title: `Vente boutique : ${String(item.title)}`,
        body: `Revenu net crédité : ${net.toLocaleString('fr-FR')} FCFA.`,
        linkPage: 'seller-wallet',
      });
    }

    await this.db.run('DELETE FROM mf_cart_items WHERE user_id = ?', [userId]);
    return { ok: true, status: 200, data: { purchasedCount: cart.length, totalFcfa: total } };
  }

  async listMyPurchases(userId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      `SELECT pur.id AS purchase_id, pur.product_id, pur.amount_fcfa, pur.download_count, pur.created_at,
        p.title, p.product_type, p.file_name, p.file_mime, p.download_limit,
        CASE WHEN LENGTH(p.file_content_base64) > 0 THEN 1 ELSE 0 END AS has_file
       FROM mf_product_purchases pur
       INNER JOIN mf_digital_products p ON p.id = pur.product_id
       WHERE pur.buyer_user_id = ?
       ORDER BY pur.created_at DESC`,
      [userId]
    );
  }

  async downloadPurchaseFile(
    userId: string,
    purchaseId: string
  ): Promise<ServiceResult<{ fileName: string; fileMime: string; contentBase64: string }>> {
    const row = await this.db.get<Record<string, unknown>>(
      `SELECT pur.id, pur.buyer_user_id, pur.download_count, p.file_name, p.file_mime, p.file_content_base64, p.download_limit
       FROM mf_product_purchases pur
       INNER JOIN mf_digital_products p ON p.id = pur.product_id
       WHERE pur.id = ?`,
      [purchaseId]
    );
    if (!row) return { ok: false, status: 404, error: 'Achat introuvable.' };
    if (row.buyer_user_id !== userId) {
      return { ok: false, status: 403, error: 'Accès refusé à ce téléchargement.' };
    }
    if (Number(row.download_count) >= Number(row.download_limit)) {
      return { ok: false, status: 403, error: 'Limite de téléchargements atteinte.' };
    }
    const content = String(row.file_content_base64 ?? '');
    if (!content) {
      return { ok: false, status: 404, error: 'Aucun fichier attaché à ce produit.' };
    }
    await this.db.run(
      'UPDATE mf_product_purchases SET download_count = download_count + 1 WHERE id = ?',
      [purchaseId]
    );
    return {
      ok: true,
      status: 200,
      data: {
        fileName: String(row.file_name || 'resource.bin'),
        fileMime: String(row.file_mime || 'application/octet-stream'),
        contentBase64: content,
      },
    };
  }

  // ==================== WITHDRAWALS ====================

  async requestWithdrawal(
    userId: string,
    method: 'paypal' | 'wave' | 'orange_money',
    amountFcfa: number,
    destination: string
  ): Promise<ServiceResult<{ withdrawalId: string }>> {
    const settings = await this.getPlatformSettings();
    const safeAmount = Math.round(amountFcfa);
    if (!Number.isFinite(safeAmount) || safeAmount < settings.minWithdrawalFcfa) {
      return {
        ok: false,
        status: 400,
        error: `Le montant minimum de retrait est de ${settings.minWithdrawalFcfa.toLocaleString('fr-FR')} FCFA.`,
      };
    }
    const cleanDest = destination.trim();
    if (cleanDest.length < 4) {
      return { ok: false, status: 400, error: 'Veuillez indiquer un numéro ou e-mail de retrait valide.' };
    }
    await this.ensureWallet(userId);
    const now = nowIso();
    const debit = await this.db.run(
      `UPDATE mf_wallet_accounts SET available_fcfa = available_fcfa - ?, updated_at = ? WHERE user_id = ? AND available_fcfa >= ?`,
      [safeAmount, now, userId, safeAmount]
    );
    if (debit.changes === 0) {
      return { ok: false, status: 400, error: 'Solde disponible insuffisant pour ce retrait.' };
    }
    const id = createRandomId('wdr');
    const masked = maskDestination(cleanDest);
    await this.db.run(
      `INSERT INTO mf_withdrawals (id, user_id, method, amount_fcfa, destination_masked, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'requested', ?)`,
      [id, userId, method, safeAmount, masked, now]
    );
    const walletAfter = await this.ensureWallet(userId);
    await this.db.run(
      `INSERT INTO mf_wallet_ledger (id, user_id, withdrawal_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
       VALUES (?, ?, ?, 'withdrawal_reserve', ?, ?, 'XOF', ?, ?, ?)`,
      [createRandomId('led'), userId, id, -safeAmount, walletAfter.availableFcfa, id.toUpperCase(), `Demande de retrait (${method}) vers ${masked}`, now]
    );
    await this.logAudit({
      actorUserId: userId,
      actionType: 'WITHDRAWAL_REQUESTED',
      targetType: 'withdrawal',
      targetId: id,
      summary: `Demande retrait ${safeAmount} FCFA via ${method} (${masked})`,
    });
    return { ok: true, status: 201, data: { withdrawalId: id } };
  }

  // ==================== MESSAGING, REPORTS & BLOCKING ====================

  async listConversations(userId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      `SELECT c.*,
        CASE WHEN c.participant_a_id = ? THEN ub.full_name ELSE ua.full_name END AS peer_name,
        CASE WHEN c.participant_a_id = ? THEN c.participant_b_id ELSE c.participant_a_id END AS peer_user_id,
        (SELECT m.body FROM mf_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
        (SELECT COUNT(*) FROM mf_messages m WHERE m.conversation_id = c.id AND m.sender_user_id != ? AND m.read_at IS NULL) AS unread_count
       FROM mf_conversations c
       LEFT JOIN users ua ON ua.id = c.participant_a_id
       LEFT JOIN users ub ON ub.id = c.participant_b_id
       WHERE c.participant_a_id = ? OR c.participant_b_id = ?
       ORDER BY c.last_message_at DESC
       LIMIT 60`,
      [userId, userId, userId, userId, userId]
    );
  }

  async getOrCreateConversation(
    userId: string,
    peerUserId: string,
    subject = '',
    orderId?: string,
    missionId?: string
  ): Promise<ServiceResult<{ conversationId: string }>> {
    if (userId === peerUserId) {
      return { ok: false, status: 400, error: 'Conversation impossible avec vous-même.' };
    }
    const existing = await this.db.get<{ id: string }>(
      `SELECT id FROM mf_conversations
       WHERE ((participant_a_id = ? AND participant_b_id = ?) OR (participant_a_id = ? AND participant_b_id = ?))
       AND COALESCE(order_id, '') = COALESCE(?, '')
       LIMIT 1`,
      [userId, peerUserId, peerUserId, userId, orderId ?? null]
    );
    if (existing) return { ok: true, status: 200, data: { conversationId: existing.id } };

    const id = createRandomId('cnv');
    const now = nowIso();
    await this.db.run(
      `INSERT INTO mf_conversations (id, order_id, mission_id, participant_a_id, participant_b_id, subject, status, last_message_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      [id, orderId ?? null, missionId ?? null, userId, peerUserId, subject.trim().slice(0, 120), now, now]
    );
    return { ok: true, status: 201, data: { conversationId: id } };
  }

  async listMessages(userId: string, conversationId: string): Promise<ServiceResult<{ messages: Array<Record<string, unknown>>; status: string }>> {
    const conv = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_conversations WHERE id = ?',
      [conversationId]
    );
    if (!conv || (conv.participant_a_id !== userId && conv.participant_b_id !== userId)) {
      return { ok: false, status: 403, error: 'Accès refusé à cette conversation.' };
    }
    await this.db.run(
      `UPDATE mf_messages SET read_at = ? WHERE conversation_id = ? AND sender_user_id != ? AND read_at IS NULL`,
      [nowIso(), conversationId, userId]
    );
    const messages = await this.db.all<Record<string, unknown>>(
      `SELECT m.*, u.full_name AS sender_name
       FROM mf_messages m
       LEFT JOIN users u ON u.id = m.sender_user_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC LIMIT 200`,
      [conversationId]
    );
    return { ok: true, status: 200, data: { messages, status: String(conv.status) } };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    body: string,
    attachmentName = '',
    attachmentUrl = ''
  ): Promise<ServiceResult> {
    const conv = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_conversations WHERE id = ?',
      [conversationId]
    );
    if (!conv || (conv.participant_a_id !== userId && conv.participant_b_id !== userId)) {
      return { ok: false, status: 403, error: 'Accès refusé à cette conversation.' };
    }
    if (conv.status === 'blocked') {
      return { ok: false, status: 403, error: 'Cette conversation a été bloquée.' };
    }
    const cleanBody = body.trim().slice(0, 3000);
    if (!cleanBody && !attachmentName) {
      return { ok: false, status: 400, error: 'Le message est vide.' };
    }
    const now = nowIso();
    await this.db.run(
      `INSERT INTO mf_messages (id, conversation_id, sender_user_id, body, attachment_name, attachment_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [createRandomId('msg'), conversationId, userId, cleanBody, attachmentName.trim().slice(0, 120), sanitizeUrl(attachmentUrl), now]
    );
    await this.db.run('UPDATE mf_conversations SET last_message_at = ? WHERE id = ?', [
      now,
      conversationId,
    ]);
    const recipient = conv.participant_a_id === userId ? String(conv.participant_b_id) : String(conv.participant_a_id);
    await this.createNotification({
      userId: recipient,
      category: 'messages',
      title: 'Nouveau message reçu',
      body: cleanBody.slice(0, 120),
      linkPage: 'messages',
    });
    return { ok: true, status: 201, data: { sent: true } };
  }

  async blockConversation(userId: string, conversationId: string): Promise<ServiceResult> {
    const conv = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_conversations WHERE id = ?',
      [conversationId]
    );
    if (!conv || (conv.participant_a_id !== userId && conv.participant_b_id !== userId)) {
      return { ok: false, status: 403, error: 'Accès refusé.' };
    }
    await this.db.run(
      `UPDATE mf_conversations SET status = 'blocked', blocked_by_user_id = ? WHERE id = ?`,
      [userId, conversationId]
    );
    return { ok: true, status: 200, data: { status: 'blocked' } };
  }

  async createReport(
    reporterUserId: string,
    targetType: string,
    targetId: string,
    reason: string
  ): Promise<ServiceResult> {
    if (!reason.trim() || reason.trim().length < 5) {
      return { ok: false, status: 400, error: 'Précisez le motif du signalement.' };
    }
    await this.db.run(
      `INSERT INTO mf_reports (id, reporter_user_id, target_type, target_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?)`,
      [createRandomId('rpt'), reporterUserId, targetType.slice(0, 32), targetId.slice(0, 80), reason.trim().slice(0, 1000), nowIso()]
    );
    return { ok: true, status: 201, data: { reported: true } };
  }

  // ==================== NOTIFICATIONS, CLAIMS, PROMOS & CONTACT ====================

  async listNotifications(userId: string, limit = 50): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      'SELECT * FROM mf_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
      [userId, limit]
    );
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    await this.db.run('UPDATE mf_notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [
      notificationId,
      userId,
    ]);
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    await this.db.run('UPDATE mf_notifications SET is_read = 1 WHERE user_id = ?', [userId]);
  }

  async deleteNotification(userId: string, notificationId: string): Promise<void> {
    await this.db.run('DELETE FROM mf_notifications WHERE id = ? AND user_id = ?', [
      notificationId,
      userId,
    ]);
  }

  async createClaim(
    reporterUserId: string,
    input: { orderId?: string; category?: string; subject: string; description: string }
  ): Promise<ServiceResult> {
    if (input.subject.trim().length < 4 || input.description.trim().length < 15) {
      return { ok: false, status: 400, error: 'Veuillez décrire précisément votre réclamation.' };
    }
    let againstUserId: string | null = null;
    if (input.orderId) {
      const order = await this.db.get<Record<string, unknown>>(
        'SELECT buyer_user_id, seller_user_id FROM mf_orders WHERE id = ?',
        [input.orderId]
      );
      if (order) {
        againstUserId =
          order.buyer_user_id === reporterUserId
            ? String(order.seller_user_id)
            : String(order.buyer_user_id);
      }
    }
    const now = nowIso();
    await this.db.run(
      `INSERT INTO mf_claims (id, order_id, reporter_user_id, against_user_id, category, subject, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      [
        createRandomId('clm'),
        input.orderId ?? null,
        reporterUserId,
        againstUserId,
        (input.category || 'order').slice(0, 40),
        input.subject.trim().slice(0, 140),
        input.description.trim().slice(0, 2500),
        now,
        now,
      ]
    );
    return { ok: true, status: 201, data: { created: true } };
  }

  async listMyClaims(userId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      'SELECT * FROM mf_claims WHERE reporter_user_id = ? OR against_user_id = ? ORDER BY created_at DESC',
      [userId, userId]
    );
  }

  async listSellerClients(sellerUserId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      `SELECT u.id AS user_id, u.full_name, u.email,
        COUNT(o.id) AS orders_count,
        COALESCE(SUM(o.amount_fcfa), 0) AS total_spent_fcfa,
        MAX(o.created_at) AS last_order_at
       FROM mf_orders o
       INNER JOIN users u ON u.id = o.buyer_user_id
       WHERE o.seller_user_id = ?
       GROUP BY u.id
       ORDER BY last_order_at DESC`,
      [sellerUserId]
    );
  }

  async createPromotion(
    sellerUserId: string,
    input: { code: string; discountPct: number; maxUses?: number; serviceId?: string; expiresAt?: string }
  ): Promise<ServiceResult> {
    const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    const discountPct = Math.min(Math.max(Math.round(input.discountPct), 1), 90);
    if (code.length < 3) return { ok: false, status: 400, error: 'Code promo invalide (min 3 caractères).' };
    try {
      await this.db.run(
        `INSERT INTO mf_promotions (id, seller_user_id, code, service_id, discount_pct, max_uses, used_count, expires_at, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, ?)`,
        [
          createRandomId('prm'),
          sellerUserId,
          code,
          input.serviceId || null,
          discountPct,
          Math.max(1, Math.round(input.maxUses ?? 50)),
          input.expiresAt || null,
          nowIso(),
        ]
      );
    } catch {
      return { ok: false, status: 409, error: 'Ce code promo existe déjà.' };
    }
    return { ok: true, status: 201, data: { code } };
  }

  async listPromotions(sellerUserId: string): Promise<Array<Record<string, unknown>>> {
    return this.db.all<Record<string, unknown>>(
      'SELECT * FROM mf_promotions WHERE seller_user_id = ? ORDER BY created_at DESC',
      [sellerUserId]
    );
  }

  async togglePromotion(sellerUserId: string, promoId: string): Promise<void> {
    await this.db.run(
      'UPDATE mf_promotions SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = ? AND seller_user_id = ?',
      [promoId, sellerUserId]
    );
  }

  async submitContactMessage(input: {
    fullName: string;
    email: string;
    subject: string;
    message: string;
  }): Promise<ServiceResult> {
    if (!input.email.includes('@') || input.message.trim().length < 10) {
      return { ok: false, status: 400, error: 'Veuillez renseigner un e-mail valide et un message (min 10 caractères).' };
    }
    await this.db.run(
      `INSERT INTO mf_contact_messages (id, full_name, email, subject, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'new', ?)`,
      [
        createRandomId('ctc'),
        input.fullName.trim().slice(0, 120),
        input.email.trim().slice(0, 160),
        input.subject.trim().slice(0, 160),
        input.message.trim().slice(0, 3000),
        nowIso(),
      ]
    );
    return { ok: true, status: 201, data: { submitted: true } };
  }

  // ==================== AI USAGE & QUOTAS ====================

  async getAiQuotaStatus(userId: string): Promise<{
    enabled: boolean;
    dailyUsed: number;
    dailyQuota: number;
    monthlyUsed: number;
    monthlyQuota: number;
    estimatedMonthlyCostUsd: number;
  }> {
    const settings = await this.getPlatformSettings();
    const dayPrefix = new Date().toISOString().slice(0, 10);
    const monthPrefix = new Date().toISOString().slice(0, 7);
    const daily = await this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mf_ai_usage WHERE user_id = ? AND created_at LIKE ?`,
      [userId, `${dayPrefix}%`]
    );
    const monthly = await this.db.get<{ cnt: number; cost: number }>(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(estimated_cost_usd), 0) AS cost FROM mf_ai_usage WHERE user_id = ? AND created_at LIKE ?`,
      [userId, `${monthPrefix}%`]
    );
    return {
      enabled: settings.aiEnabled,
      dailyUsed: Number(daily?.cnt ?? 0),
      dailyQuota: settings.aiDailyQuota,
      monthlyUsed: Number(monthly?.cnt ?? 0),
      monthlyQuota: settings.aiMonthlyQuota,
      estimatedMonthlyCostUsd: Number((monthly?.cost ?? 0).toFixed(4)),
    };
  }

  async recordAiUsage(params: {
    userId: string;
    taskType: string;
    model: string;
    inputChars: number;
    outputChars: number;
  }): Promise<void> {
    // Rough estimated USD cost for monitoring (~$0.10/1M in, $0.40/1M out tokens, 1 tok ~ 4 chars)
    const estimatedCostUsd = (params.inputChars / 4) * 0.0000001 + (params.outputChars / 4) * 0.0000004;
    await this.db.run(
      `INSERT INTO mf_ai_usage (id, user_id, task_type, model, input_chars, output_chars, estimated_cost_usd, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        createRandomId('aiu'),
        params.userId,
        params.taskType,
        params.model,
        params.inputChars,
        params.outputChars,
        estimatedCostUsd,
        nowIso(),
      ]
    );
  }

  // ==================== PRIVACY EXPORT & DELETION REQUEST ====================

  async exportUserData(userId: string): Promise<Record<string, unknown>> {
    const profile = await this.ensureProfile(userId);
    const orders = await this.listOrdersForUser(userId, 'all');
    const wallet = await this.getWalletWithLedger(userId);
    const services = await this.listServices({ sellerUserId: userId });
    const missions = await this.listMissions({ companyUserId: userId });
    const purchases = await this.listMyPurchases(userId);
    const claims = await this.listMyClaims(userId);
    return {
      exportedAt: nowIso(),
      platform: 'MONEYFLOW GLOBAL',
      profile,
      wallet,
      orders,
      services,
      missions,
      purchases,
      claims,
    };
  }

  async requestAccountDeletion(userId: string): Promise<void> {
    await this.db.run('UPDATE mf_profiles SET deletion_requested_at = ?, updated_at = ? WHERE user_id = ?', [
      nowIso(),
      nowIso(),
      userId,
    ]);
    await this.logAudit({
      actorUserId: userId,
      actionType: 'ACCOUNT_DELETION_REQUESTED',
      targetType: 'user',
      targetId: userId,
      summary: 'Demande de suppression de compte soumise par l’utilisateur',
    });
  }

  // ==================== ADMIN CONSOLE (REAL DB AGGREGATES ONLY) ====================

  async getAdminOverview(): Promise<Record<string, unknown>> {
    const users = await this.db.get<Record<string, unknown>>(
      `SELECT COUNT(*) AS total,
        SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admins
       FROM users`
    );
    const profiles = await this.db.get<Record<string, unknown>>(
      `SELECT
        SUM(CASE WHEN is_client = 1 THEN 1 ELSE 0 END) AS clients,
        SUM(CASE WHEN is_seller = 1 THEN 1 ELSE 0 END) AS sellers,
        SUM(CASE WHEN is_company = 1 THEN 1 ELSE 0 END) AS companies
       FROM mf_profiles`
    );
    const services = await this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM mf_services');
    const missions = await this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM mf_missions');
    const products = await this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM mf_digital_products');
    const orders = await this.db.get<Record<string, unknown>>(
      `SELECT COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status IN ('in_progress','delivered','completed') THEN amount_fcfa ELSE 0 END), 0) AS volume_fcfa,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN commission_fcfa ELSE 0 END), 0) AS commissions_fcfa
       FROM mf_orders`
    );
    const payments = await this.db.get<Record<string, unknown>>(
      `SELECT COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'succeeded' THEN amount_fcfa ELSE 0 END), 0) AS succeeded_fcfa
       FROM payments`
    );
    const subs = await this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'active'`
    );
    const withdrawals = await this.db.get<Record<string, unknown>>(
      `SELECT
        SUM(CASE WHEN status IN ('requested','reviewing','approved') THEN 1 ELSE 0 END) AS pending_cnt,
        COALESCE(SUM(CASE WHEN status IN ('requested','reviewing','approved') THEN amount_fcfa ELSE 0 END), 0) AS pending_fcfa
       FROM mf_withdrawals`
    );
    const claims = await this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mf_claims WHERE status IN ('open','reviewing')`
    );
    const reports = await this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM mf_reports WHERE status = 'open'`
    );
    const ai = await this.db.get<{ cnt: number; cost: number }>(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(estimated_cost_usd), 0) AS cost FROM mf_ai_usage`
    );
    const recentLogs = await this.db.all<Record<string, unknown>>(
      'SELECT * FROM mf_platform_audit_logs ORDER BY created_at DESC LIMIT 20'
    );

    return {
      stats: {
        usersTotal: Number(users?.total ?? 0),
        adminsTotal: Number(users?.admins ?? 0),
        clientsTotal: Number(profiles?.clients ?? 0),
        sellersTotal: Number(profiles?.sellers ?? 0),
        companiesTotal: Number(profiles?.companies ?? 0),
        servicesTotal: Number(services?.cnt ?? 0),
        missionsTotal: Number(missions?.cnt ?? 0),
        digitalProductsTotal: Number(products?.cnt ?? 0),
        ordersTotal: Number(orders?.total ?? 0),
        ordersVolumeFcfa: Number(orders?.volume_fcfa ?? 0),
        commissionsEarnedFcfa: Number(orders?.commissions_fcfa ?? 0),
        paymentsTotal: Number(payments?.total ?? 0),
        paymentsRevenueFcfa: Number(payments?.succeeded_fcfa ?? 0),
        activeSubscriptions: Number(subs?.cnt ?? 0),
        pendingWithdrawalsCount: Number(withdrawals?.pending_cnt ?? 0),
        pendingWithdrawalsFcfa: Number(withdrawals?.pending_fcfa ?? 0),
        openClaimsCount: Number(claims?.cnt ?? 0),
        openReportsCount: Number(reports?.cnt ?? 0),
        aiCallsTotal: Number(ai?.cnt ?? 0),
        aiEstimatedCostUsd: Number((ai?.cost ?? 0).toFixed(4)),
      },
      recentLogs,
    };
  }

  async updatePlatformSettings(
    adminUserId: string,
    adminEmail: string,
    patch: Record<string, unknown>
  ): Promise<MfPlatformSettings> {
    const current = await this.getPlatformSettings();
    const next = {
      platformName:
        typeof patch.platformName === 'string' && patch.platformName.trim()
          ? patch.platformName.trim().slice(0, 80)
          : current.platformName,
      slogan:
        typeof patch.slogan === 'string' ? patch.slogan.trim().slice(0, 160) : current.slogan,
      creatorName:
        typeof patch.creatorName === 'string' && patch.creatorName.trim()
          ? patch.creatorName.trim().slice(0, 80)
          : current.creatorName,
      logoUrl:
        typeof patch.logoUrl === 'string' ? sanitizeUrl(patch.logoUrl) || '/icon.svg' : current.logoUrl,
      primaryColor:
        typeof patch.primaryColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.primaryColor)
          ? patch.primaryColor
          : current.primaryColor,
      accentColor:
        typeof patch.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.accentColor)
          ? patch.accentColor
          : current.accentColor,
      goldColor:
        typeof patch.goldColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.goldColor)
          ? patch.goldColor
          : current.goldColor,
      defaultLanguage:
        typeof patch.defaultLanguage === 'string'
          ? patch.defaultLanguage.trim().slice(0, 8)
          : current.defaultLanguage,
      defaultCurrency:
        typeof patch.defaultCurrency === 'string' &&
        ['XOF', 'EUR', 'USD', 'GBP'].includes(patch.defaultCurrency)
          ? patch.defaultCurrency
          : current.defaultCurrency,
      commissionPct:
        patch.commissionPct !== undefined && Number.isFinite(Number(patch.commissionPct))
          ? Math.min(Math.max(Number(patch.commissionPct), 0), 50)
          : current.commissionPct,
      minWithdrawalFcfa:
        patch.minWithdrawalFcfa !== undefined && Number.isFinite(Number(patch.minWithdrawalFcfa))
          ? Math.max(500, Math.round(Number(patch.minWithdrawalFcfa)))
          : current.minWithdrawalFcfa,
      supportEmail:
        typeof patch.supportEmail === 'string'
          ? patch.supportEmail.trim().slice(0, 120)
          : current.supportEmail,
      maintenanceMode:
        typeof patch.maintenanceMode === 'boolean'
          ? patch.maintenanceMode
          : current.maintenanceMode,
      maintenanceMessage:
        typeof patch.maintenanceMessage === 'string'
          ? patch.maintenanceMessage.trim().slice(0, 500)
          : current.maintenanceMessage,
      tosText:
        typeof patch.tosText === 'string' ? patch.tosText.trim().slice(0, 10000) : current.tosText,
      privacyText:
        typeof patch.privacyText === 'string'
          ? patch.privacyText.trim().slice(0, 10000)
          : current.privacyText,
      aiEnabled: typeof patch.aiEnabled === 'boolean' ? patch.aiEnabled : current.aiEnabled,
      aiDailyQuota:
        patch.aiDailyQuota !== undefined && Number.isFinite(Number(patch.aiDailyQuota))
          ? Math.max(0, Math.round(Number(patch.aiDailyQuota)))
          : current.aiDailyQuota,
      aiMonthlyQuota:
        patch.aiMonthlyQuota !== undefined && Number.isFinite(Number(patch.aiMonthlyQuota))
          ? Math.max(0, Math.round(Number(patch.aiMonthlyQuota)))
          : current.aiMonthlyQuota,
      paymentPaypalEnabled:
        typeof patch.paymentPaypalEnabled === 'boolean'
          ? patch.paymentPaypalEnabled
          : current.paymentPaypalEnabled,
      paymentWaveEnabled:
        typeof patch.paymentWaveEnabled === 'boolean'
          ? patch.paymentWaveEnabled
          : current.paymentWaveEnabled,
      paymentOrangeMoneyEnabled:
        typeof patch.paymentOrangeMoneyEnabled === 'boolean'
          ? patch.paymentOrangeMoneyEnabled
          : current.paymentOrangeMoneyEnabled,
      emailSenderName:
        typeof patch.emailSenderName === 'string'
          ? patch.emailSenderName.trim().slice(0, 80)
          : current.emailSenderName,
      notificationsEnabled:
        typeof patch.notificationsEnabled === 'boolean'
          ? patch.notificationsEnabled
          : current.notificationsEnabled,
      allowPublicRegistration:
        typeof patch.allowPublicRegistration === 'boolean'
          ? patch.allowPublicRegistration
          : current.allowPublicRegistration,
    };
    await this.db.run(
      `UPDATE mf_platform_settings SET
        platform_name = ?, slogan = ?, creator_name = ?, logo_url = ?, primary_color = ?,
        accent_color = ?, gold_color = ?, default_language = ?, default_currency = ?,
        commission_pct = ?, min_withdrawal_fcfa = ?, support_email = ?, maintenance_mode = ?,
        maintenance_message = ?, tos_text = ?, privacy_text = ?, ai_enabled = ?,
        ai_daily_quota = ?, ai_monthly_quota = ?, payment_paypal_enabled = ?,
        payment_wave_enabled = ?, payment_orange_money_enabled = ?, email_sender_name = ?,
        notifications_enabled = ?, allow_public_registration = ?, updated_at = ?
       WHERE id = 1`,
      [
        next.platformName,
        next.slogan,
        next.creatorName,
        next.logoUrl,
        next.primaryColor,
        next.accentColor,
        next.goldColor,
        next.defaultLanguage,
        next.defaultCurrency,
        next.commissionPct,
        next.minWithdrawalFcfa,
        next.supportEmail,
        next.maintenanceMode ? 1 : 0,
        next.maintenanceMessage,
        next.tosText,
        next.privacyText,
        next.aiEnabled ? 1 : 0,
        next.aiDailyQuota,
        next.aiMonthlyQuota,
        next.paymentPaypalEnabled ? 1 : 0,
        next.paymentWaveEnabled ? 1 : 0,
        next.paymentOrangeMoneyEnabled ? 1 : 0,
        next.emailSenderName,
        next.notificationsEnabled ? 1 : 0,
        next.allowPublicRegistration ? 1 : 0,
        nowIso(),
      ]
    );
    await this.logAudit({
      actorUserId: adminUserId,
      actorEmail: adminEmail,
      actionType: 'PLATFORM_SETTINGS_UPDATED',
      targetType: 'settings',
      targetId: '1',
      summary: `Paramètres globaux mis à jour (commission: ${next.commissionPct}%, maintenance: ${next.maintenanceMode ? 'ON' : 'OFF'})`,
    });
    return this.getPlatformSettings();
  }

  async adminProcessWithdrawal(
    adminUserId: string,
    adminEmail: string,
    withdrawalId: string,
    nextStatus: 'reviewing' | 'approved' | 'paid' | 'rejected',
    adminNote = ''
  ): Promise<ServiceResult> {
    const w = await this.db.get<Record<string, unknown>>(
      'SELECT * FROM mf_withdrawals WHERE id = ?',
      [withdrawalId]
    );
    if (!w) return { ok: false, status: 404, error: 'Demande de retrait introuvable.' };
    if (w.status === 'paid' || w.status === 'rejected') {
      return { ok: false, status: 400, error: 'Ce retrait a déjà été clôturé.' };
    }
    const now = nowIso();
    await this.db.run(
      `UPDATE mf_withdrawals SET status = ?, admin_note = ?, processed_at = ?, processed_by_user_id = ? WHERE id = ?`,
      [nextStatus, adminNote.trim().slice(0, 500), now, adminUserId, withdrawalId]
    );
    const userId = String(w.user_id);
    const amount = Number(w.amount_fcfa);

    if (nextStatus === 'rejected') {
      await this.ensureWallet(userId);
      await this.db.run(
        `UPDATE mf_wallet_accounts SET available_fcfa = available_fcfa + ?, updated_at = ? WHERE user_id = ?`,
        [amount, now, userId]
      );
      const wallet = await this.ensureWallet(userId);
      await this.db.run(
        `INSERT INTO mf_wallet_ledger (id, user_id, withdrawal_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
         VALUES (?, ?, ?, 'withdrawal_revert', ?, ?, 'XOF', ?, ?, ?)`,
        [createRandomId('led'), userId, withdrawalId, amount, wallet.availableFcfa, withdrawalId.toUpperCase(), `Retrait refusé et recrédité (${adminNote || 'motif admin'})`, now]
      );
    } else if (nextStatus === 'paid') {
      await this.ensureWallet(userId);
      await this.db.run(
        `UPDATE mf_wallet_accounts SET total_withdrawn_fcfa = total_withdrawn_fcfa + ?, updated_at = ? WHERE user_id = ?`,
        [amount, now, userId]
      );
      const wallet = await this.ensureWallet(userId);
      await this.db.run(
        `INSERT INTO mf_wallet_ledger (id, user_id, withdrawal_id, entry_type, amount_fcfa, balance_after_fcfa, currency, reference, description, created_at)
         VALUES (?, ?, ?, 'withdrawal_paid', 0, ?, 'XOF', ?, ?, ?)`,
        [createRandomId('led'), userId, withdrawalId, wallet.availableFcfa, withdrawalId.toUpperCase(), `Retrait marqué payé (${String(w.method)})`, now]
      );
    }
    await this.createNotification({
      userId,
      category: 'withdrawals',
      title: `Retrait ${nextStatus === 'paid' ? 'payé' : nextStatus === 'rejected' ? 'refusé' : 'mis à jour'}`,
      body: `Votre demande de ${amount.toLocaleString('fr-FR')} FCFA (${String(w.method)}) est passée à : ${nextStatus}.`,
      linkPage: 'seller-withdrawals',
    });
    await this.logAudit({
      actorUserId: adminUserId,
      actorEmail: adminEmail,
      actionType: 'WITHDRAWAL_PROCESSED',
      targetType: 'withdrawal',
      targetId: withdrawalId,
      summary: `Retrait ${withdrawalId} -> ${nextStatus} (${amount} FCFA)`,
    });
    return { ok: true, status: 200, data: { status: nextStatus } };
  }

  async adminListTable(entity: string): Promise<Array<Record<string, unknown>>> {
    switch (entity) {
      case 'users':
      case 'clients':
      case 'sellers':
      case 'companies': {
        const extraWhere =
          entity === 'clients'
            ? 'WHERE COALESCE(p.is_client, 1) = 1'
            : entity === 'sellers'
              ? 'WHERE COALESCE(p.is_seller, 1) = 1'
              : entity === 'companies'
                ? 'WHERE COALESCE(p.is_company, 0) = 1'
                : '';
        return this.db.all<Record<string, unknown>>(
          `SELECT u.id, u.full_name, u.email, u.role, u.status, u.email_verified, u.created_at,
            COALESCE(p.country, '') AS country, COALESCE(p.business_name, '') AS business_name,
            COALESCE(p.is_client, 1) AS is_client, COALESCE(p.is_seller, 1) AS is_seller, COALESCE(p.is_company, 0) AS is_company
           FROM users u
           LEFT JOIN mf_profiles p ON p.user_id = u.id
           ${extraWhere}
           ORDER BY u.created_at DESC LIMIT 150`
        );
      }
      case 'services':
        return this.db.all<Record<string, unknown>>(
          `SELECT s.*, u.full_name AS seller_name FROM mf_services s LEFT JOIN users u ON u.id = s.seller_user_id ORDER BY s.created_at DESC LIMIT 150`
        );
      case 'missions':
        return this.db.all<Record<string, unknown>>(
          `SELECT m.*, u.full_name AS company_name FROM mf_missions m LEFT JOIN users u ON u.id = m.company_user_id ORDER BY m.created_at DESC LIMIT 150`
        );
      case 'orders':
        return this.db.all<Record<string, unknown>>(
          `SELECT o.*, ub.full_name AS buyer_name, us.full_name AS seller_name
           FROM mf_orders o
           LEFT JOIN users ub ON ub.id = o.buyer_user_id
           LEFT JOIN users us ON us.id = o.seller_user_id
           ORDER BY o.created_at DESC LIMIT 150`
        );
      case 'products':
        return this.db.all<Record<string, unknown>>(
          `SELECT p.id, p.title, p.product_type, p.category, p.price_fcfa, p.status, p.created_at, u.full_name AS seller_name
           FROM mf_digital_products p
           LEFT JOIN users u ON u.id = p.seller_user_id
           ORDER BY p.created_at DESC LIMIT 150`
        );
      case 'payments':
        return this.db.all<Record<string, unknown>>(
          `SELECT p.id, p.order_reference, p.user_id, p.plan_code, p.amount_fcfa, p.currency, p.provider, p.payment_method, p.status, p.created_at, u.email
           FROM payments p
           LEFT JOIN users u ON u.id = p.user_id
           ORDER BY p.created_at DESC LIMIT 150`
        );
      case 'withdrawals':
        return this.db.all<Record<string, unknown>>(
          `SELECT w.*, u.full_name AS user_name, u.email AS user_email
           FROM mf_withdrawals w
           LEFT JOIN users u ON u.id = w.user_id
           ORDER BY w.created_at DESC LIMIT 150`
        );
      case 'subscriptions':
        return this.db.all<Record<string, unknown>>(
          `SELECT s.*, u.full_name, u.email FROM subscriptions s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.updated_at DESC LIMIT 150`
        );
      case 'claims':
        return this.db.all<Record<string, unknown>>(
          `SELECT c.*, u.full_name AS reporter_name, u.email AS reporter_email FROM mf_claims c LEFT JOIN users u ON u.id = c.reporter_user_id ORDER BY c.created_at DESC LIMIT 150`
        );
      case 'reports':
        return this.db.all<Record<string, unknown>>(
          `SELECT r.*, u.full_name AS reporter_name FROM mf_reports r LEFT JOIN users u ON u.id = r.reporter_user_id ORDER BY r.created_at DESC LIMIT 150`
        );
      case 'contacts':
        return this.db.all<Record<string, unknown>>(
          `SELECT * FROM mf_contact_messages ORDER BY created_at DESC LIMIT 100`
        );
      case 'audit':
        return this.db.all<Record<string, unknown>>(
          `SELECT * FROM mf_platform_audit_logs ORDER BY created_at DESC LIMIT 200`
        );
      case 'commissions':
        return this.db.all<Record<string, unknown>>(
          `SELECT id, order_ref, title, amount_fcfa, commission_fcfa, seller_net_fcfa, payment_provider, status, completed_at
           FROM mf_orders WHERE commission_fcfa > 0 ORDER BY created_at DESC LIMIT 150`
        );
      default:
        return [];
    }
  }

  async adminUpdateClaim(
    adminUserId: string,
    claimId: string,
    status: 'open' | 'reviewing' | 'resolved' | 'rejected',
    note: string
  ): Promise<void> {
    await this.db.run(
      `UPDATE mf_claims SET status = ?, resolution_note = ?, updated_at = ? WHERE id = ?`,
      [status, note.trim().slice(0, 1000), nowIso(), claimId]
    );
    await this.logAudit({
      actorUserId: adminUserId,
      actionType: 'CLAIM_UPDATED',
      targetType: 'claim',
      targetId: claimId,
      summary: `Réclamation ${claimId} -> ${status}`,
    });
  }

  async adminUpdateReport(
    adminUserId: string,
    reportId: string,
    status: 'open' | 'reviewed' | 'actioned' | 'dismissed',
    note: string
  ): Promise<void> {
    await this.db.run(
      `UPDATE mf_reports SET status = ?, admin_note = ? WHERE id = ?`,
      [status, note.trim().slice(0, 1000), reportId]
    );
    await this.logAudit({
      actorUserId: adminUserId,
      actionType: 'REPORT_UPDATED',
      targetType: 'report',
      targetId: reportId,
      summary: `Signalement ${reportId} -> ${status}`,
    });
  }

  async adminBroadcastNotification(
    adminUserId: string,
    title: string,
    body: string,
    category: 'account' | 'security' | 'orders' = 'account'
  ): Promise<{ sent: number }> {
    const users = await this.db.all<{ id: string }>('SELECT id FROM users WHERE status = "active"');
    for (const u of users) {
      await this.createNotification({
        userId: u.id,
        category,
        title,
        body,
        linkPage: 'notifications',
      });
    }
    await this.logAudit({
      actorUserId: adminUserId,
      actionType: 'BROADCAST_NOTIFICATION',
      summary: `Notification globale envoyée à ${users.length} utilisateur(s) : ${title}`,
    });
    return { sent: users.length };
  }

  async adminGenerateBackupSnapshot(adminUserId: string): Promise<Record<string, unknown>> {
    const settings = await this.getPlatformSettings();
    const counts = await this.getAdminOverview();
    const services = await this.db.all('SELECT id, seller_user_id, title, category, price_fcfa, status, created_at FROM mf_services');
    const missions = await this.db.all('SELECT id, company_user_id, title, category, budget_fcfa, status, created_at FROM mf_missions');
    const orders = await this.db.all('SELECT id, order_ref, buyer_user_id, seller_user_id, amount_fcfa, commission_fcfa, status, created_at FROM mf_orders');
    await this.logAudit({
      actorUserId: adminUserId,
      actionType: 'BACKUP_EXPORTED',
      summary: 'Sauvegarde JSON de la plateforme générée (sans secrets)',
    });
    return {
      generatedAt: nowIso(),
      platform: settings.platformName,
      settings,
      overview: counts,
      records: { services, missions, orders },
    };
  }
}
