import type {
  AdminActivityLogEntry,
  AdminClientDetails,
  AdminPaymentEventSummary,
  AdminSaasOverview,
  AgentBillingState,
  AgentCategory,
  AgentPermissionOverride,
  AgentRulesConfig,
  AuthUser,
  BillingOverview,
  BillingPlan,
  ClientAgentStatus,
  DemoAgent,
  InvoiceRecord,
  InvoiceStatus,
  PaymentMethodCode,
  PaymentProviderCode,
  PaymentRecord,
  PaymentStatus,
  PlanCode,
  PolicyConfig,
  SaasClientAgent,
  SubscriptionRecord,
  SubscriptionStatus,
  UserPermissions,
  UserRole,
  UserStatus,
} from '../src/types/nexus';
import type { SqlDatabase } from './authCore';
import {
  addPeriodDaysIso,
  buildInvoiceLineItems,
  calculateExtraAgentQuote,
  daysUntilExpiry,
  DEFAULT_PLAN_CATALOG,
} from './billing';
import {
  buildAdminPayoutSummary,
  capturePayPalOrder,
  checkOrangeMoneyTransactionStatus,
  constantTimeStringEqual,
  createOrangeMoneyWebPayment,
  createPayPalOrder,
  getMultiProviderReadiness,
  getPayPalOrder,
  isValidPaymentMethod,
  PAYMENT_METHOD_CATALOG,
  redactSensitiveValues,
  refundPayPalCapture,
  resolvePayPalCheckoutCurrency,
  resolvePayPalCredentials,
  resolveProviderForMethod,
  verifyPayPalWebhookSignature,
  type PaymentEnvConfig,
} from './paymentProviders';
import {
  createWaveCheckoutSession,
  fetchWaveCheckoutSession,
  getWaveReadiness,
  verifyWaveWebhookSignature,
  type FetchLike,
  type WaveWebhookEvent,
} from './waveService';

export interface SaasServiceOptions {
  waveEnv?: PaymentEnvConfig;
  paymentEnv?: PaymentEnvConfig;
  fetchFn?: FetchLike;
  nowFn?: () => number;
}

export interface ServiceFailure {
  ok: false;
  status: number;
  code: string;
  error: string;
  details?: Record<string, unknown>;
}

interface PlanRow {
  code: PlanCode;
  name: string;
  description_fr: string;
  description_en: string;
  monthly_price_fcfa: number;
  included_agents: number;
  extra_agent_price_fcfa: number;
  features_fr_json: string;
  features_en_json: string;
  is_active: number;
  updated_at: string;
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  plan_code: PlanCode;
  status: SubscriptionStatus;
  included_agents_quota: number;
  extra_agents_quota: number;
  monthly_price_fcfa: number;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number;
  created_at: string;
  updated_at: string;
}

interface AgentRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  category: AgentCategory;
  status: ClientAgentStatus;
  is_included_in_plan: number;
  billing_state: AgentBillingState;
  rules_json: string;
  created_at: string;
  updated_at: string;
}

interface PaymentRow {
  id: string;
  user_id: string;
  subscription_id: string | null;
  order_reference: string;
  payment_kind: 'subscription' | 'upgrade' | 'renewal' | 'extra_agent';
  plan_code: PlanCode;
  extra_agents_delta: number;
  target_agent_id: string | null;
  amount_fcfa: number;
  currency: 'XOF';
  provider: PaymentProviderCode;
  payment_method?: PaymentMethodCode;
  provider_session_id: string | null;
  provider_capture_id?: string | null;
  checkout_url: string | null;
  status: PaymentStatus;
  failure_reason: string | null;
  refund_reference?: string | null;
  refunded_at?: string | null;
  metadata_json: string;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
  user_email?: string;
  user_full_name?: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  user_id: string;
  subscription_id: string | null;
  payment_id: string;
  plan_code: PlanCode;
  plan_price_fcfa: number;
  extra_agents_count: number;
  extra_agent_unit_fcfa: number;
  extra_agents_total_fcfa: number;
  total_fcfa: number;
  currency: 'XOF';
  status: InvoiceStatus;
  line_items_json: string;
  issued_at: string;
  paid_at: string | null;
  user_email?: string;
  user_full_name?: string;
}

interface UserBasicRow {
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
}

const DEFAULT_AGENT_CATEGORIES: AgentCategory[] = [
  'Finance',
  'Operations',
  'Customer Support',
  'Security & Compliance',
  'Analytics',
];

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseRulesJson(raw: string | null | undefined): AgentRulesConfig {
  const parsed = safeJsonParse<Partial<AgentRulesConfig>>(raw, {});
  const allowed: AgentPermissionOverride[] = ['inherit', 'require_approval', 'read_only', 'blocked'];
  const override = allowed.includes(parsed.override as AgentPermissionOverride)
    ? (parsed.override as AgentPermissionOverride)
    : 'inherit';
  return {
    override,
    note: typeof parsed.note === 'string' ? parsed.note.slice(0, 300) : '',
  };
}

function mapPlanRow(row: PlanRow): BillingPlan {
  const fallback = DEFAULT_PLAN_CATALOG[row.code];
  return {
    code: row.code,
    name: row.name,
    descriptionFr: row.description_fr,
    descriptionEn: row.description_en,
    monthlyPriceFcfa: Number(row.monthly_price_fcfa),
    includedAgents: Number(row.included_agents),
    extraAgentPriceFcfa: Number(row.extra_agent_price_fcfa),
    featuresFr: safeJsonParse<string[]>(row.features_fr_json, fallback?.featuresFr ?? []),
    featuresEn: safeJsonParse<string[]>(row.features_en_json, fallback?.featuresEn ?? []),
    isActive: Boolean(row.is_active),
    updatedAt: row.updated_at,
  };
}

function mapSubscriptionRow(row: SubscriptionRow): SubscriptionRecord {
  const included = Number(row.included_agents_quota ?? 0);
  const extra = Number(row.extra_agents_quota ?? 0);
  return {
    id: row.id,
    userId: row.user_id,
    planCode: row.plan_code,
    status: row.status,
    includedAgentsQuota: included,
    extraAgentsQuota: extra,
    totalAllowedAgents: included + extra,
    monthlyPriceFcfa: Number(row.monthly_price_fcfa),
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAgentRow(row: AgentRow): SaasClientAgent {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    category: row.category,
    status: row.status,
    isIncludedInPlan: Boolean(row.is_included_in_plan),
    billingState: row.billing_state,
    rules: parseRulesJson(row.rules_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPaymentRow(row: PaymentRow): PaymentRecord {
  const validProviders: PaymentProviderCode[] = ['wave', 'orange_money', 'paypal'];
  const provider: PaymentProviderCode = validProviders.includes(row.provider)
    ? row.provider
    : 'wave';
  const paymentMethod: PaymentMethodCode = isValidPaymentMethod(row.payment_method)
    ? row.payment_method
    : 'wave';
  const meta = safeJsonParse<{
    currencyCode?: string;
    expectedProviderAmount?: number;
    environment?: string;
  }>(row.metadata_json, {});
  const paymentEnvironment: 'sandbox' | 'live' | undefined =
    meta.environment === 'live'
      ? 'live'
      : meta.environment === 'sandbox'
        ? 'sandbox'
        : undefined;
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    userFullName: row.user_full_name,
    subscriptionId: row.subscription_id,
    orderReference: row.order_reference,
    paymentKind: row.payment_kind,
    planCode: row.plan_code,
    extraAgentsDelta: Number(row.extra_agents_delta ?? 0),
    targetAgentId: row.target_agent_id,
    amountFcfa: Number(row.amount_fcfa),
    currency: 'XOF',
    providerCurrency:
      typeof meta.currencyCode === 'string' && meta.currencyCode.trim()
        ? meta.currencyCode.trim().toUpperCase()
        : undefined,
    providerAmount:
      typeof meta.expectedProviderAmount === 'number' && Number.isFinite(meta.expectedProviderAmount)
        ? meta.expectedProviderAmount
        : undefined,
    paymentEnvironment,
    provider,
    paymentMethod,
    providerSessionId: row.provider_session_id,
    providerCaptureId: row.provider_capture_id ?? null,
    checkoutUrl: row.checkout_url,
    status: row.status,
    failureReason: row.failure_reason,
    refundReference: row.refund_reference ?? null,
    refundedAt: row.refunded_at ?? null,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInvoiceRow(row: InvoiceRow): InvoiceRecord {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    userId: row.user_id,
    userEmail: row.user_email,
    userFullName: row.user_full_name,
    subscriptionId: row.subscription_id,
    paymentId: row.payment_id,
    planCode: row.plan_code,
    planPriceFcfa: Number(row.plan_price_fcfa),
    extraAgentsCount: Number(row.extra_agents_count),
    extraAgentUnitFcfa: Number(row.extra_agent_unit_fcfa),
    extraAgentsTotalFcfa: Number(row.extra_agents_total_fcfa),
    totalFcfa: Number(row.total_fcfa),
    currency: 'XOF',
    status: row.status,
    lineItems: safeJsonParse(row.line_items_json, []),
    issuedAt: row.issued_at,
    paidAt: row.paid_at,
  };
}

function mapBasicUser(row: UserBasicRow): AuthUser {
  const defaultPerms: UserPermissions = {
    canManageAgents: true,
    canEditPolicies: true,
    canSimulate: true,
    canReviewApprovals: true,
  };
  const perms =
    row.role === 'admin' ? defaultPerms : { ...defaultPerms, ...safeJsonParse<Partial<UserPermissions>>(row.permissions_json, {}) };
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    organization: row.organization,
    role: row.role,
    permissions: perms,
    status: row.status,
    emailVerified: Boolean(row.email_verified),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? undefined,
  };
}

function genShortId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

export class NexusSaasService {
  private readonly db: SqlDatabase;
  private readonly options: SaasServiceOptions;

  constructor(db: SqlDatabase, options: SaasServiceOptions) {
    this.db = db;
    this.options = options;
  }

  private getPaymentEnv(): PaymentEnvConfig {
    return {
      ...(this.options.waveEnv ?? {}),
      ...(this.options.paymentEnv ?? {}),
    };
  }

  private nowMs(): number {
    return this.options.nowFn ? this.options.nowFn() : Date.now();
  }

  private nowIso(): string {
    return new Date(this.nowMs()).toISOString();
  }

  async ensurePlansSeeded(): Promise<void> {
    const existing = await this.db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM plans');
    if (Number(existing?.cnt ?? 0) >= 2) return;

    const nowIso = this.nowIso();
    for (const code of ['STARTER', 'PRO'] as const) {
      const p = DEFAULT_PLAN_CATALOG[code];
      await this.db.run(
        `INSERT OR IGNORE INTO plans (
           code, name, description_fr, description_en,
           monthly_price_fcfa, included_agents, extra_agent_price_fcfa,
           features_fr_json, features_en_json, is_active, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          p.code,
          p.name,
          p.descriptionFr,
          p.descriptionEn,
          p.monthlyPriceFcfa,
          p.includedAgents,
          p.extraAgentPriceFcfa,
          JSON.stringify(p.featuresFr),
          JSON.stringify(p.featuresEn),
          nowIso,
          nowIso,
        ]
      );
    }
  }

  async listPlans(includeInactive = false): Promise<BillingPlan[]> {
    await this.ensurePlansSeeded();
    const sql = includeInactive
      ? 'SELECT * FROM plans ORDER BY monthly_price_fcfa ASC'
      : 'SELECT * FROM plans WHERE is_active = 1 ORDER BY monthly_price_fcfa ASC';
    const rows = await this.db.all<PlanRow>(sql);
    return rows.map(mapPlanRow);
  }

  async getPlanByCode(planCode: PlanCode): Promise<BillingPlan | null> {
    await this.ensurePlansSeeded();
    const row = await this.db.get<PlanRow>('SELECT * FROM plans WHERE code = ?', [planCode]);
    return row ? mapPlanRow(row) : null;
  }

  /**
   * Automatically sweeps expired active subscriptions (`current_period_end <= now`).
   * Transitions subscription -> `'expired'` and agents -> `'suspended'` (`billing_state = 'suspended_unpaid'`).
   * Never deletes client agents or logs!
   */
  async sweepExpiredSubscriptions(onlyUserId?: string): Promise<number> {
    const nowIso = this.nowIso();
    const rows = onlyUserId
      ? await this.db.all<SubscriptionRow>(
          `SELECT * FROM subscriptions
           WHERE user_id = ? AND status = 'active' AND current_period_end IS NOT NULL AND current_period_end <= ?`,
          [onlyUserId, nowIso]
        )
      : await this.db.all<SubscriptionRow>(
          `SELECT * FROM subscriptions
           WHERE status = 'active' AND current_period_end IS NOT NULL AND current_period_end <= ?`,
          [nowIso]
        );

    for (const sub of rows) {
      await this.db.run(
        `UPDATE subscriptions SET status = 'expired', updated_at = ? WHERE id = ?`,
        [nowIso, sub.id]
      );
      await this.db.run(
        `UPDATE agents
         SET status = 'suspended', billing_state = 'suspended_unpaid', updated_at = ?
         WHERE user_id = ? AND status = 'active'`,
        [nowIso, sub.user_id]
      );
      await this.syncAgentsToWorkspace(sub.user_id);
    }
    return rows.length;
  }

  /**
   * Synchronizes SaaS `agents` into `workspaces.agents_json`, `workspaces.policy_json.agentPermissions`,
   * `ai_agents`, and `security_policies` so Simulator, Policies, and Audit remain 100% consistent.
   */
  async syncAgentsToWorkspace(userId: string): Promise<void> {
    const saasAgents = (
      await this.db.all<AgentRow>(
        `SELECT * FROM agents WHERE user_id = ? AND status != 'deleted' ORDER BY created_at DESC`,
        [userId]
      )
    ).map(mapAgentRow);

    const demoAgents: DemoAgent[] = saasAgents
      .filter((a) => a.status !== 'pending_payment')
      .map((a) => ({
        id: a.id,
        name: a.name,
        purpose: a.description,
        category: a.category,
        status: a.status === 'active' ? 'enabled' : 'disabled',
        createdAt: a.createdAt,
      }));

    const wsRow = await this.db.get<{ policy_json: string }>(
      'SELECT policy_json FROM workspaces WHERE user_id = ?',
      [userId]
    );
    const nowIso = this.nowIso();

    if (wsRow) {
      const currentPolicy = safeJsonParse<PolicyConfig | null>(wsRow.policy_json, null);
      if (currentPolicy) {
        const nextAgentPermissions: Record<string, AgentPermissionOverride> = {
          ...(currentPolicy.agentPermissions ?? {}),
        };
        for (const a of saasAgents) {
          if (a.status !== 'pending_payment') {
            nextAgentPermissions[a.id] = a.rules.override;
          }
        }
        const nextPolicy: PolicyConfig = {
          ...currentPolicy,
          agentPermissions: nextAgentPermissions,
        };
        await this.db.run(
          `UPDATE workspaces SET agents_json = ?, policy_json = ?, updated_at = ? WHERE user_id = ?`,
          [JSON.stringify(demoAgents), JSON.stringify(nextPolicy), nowIso, userId]
        );
        await this.db.run(
          `UPDATE security_policies SET agent_permissions_json = ?, updated_at = ? WHERE user_id = ?`,
          [JSON.stringify(nextAgentPermissions), nowIso, userId]
        );
      } else {
        await this.db.run(
          `UPDATE workspaces SET agents_json = ?, updated_at = ? WHERE user_id = ?`,
          [JSON.stringify(demoAgents), nowIso, userId]
        );
      }
    }

    await this.db.run('DELETE FROM ai_agents WHERE user_id = ?', [userId]);
    for (const a of demoAgents) {
      await this.db.run(
        `INSERT INTO ai_agents (user_id, id, name, purpose, category, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [userId, a.id, a.name, a.purpose, a.category, a.status, a.createdAt]
      );
    }
  }

  private async getLatestSubscription(userId: string): Promise<SubscriptionRecord | null> {
    const activeRow = await this.db.get<SubscriptionRow>(
      `SELECT * FROM subscriptions WHERE user_id = ? AND status = 'active'
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    if (activeRow) return mapSubscriptionRow(activeRow);

    const latestRow = await this.db.get<SubscriptionRow>(
      `SELECT * FROM subscriptions WHERE user_id = ?
       ORDER BY updated_at DESC, created_at DESC LIMIT 1`,
      [userId]
    );
    return latestRow ? mapSubscriptionRow(latestRow) : null;
  }

  async getBillingOverview(userId: string, requestOrigin?: string): Promise<BillingOverview> {
    await this.ensurePlansSeeded();
    await this.sweepExpiredSubscriptions(userId);

    const [plans, subscription, agentRows, paymentRows, invoiceRows] = await Promise.all([
      this.listPlans(false),
      this.getLatestSubscription(userId),
      this.db.all<AgentRow>(
        `SELECT * FROM agents WHERE user_id = ? AND status != 'deleted' ORDER BY created_at DESC`,
        [userId]
      ),
      this.db.all<PaymentRow>(
        `SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
        [userId]
      ),
      this.db.all<InvoiceRow>(
        `SELECT * FROM invoices WHERE user_id = ? ORDER BY issued_at DESC LIMIT 50`,
        [userId]
      ),
    ]);

    const agents = agentRows.map(mapAgentRow);
    const activeAgentsCount = agents.filter((a) => a.status === 'active').length;
    const suspendedAgentsCount = agents.filter((a) => a.status === 'suspended').length;
    const pendingPaymentAgentsCount = agents.filter((a) => a.status === 'pending_payment').length;

    const activeSub = subscription && subscription.status === 'active' ? subscription : null;
    const plan = subscription ? plans.find((p) => p.code === subscription.planCode) ?? null : null;

    const totalAllowedAgents = activeSub
      ? activeSub.includedAgentsQuota + activeSub.extraAgentsQuota
      : 0;
    const remainingIncludedSlots = Math.max(0, totalAllowedAgents - activeAgentsCount);
    const currentMonthlyFcfa = activeSub ? activeSub.monthlyPriceFcfa : 0;

    const daysLeft = activeSub ? daysUntilExpiry(activeSub.currentPeriodEnd, this.nowMs()) : null;
    const expiringSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 5;

    return {
      subscription,
      plan,
      plans,
      agents,
      activeAgentsCount,
      suspendedAgentsCount,
      pendingPaymentAgentsCount,
      totalAllowedAgents,
      remainingIncludedSlots,
      currentMonthlyFcfa,
      expiresInDays: daysLeft,
      expiringSoon,
      payments: paymentRows.map(mapPaymentRow),
      invoices: invoiceRows.map(mapInvoiceRow),
      waveReadiness: getWaveReadiness(this.getPaymentEnv(), requestOrigin),
      multiProviderReadiness: getMultiProviderReadiness(this.getPaymentEnv(), requestOrigin),
    };
  }

  /**
   * Starts a verified checkout session via one of the 3 supported official APIs:
   * - Wave Business Checkout (`wave`)
   * - Orange Money Web Payment API Sénégal v1 (`orange_money`)
   * - PayPal Business REST Orders API v2 (`paypal`)
   *
   * NEVER simulates a payment. If the selected payment method has no configured
   * provider credentials on the server, returns 503 PAYMENT_PROVIDER_NOT_CONFIGURED.
   * Server computes ALL FCFA prices strictly from database plan definitions.
   */
  async createCheckoutOrder(
    userId: string,
    input: {
      kind: 'subscription' | 'upgrade' | 'renewal' | 'extra_agent';
      planCode?: PlanCode;
      paymentMethod?: PaymentMethodCode;
      preferredProvider?: PaymentProviderCode;
      paypalCurrency?: string;
      checkoutLang?: string;
      extraAgentsCount?: number;
      agentDraft?: {
        name: string;
        description: string;
        category: AgentCategory;
        rules?: Partial<AgentRulesConfig>;
      };
      originUrl?: string;
    }
  ): Promise<
    | {
        ok: true;
        payment: PaymentRecord;
        invoice: InvoiceRecord;
        provider: PaymentProviderCode;
        paymentMethod: PaymentMethodCode;
        waveConfigured: boolean;
        waveReadiness: ReturnType<typeof getWaveReadiness>;
        multiProviderReadiness: ReturnType<typeof getMultiProviderReadiness>;
        configMessage?: string;
      }
    | ServiceFailure
  > {
    await this.ensurePlansSeeded();
    await this.sweepExpiredSubscriptions(userId);

    const paymentMethod: PaymentMethodCode = input.paymentMethod ?? 'wave';
    if (!isValidPaymentMethod(paymentMethod)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PAYMENT_METHOD',
        error: 'Moyen de paiement non reconnu.',
      };
    }

    const paymentEnv = this.getPaymentEnv();
    const { provider: resolvedProvider, readiness: multiReadiness } = resolveProviderForMethod(
      paymentEnv,
      paymentMethod,
      input.preferredProvider
    );
    const waveReadiness = getWaveReadiness(paymentEnv, input.originUrl);

    if (!resolvedProvider) {
      const methodInfo = PAYMENT_METHOD_CATALOG[paymentMethod];
      const relevantMissingKeys = Array.from(
        new Set(
          methodInfo.supportedProviders.flatMap(
            (p) => multiReadiness.providers[p]?.missingKeys ?? []
          )
        )
      );
      return {
        ok: false,
        status: 503,
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
        error: `Moyen de paiement « ${methodInfo.labelFr} » désactivé : ${methodInfo.requirementNoteFr} Aucun paiement n’a été simulé.`,
        details: {
          paymentMethod,
          requiredProviders: methodInfo.supportedProviders,
          missingKeys: relevantMissingKeys,
          multiProviderReadiness: multiReadiness,
        },
      };
    }

    const userRow = await this.db.get<UserBasicRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!userRow || userRow.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ACCOUNT_UNAVAILABLE',
        error: 'Votre compte est introuvable ou suspendu.',
      };
    }

    const latestSub = await this.getLatestSubscription(userId);
    const desiredPlanCode: PlanCode =
      input.planCode === 'PRO' || input.planCode === 'STARTER'
        ? input.planCode
        : latestSub?.planCode ?? 'STARTER';
    const plan = await this.getPlanByCode(desiredPlanCode);
    if (!plan || !plan.isActive) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PLAN',
        error: 'Le plan sélectionné n’est pas disponible.',
      };
    }

    const activeAgentsRow = await this.db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM agents WHERE user_id = ? AND status = 'active'`,
      [userId]
    );
    const activeAgentsCount = Number(activeAgentsRow?.cnt ?? 0);

    let extraAgentsDelta = Math.max(0, Math.floor(Number(input.extraAgentsCount ?? 0)));
    let targetAgentId: string | null = null;
    let subscriptionId = latestSub?.id ?? null;
    let amountFcfa = 0;
    let invoicePlanPriceFcfa = 0;
    let invoiceExtraCount = 0;
    let pendingSubRecordId: string | null = null;

    const nowIso = this.nowIso();

    if (input.kind === 'extra_agent') {
      if (!latestSub || latestSub.status !== 'active') {
        return {
          ok: false,
          status: 403,
          code: 'SUBSCRIPTION_REQUIRED',
          error: 'Un abonnement actif est requis avant d’acheter un agent IA supplémentaire.',
        };
      }
      const addCount = Math.max(1, extraAgentsDelta || 1);
      extraAgentsDelta = addCount;
      const quote = calculateExtraAgentQuote(plan, latestSub.extraAgentsQuota, addCount);
      amountFcfa = quote.immediateChargeFcfa;
      invoicePlanPriceFcfa = 0;
      invoiceExtraCount = addCount;

      if (input.agentDraft) {
        const cleanName = input.agentDraft.name.trim();
        const cleanDesc = input.agentDraft.description.trim();
        const cleanCat = DEFAULT_AGENT_CATEGORIES.includes(input.agentDraft.category)
          ? input.agentDraft.category
          : 'Operations';
        if (cleanName.length < 3 || cleanDesc.length < 10) {
          return {
            ok: false,
            status: 400,
            code: 'INVALID_AGENT_INPUT',
            error:
              'Le nom de l’agent (min 3 caractères) et sa description (min 10 caractères) sont requis.',
          };
        }
        const rules = parseRulesJson(JSON.stringify(input.agentDraft.rules ?? {}));
        targetAgentId = genShortId('NX-AGT');
        await this.db.run(
          `INSERT INTO agents (
             id, user_id, name, description, category, status,
             is_included_in_plan, billing_state, rules_json, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, 'pending_payment', 0, 'pending_payment', ?, ?, ?)`,
          [
            targetAgentId,
            userId,
            cleanName,
            cleanDesc,
            cleanCat,
            JSON.stringify(rules),
            nowIso,
            nowIso,
          ]
        );
      }
    } else if (input.kind === 'renewal') {
      if (!latestSub) {
        return {
          ok: false,
          status: 400,
          code: 'NO_SUBSCRIPTION_TO_RENEW',
          error: 'Aucun abonnement existant à renouveler. Veuillez choisir STARTER ou PRO.',
        };
      }
      const suspendedCountRow = await this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM agents WHERE user_id = ? AND status IN ('active', 'suspended')`,
        [userId]
      );
      const preservedAgentsCount = Number(suspendedCountRow?.cnt ?? 0);
      const retainedExtra = Math.max(
        latestSub.extraAgentsQuota,
        Math.max(0, preservedAgentsCount - plan.includedAgents)
      );
      invoicePlanPriceFcfa = plan.monthlyPriceFcfa;
      invoiceExtraCount = retainedExtra;
      extraAgentsDelta = 0;
      amountFcfa = plan.monthlyPriceFcfa + retainedExtra * plan.extraAgentPriceFcfa;
    } else if (input.kind === 'upgrade') {
      if (desiredPlanCode !== 'PRO') {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_UPGRADE',
          error: 'Le changement de plan vers une offre supérieure cible le plan PRO.',
        };
      }
      const requiredExtraAfterUpgrade = Math.max(
        0,
        Math.max(activeAgentsCount, extraAgentsDelta) - plan.includedAgents
      );
      invoicePlanPriceFcfa = plan.monthlyPriceFcfa;
      invoiceExtraCount = requiredExtraAfterUpgrade;
      extraAgentsDelta = requiredExtraAfterUpgrade;
      amountFcfa = plan.monthlyPriceFcfa + requiredExtraAfterUpgrade * plan.extraAgentPriceFcfa;
    } else {
      const extraSlots = extraAgentsDelta;
      invoicePlanPriceFcfa = plan.monthlyPriceFcfa;
      invoiceExtraCount = extraSlots;
      amountFcfa = plan.monthlyPriceFcfa + extraSlots * plan.extraAgentPriceFcfa;

      if (!latestSub || latestSub.status !== 'active') {
        pendingSubRecordId = genShortId('NX-SUB');
        subscriptionId = pendingSubRecordId;
        await this.db.run(
          `INSERT INTO subscriptions (
             id, user_id, plan_code, status, included_agents_quota, extra_agents_quota,
             monthly_price_fcfa, current_period_start, current_period_end,
             cancel_at_period_end, created_at, updated_at
           ) VALUES (?, ?, ?, 'pending', ?, ?, ?, NULL, NULL, 0, ?, ?)`,
          [
            pendingSubRecordId,
            userId,
            plan.code,
            plan.includedAgents,
            extraSlots,
            amountFcfa,
            nowIso,
            nowIso,
          ]
        );
      }
    }

    const paymentId = genShortId('NX-PAY');
    const orderReference = `ORD-${Date.now().toString(36).toUpperCase()}-${paymentId.slice(-6)}`;
    const invoiceId = genShortId('NX-INV');
    const invoiceNumber = `FAC-${nowIso.slice(0, 10).replace(/-/g, '')}-${paymentId.slice(-5)}`;

    const lineItems = buildInvoiceLineItems({
      planName: plan.name,
      planPriceFcfa: invoicePlanPriceFcfa,
      includedAgents: plan.includedAgents,
      extraAgentsCount: invoiceExtraCount,
      extraAgentUnitFcfa: plan.extraAgentPriceFcfa,
      paymentKind: input.kind,
    });

    const appBase = (paymentEnv.APP_URL?.trim() || input.originUrl || 'http://localhost:3000').replace(
      /\/+$/,
      ''
    );
    const successUrl = `${appBase}/?page=billing&payment_status=success&provider=${resolvedProvider}&ref=${encodeURIComponent(orderReference)}`;
    const cancelUrl = `${appBase}/?page=billing&payment_status=cancel&provider=${resolvedProvider}&ref=${encodeURIComponent(orderReference)}`;
    const itemLabel = `NEXUS ${plan.code} (${input.kind}) - ${orderReference}`;

    let providerSessionId: string | null = null;
    let checkoutUrl: string | null = null;
    let extraMeta: Record<string, unknown> = {};
    let providerError: { status: number; code: string; error: string } | null = null;

    if (resolvedProvider === 'wave') {
      const res = await createWaveCheckoutSession(
        paymentEnv.WAVE_API_KEY || '',
        {
          amountFcfa,
          currency: 'XOF',
          clientReference: orderReference,
          successUrl,
          errorUrl: cancelUrl,
        },
        this.options.fetchFn
      );
      if (res.ok) {
        providerSessionId = res.session.id;
        checkoutUrl = res.session.wave_launch_url;
      } else {
        providerError = res;
      }
    } else if (resolvedProvider === 'orange_money') {
      const res = await createOrangeMoneyWebPayment(
        {
          clientId: paymentEnv.ORANGE_MONEY_CLIENT_ID || '',
          clientSecret: paymentEnv.ORANGE_MONEY_CLIENT_SECRET || '',
          merchantKey: paymentEnv.ORANGE_MONEY_MERCHANT_KEY || '',
          envMode: paymentEnv.ORANGE_MONEY_ENV,
        },
        {
          amountFcfa,
          orderReference,
          returnUrl: successUrl,
          cancelUrl,
          notifUrl: `${appBase}/api/payments/orange_money/webhook`,
          lang: input.checkoutLang && !input.checkoutLang.startsWith('fr') ? 'en' : 'fr',
        },
        this.options.fetchFn
      );
      if (res.ok) {
        providerSessionId = res.payToken;
        checkoutUrl = res.paymentUrl;
        extraMeta = { notifToken: res.notifToken, currencyUsed: res.currencyUsed };
      } else {
        providerError = res;
      }
    } else if (resolvedProvider === 'paypal') {
      const pp = resolvePayPalCredentials(paymentEnv);
      const targetPayPalCurrency = resolvePayPalCheckoutCurrency(
        input.paypalCurrency,
        pp.currency
      );
      const res = await createPayPalOrder(
        {
          clientId: pp.clientId,
          clientSecret: pp.clientSecret,
          envMode: pp.environment,
          currency: targetPayPalCurrency,
        },
        {
          amountFcfa,
          orderReference,
          description: itemLabel,
          returnUrl: successUrl,
          cancelUrl,
        },
        this.options.fetchFn
      );
      if (res.ok) {
        providerSessionId = res.orderId;
        checkoutUrl = res.approveUrl;
        extraMeta = {
          currencyCode: res.currencyCode,
          expectedProviderAmount: res.amountValue,
          baseAmountFcfa: amountFcfa,
          environment: pp.environment,
        };
      } else {
        providerError = res;
      }
    }

    if (providerError) {
      const safeError = redactSensitiveValues(providerError.error, paymentEnv);
      await this.db.run(
        `INSERT INTO payments (
           id, user_id, subscription_id, order_reference, payment_kind, plan_code,
           extra_agents_delta, target_agent_id, amount_fcfa, currency, provider, payment_method,
           provider_session_id, checkout_url, status, failure_reason, metadata_json,
           paid_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'XOF', ?, ?, NULL, NULL, 'failed', ?, ?, NULL, ?, ?)`,
        [
          paymentId,
          userId,
          subscriptionId,
          orderReference,
          input.kind,
          plan.code,
          extraAgentsDelta,
          targetAgentId,
          amountFcfa,
          resolvedProvider,
          paymentMethod,
          safeError,
          JSON.stringify({ kind: input.kind, paymentMethod }),
          nowIso,
          nowIso,
        ]
      );
      await this.db.run(
        `INSERT INTO invoices (
           id, invoice_number, user_id, subscription_id, payment_id, plan_code,
           plan_price_fcfa, extra_agents_count, extra_agent_unit_fcfa,
           extra_agents_total_fcfa, total_fcfa, currency, status, line_items_json,
           issued_at, paid_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'XOF', 'failed', ?, ?, NULL)`,
        [
          invoiceId,
          invoiceNumber,
          userId,
          subscriptionId,
          paymentId,
          plan.code,
          invoicePlanPriceFcfa,
          invoiceExtraCount,
          plan.extraAgentPriceFcfa,
          invoiceExtraCount * plan.extraAgentPriceFcfa,
          amountFcfa,
          JSON.stringify(lineItems),
          nowIso,
        ]
      );
      if (targetAgentId) {
        await this.db.run(`DELETE FROM agents WHERE id = ? AND user_id = ?`, [targetAgentId, userId]);
      }
      if (pendingSubRecordId) {
        await this.db.run(`DELETE FROM subscriptions WHERE id = ? AND status = 'pending'`, [
          pendingSubRecordId,
        ]);
      }
      return {
        ok: false,
        status: providerError.status,
        code: providerError.code,
        error: safeError,
      };
    }

    await this.db.run(
      `INSERT INTO payments (
         id, user_id, subscription_id, order_reference, payment_kind, plan_code,
         extra_agents_delta, target_agent_id, amount_fcfa, currency, provider, payment_method,
         provider_session_id, checkout_url, status, failure_reason, metadata_json,
         paid_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'XOF', ?, ?, ?, ?, 'pending', NULL, ?, NULL, ?, ?)`,
      [
        paymentId,
        userId,
        subscriptionId,
        orderReference,
        input.kind,
        plan.code,
        extraAgentsDelta,
        targetAgentId,
        amountFcfa,
        resolvedProvider,
        paymentMethod,
        providerSessionId,
        checkoutUrl,
        JSON.stringify({ kind: input.kind, paymentMethod, provider: resolvedProvider, ...extraMeta }),
        nowIso,
        nowIso,
      ]
    );

    await this.db.run(
      `INSERT INTO invoices (
         id, invoice_number, user_id, subscription_id, payment_id, plan_code,
         plan_price_fcfa, extra_agents_count, extra_agent_unit_fcfa,
         extra_agents_total_fcfa, total_fcfa, currency, status, line_items_json,
         issued_at, paid_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'XOF', 'pending', ?, ?, NULL)`,
      [
        invoiceId,
        invoiceNumber,
        userId,
        subscriptionId,
        paymentId,
        plan.code,
        invoicePlanPriceFcfa,
        invoiceExtraCount,
        plan.extraAgentPriceFcfa,
        invoiceExtraCount * plan.extraAgentPriceFcfa,
        amountFcfa,
        JSON.stringify(lineItems),
        nowIso,
      ]
    );

    const paymentRow = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
    const invoiceRow = await this.db.get<InvoiceRow>('SELECT * FROM invoices WHERE id = ?', [invoiceId]);

    return {
      ok: true,
      payment: mapPaymentRow(paymentRow!),
      invoice: mapInvoiceRow(invoiceRow!),
      provider: resolvedProvider,
      paymentMethod,
      waveConfigured: true,
      waveReadiness,
      multiProviderReadiness: getMultiProviderReadiness(paymentEnv, input.originUrl),
    };
  }

  /**
   * Verifies a pending payment directly against the configured official provider API.
   * Never marks a payment succeeded without real cryptographic/API verification.
   */
  async verifyPaymentWithWave(
    userId: string,
    paymentId: string
  ): Promise<{ ok: true; payment: PaymentRecord; alreadyProcessed: boolean; message?: string } | ServiceFailure> {
    return this.verifyPaymentStatus(userId, paymentId);
  }

  async verifyPaymentStatus(
    userId: string,
    paymentId: string
  ): Promise<{ ok: true; payment: PaymentRecord; alreadyProcessed: boolean; message?: string } | ServiceFailure> {
    const paymentRow = await this.db.get<PaymentRow>(
      'SELECT * FROM payments WHERE id = ? AND user_id = ?',
      [paymentId, userId]
    );
    if (!paymentRow) {
      return {
        ok: false,
        status: 404,
        code: 'PAYMENT_NOT_FOUND',
        error: 'Transaction introuvable pour ce compte client.',
      };
    }

    if (paymentRow.status === 'succeeded') {
      return { ok: true, payment: mapPaymentRow(paymentRow), alreadyProcessed: true };
    }

    const paymentEnv = this.getPaymentEnv();

    if (paymentRow.provider === 'orange_money') {
      if (!paymentRow.provider_session_id) {
        return {
          ok: false,
          status: 409,
          code: 'ORANGE_MONEY_NOT_CONFIGURED',
          error: 'Aucun pay_token Orange Money associé à cette commande.',
        };
      }
      const res = await checkOrangeMoneyTransactionStatus(
        {
          clientId: paymentEnv.ORANGE_MONEY_CLIENT_ID || '',
          clientSecret: paymentEnv.ORANGE_MONEY_CLIENT_SECRET || '',
          envMode: paymentEnv.ORANGE_MONEY_ENV,
        },
        {
          orderReference: paymentRow.order_reference,
          amountFcfa: paymentRow.amount_fcfa,
          payToken: paymentRow.provider_session_id,
        },
        this.options.fetchFn
      );
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          code: res.code,
          error: redactSensitiveValues(res.error, paymentEnv),
        };
      }

      if (res.status === 'SUCCESS') {
        if (res.txnid) {
          await this.db.run('UPDATE payments SET provider_capture_id = ? WHERE id = ?', [
            res.txnid,
            paymentRow.id,
          ]);
        }
        const fulfilled = await this.fulfillSucceededPayment(paymentRow.id, this.nowIso());
        return { ok: true, payment: fulfilled, alreadyProcessed: false };
      }
      if (res.status === 'EXPIRED') {
        const updated = await this.markPaymentFailed(
          paymentRow.id,
          'expired',
          'Session Orange Money expirée.'
        );
        return { ok: true, payment: updated, alreadyProcessed: false };
      }
      if (res.status === 'FAILED') {
        const updated = await this.markPaymentFailed(
          paymentRow.id,
          'failed',
          'Paiement Orange Money refusé ou annulé.'
        );
        return { ok: true, payment: updated, alreadyProcessed: false };
      }
      return { ok: true, payment: mapPaymentRow(paymentRow), alreadyProcessed: false };
    }

    if (paymentRow.provider === 'paypal') {
      if (!paymentRow.provider_session_id) {
        return {
          ok: false,
          status: 409,
          code: 'PAYPAL_NOT_CONFIGURED',
          error: 'Aucun Order ID PayPal associé à cette commande.',
        };
      }

      const meta = safeJsonParse<{
        currencyCode?: string;
        expectedProviderAmount?: number;
        environment?: string;
      }>(paymentRow.metadata_json, {});
      const expectedCurrency = (
        meta.currencyCode || resolvePayPalCheckoutCurrency(undefined, paymentEnv.PAYPAL_CURRENCY)
      )
        .trim()
        .toUpperCase();
      const expectedProviderAmount =
        typeof meta.expectedProviderAmount === 'number' &&
        Number.isFinite(meta.expectedProviderAmount)
          ? meta.expectedProviderAmount
          : paymentRow.amount_fcfa;

      const storedEnv: 'sandbox' | 'live' | undefined =
        meta.environment === 'live'
          ? 'live'
          : meta.environment === 'sandbox'
            ? 'sandbox'
            : undefined;
      const pp = resolvePayPalCredentials(paymentEnv, storedEnv);
      const ppLabel = pp.environment === 'live' ? 'PayPal Live' : 'PayPal Sandbox';

      const orderRes = await getPayPalOrder(
        {
          clientId: pp.clientId,
          clientSecret: pp.clientSecret,
          envMode: pp.environment,
        },
        paymentRow.provider_session_id,
        this.options.fetchFn
      );
      if (!orderRes.ok) {
        return {
          ok: false,
          status: orderRes.status,
          code: orderRes.code,
          error: redactSensitiveValues(orderRes.error, paymentEnv),
        };
      }

      if (
        orderRes.referenceId &&
        orderRes.referenceId !== paymentRow.order_reference
      ) {
        await this.markPaymentFailed(
          paymentRow.id,
          'failed',
          `Référence ${ppLabel} incohérente (${orderRes.referenceId}).`
        );
        return {
          ok: false,
          status: 400,
          code: 'PAYMENT_TAMPER_DETECTED',
          error: `Incohérence de référence détectée sur la commande ${ppLabel}.`,
        };
      }

      if (
        orderRes.currency !== expectedCurrency ||
        Math.abs(orderRes.amountValue - expectedProviderAmount) > 0.01
      ) {
        await this.markPaymentFailed(
          paymentRow.id,
          'failed',
          `Montant ou devise ${ppLabel} incohérent (${orderRes.amountValue} ${orderRes.currency}).`
        );
        return {
          ok: false,
          status: 400,
          code: 'PAYMENT_TAMPER_DETECTED',
          error: `Incohérence de montant ou devise détectée sur la commande ${ppLabel}.`,
        };
      }

      if (orderRes.status === 'APPROVED') {
        const capRes = await capturePayPalOrder(
          {
            clientId: pp.clientId,
            clientSecret: pp.clientSecret,
            envMode: pp.environment,
          },
          paymentRow.provider_session_id,
          this.options.fetchFn
        );
        if (!capRes.ok) {
          return {
            ok: false,
            status: capRes.status,
            code: capRes.code,
            error: redactSensitiveValues(capRes.error, paymentEnv),
          };
        }
        if (
          capRes.referenceId &&
          capRes.referenceId !== paymentRow.order_reference
        ) {
          await this.markPaymentFailed(
            paymentRow.id,
            'failed',
            `Référence capture ${ppLabel} incohérente (${capRes.referenceId}).`
          );
          return {
            ok: false,
            status: 400,
            code: 'PAYMENT_TAMPER_DETECTED',
            error: `Incohérence de référence détectée après capture ${ppLabel}.`,
          };
        }
        if (
          capRes.currency !== expectedCurrency ||
          Math.abs(capRes.amountValue - expectedProviderAmount) > 0.01
        ) {
          await this.markPaymentFailed(
            paymentRow.id,
            'failed',
            `Capture ${ppLabel} incohérente (${capRes.amountValue} ${capRes.currency}).`
          );
          return {
            ok: false,
            status: 400,
            code: 'PAYMENT_TAMPER_DETECTED',
            error: `Incohérence détectée après capture ${ppLabel}.`,
          };
        }
        const captureCompleted =
          capRes.status === 'COMPLETED' &&
          (!capRes.captureStatus || capRes.captureStatus === 'COMPLETED') &&
          Boolean(capRes.captureId);
        if (captureCompleted) {
          const dupCapture = await this.findDuplicatePayPalCapture(
            capRes.captureId!,
            paymentRow.id
          );
          if (dupCapture) {
            await this.markPaymentFailed(
              paymentRow.id,
              'failed',
              `Capture ${ppLabel} déjà utilisée par une autre commande (${dupCapture.order_reference}).`
            );
            return {
              ok: false,
              status: 409,
              code: 'DUPLICATE_CAPTURE_DETECTED',
              error: 'Cette transaction PayPal a déjà été rattachée à une autre commande.',
            };
          }
          const paidAtIso = capRes.createTime || this.nowIso();
          await this.recordPayPalCaptureDetails(paymentRow, {
            orderId: paymentRow.provider_session_id,
            captureId: capRes.captureId,
            currencyCode: capRes.currency,
            amountValue: capRes.amountValue,
            paidAtIso,
            environment: pp.environment,
          });
          const fulfilled = await this.fulfillSucceededPayment(paymentRow.id, paidAtIso);
          return {
            ok: true,
            payment: fulfilled,
            alreadyProcessed: false,
            message: `Paiement ${ppLabel} vérifié et capturé avec succès. Votre abonnement est maintenant actif.`,
          };
        }
        if (capRes.captureStatus === 'DECLINED' || capRes.captureStatus === 'FAILED') {
          const updated = await this.markPaymentFailed(
            paymentRow.id,
            'failed',
            `Paiement ${ppLabel} refusé lors de la capture.`
          );
          return {
            ok: true,
            payment: updated,
            alreadyProcessed: false,
            message:
              'Paiement PayPal refusé lors de la capture. Aucun abonnement n’a été activé.',
          };
        }
        return {
          ok: true,
          payment: mapPaymentRow(paymentRow),
          alreadyProcessed: false,
          message: `Capture ${ppLabel} en attente de confirmation finale. L’abonnement sera activé dès validation complète.`,
        };
      }

      if (orderRes.status === 'COMPLETED') {
        const alreadyCapturedCleanly =
          (!orderRes.captureStatus || orderRes.captureStatus === 'COMPLETED') &&
          Boolean(orderRes.captureId);
        if (alreadyCapturedCleanly) {
          const dupCapture = await this.findDuplicatePayPalCapture(
            orderRes.captureId!,
            paymentRow.id
          );
          if (dupCapture) {
            await this.markPaymentFailed(
              paymentRow.id,
              'failed',
              `Capture ${ppLabel} déjà utilisée par une autre commande (${dupCapture.order_reference}).`
            );
            return {
              ok: false,
              status: 409,
              code: 'DUPLICATE_CAPTURE_DETECTED',
              error: 'Cette transaction PayPal a déjà été rattachée à une autre commande.',
            };
          }
          const paidAtIso = orderRes.createTime || this.nowIso();
          await this.recordPayPalCaptureDetails(paymentRow, {
            orderId: paymentRow.provider_session_id,
            captureId: orderRes.captureId,
            currencyCode: orderRes.currency,
            amountValue: orderRes.amountValue,
            paidAtIso,
            environment: pp.environment,
          });
          const fulfilled = await this.fulfillSucceededPayment(paymentRow.id, paidAtIso);
          return {
            ok: true,
            payment: fulfilled,
            alreadyProcessed: false,
            message: `Paiement ${ppLabel} vérifié et confirmé. Votre abonnement est maintenant actif.`,
          };
        }
        return {
          ok: true,
          payment: mapPaymentRow(paymentRow),
          alreadyProcessed: false,
          message: `Commande ${ppLabel} en attente de capture complète côté serveur. Aucun abonnement activé.`,
        };
      }

      if (orderRes.status === 'VOIDED') {
        const updated = await this.markPaymentFailed(
          paymentRow.id,
          'failed',
          `Paiement ${ppLabel} annulé (VOIDED).`
        );
        return {
          ok: true,
          payment: updated,
          alreadyProcessed: false,
          message: 'La commande PayPal a été annulée. Aucun abonnement n’a été activé.',
        };
      }

      return {
        ok: true,
        payment: mapPaymentRow(paymentRow),
        alreadyProcessed: false,
        message: `Paiement non encore approuvé sur ${ppLabel}. Veuillez approuver le paiement sur PayPal avant de vérifier.`,
      };
    }

    if (!paymentRow.provider_session_id) {
      return {
        ok: false,
        status: 409,
        code: 'WAVE_NOT_CONFIGURED',
        error:
          'Configuration Wave nécessaire : aucune session Wave Checkout n’a été créée pour cette commande tant que WAVE_API_KEY n’est pas configurée côté serveur.',
      };
    }

    const waveRes = await fetchWaveCheckoutSession(
      paymentEnv.WAVE_API_KEY || '',
      paymentRow.provider_session_id,
      this.options.fetchFn
    );
    if (!waveRes.ok) {
      return {
        ok: false,
        status: waveRes.status,
        code: waveRes.code,
        error: redactSensitiveValues(waveRes.error, paymentEnv),
      };
    }

    const remote = waveRes.session;
    const remoteAmount = Math.round(Number(remote.amount));
    if (remote.currency !== 'XOF' || remoteAmount !== paymentRow.amount_fcfa) {
      await this.markPaymentFailed(
        paymentRow.id,
        'failed',
        `Montant ou devise Wave incohérent (${remote.amount} ${remote.currency}).`
      );
      return {
        ok: false,
        status: 400,
        code: 'PAYMENT_TAMPER_DETECTED',
        error: 'Incohérence de montant ou de devise détectée lors de la vérification Wave.',
      };
    }

    if (remote.payment_status === 'succeeded' || remote.checkout_status === 'complete') {
      const fulfilled = await this.fulfillSucceededPayment(
        paymentRow.id,
        remote.when_completed || this.nowIso()
      );
      return { ok: true, payment: fulfilled, alreadyProcessed: false };
    }

    if (remote.checkout_status === 'expired') {
      const updated = await this.markPaymentFailed(
        paymentRow.id,
        'expired',
        'Session de paiement Wave expirée.'
      );
      return { ok: true, payment: updated, alreadyProcessed: false };
    }

    if (remote.payment_status === 'cancelled') {
      const updated = await this.markPaymentFailed(
        paymentRow.id,
        'failed',
        remote.last_payment_error?.message || 'Paiement Wave annulé ou refusé.'
      );
      return { ok: true, payment: updated, alreadyProcessed: false };
    }

    return { ok: true, payment: mapPaymentRow(paymentRow), alreadyProcessed: false };
  }

  private async findUserPayPalPayment(
    userId: string,
    lookup: { paymentId?: string; orderReference?: string; providerOrderId?: string }
  ): Promise<PaymentRow | null> {
    if (lookup.paymentId?.trim()) {
      return this.db.get<PaymentRow>(
        `SELECT * FROM payments WHERE id = ? AND user_id = ? AND provider = 'paypal'`,
        [lookup.paymentId.trim(), userId]
      );
    }
    if (lookup.orderReference?.trim()) {
      return this.db.get<PaymentRow>(
        `SELECT * FROM payments WHERE order_reference = ? AND user_id = ? AND provider = 'paypal'`,
        [lookup.orderReference.trim(), userId]
      );
    }
    if (lookup.providerOrderId?.trim()) {
      return this.db.get<PaymentRow>(
        `SELECT * FROM payments WHERE provider_session_id = ? AND user_id = ? AND provider = 'paypal'`,
        [lookup.providerOrderId.trim(), userId]
      );
    }
    return null;
  }

  private async findDuplicatePayPalCapture(
    captureId: string,
    excludePaymentId: string
  ): Promise<{ id: string; order_reference: string } | null> {
    if (!captureId.trim()) return null;
    return this.db.get<{ id: string; order_reference: string }>(
      `SELECT id, order_reference FROM payments
       WHERE provider = 'paypal' AND provider_capture_id = ? AND id != ?
         AND status IN ('succeeded', 'refunded')
       LIMIT 1`,
      [captureId.trim(), excludePaymentId]
    );
  }

  private async recordPayPalCaptureDetails(
    paymentRow: PaymentRow,
    details: {
      orderId: string;
      captureId: string | null;
      currencyCode: string;
      amountValue: number;
      paidAtIso: string;
      environment: 'sandbox' | 'live';
    }
  ): Promise<void> {
    const existingMeta = safeJsonParse<Record<string, unknown>>(paymentRow.metadata_json, {});
    const nextMeta = {
      ...existingMeta,
      paypalOrderId: details.orderId,
      paypalCaptureId: details.captureId,
      paidCurrency: details.currencyCode,
      paidAmount: details.amountValue,
      planCode: paymentRow.plan_code,
      paidAt: details.paidAtIso,
      environment: details.environment,
    };
    await this.db.run(
      `UPDATE payments
       SET provider_capture_id = COALESCE(?, provider_capture_id),
           metadata_json = ?,
           updated_at = ?
       WHERE id = ?`,
      [details.captureId, JSON.stringify(nextMeta), this.nowIso(), paymentRow.id]
    );
  }

  /**
   * Server-side PayPal Sandbox verification + capture on checkout return (or explicit user check).
   * NEVER trusts browser query flags alone — always fetches/captures via PayPal REST Sandbox API.
   */
  async capturePayPalPaymentForUser(
    userId: string,
    lookup: { paymentId?: string; orderReference?: string; providerOrderId?: string }
  ): Promise<{ ok: true; payment: PaymentRecord; alreadyProcessed: boolean; message?: string } | ServiceFailure> {
    if (!lookup.paymentId?.trim() && !lookup.orderReference?.trim() && !lookup.providerOrderId?.trim()) {
      return {
        ok: false,
        status: 400,
        code: 'PAYPAL_REFERENCE_REQUIRED',
        error: 'Référence de commande PayPal manquante pour la vérification serveur.',
      };
    }

    const paymentRow = await this.findUserPayPalPayment(userId, lookup);
    if (!paymentRow) {
      return {
        ok: false,
        status: 404,
        code: 'PAYMENT_NOT_FOUND',
        error: 'Commande PayPal introuvable pour ce compte client.',
      };
    }

    if (paymentRow.status === 'succeeded') {
      return {
        ok: true,
        payment: mapPaymentRow(paymentRow),
        alreadyProcessed: true,
        message: 'Paiement PayPal déjà vérifié et abonnement actif.',
      };
    }

    if (paymentRow.status === 'refunded') {
      return {
        ok: false,
        status: 409,
        code: 'PAYMENT_REFUNDED',
        error: 'Cette transaction PayPal a été remboursée.',
      };
    }

    return this.verifyPaymentStatus(userId, paymentRow.id);
  }

  /**
   * Records user cancellation on return from PayPal (`cancel_url`) after confirming the order
   * was NOT already completed on PayPal Sandbox.
   */
  async cancelPayPalPaymentForUser(
    userId: string,
    lookup: { paymentId?: string; orderReference?: string; providerOrderId?: string }
  ): Promise<{ ok: true; payment: PaymentRecord; message: string } | ServiceFailure> {
    if (!lookup.paymentId?.trim() && !lookup.orderReference?.trim() && !lookup.providerOrderId?.trim()) {
      return {
        ok: false,
        status: 400,
        code: 'PAYPAL_REFERENCE_REQUIRED',
        error: 'Référence de commande PayPal manquante.',
      };
    }

    const paymentRow = await this.findUserPayPalPayment(userId, lookup);
    if (!paymentRow) {
      return {
        ok: false,
        status: 404,
        code: 'PAYMENT_NOT_FOUND',
        error: 'Commande PayPal introuvable pour ce compte client.',
      };
    }

    if (paymentRow.status === 'succeeded') {
      return {
        ok: false,
        status: 409,
        code: 'PAYMENT_ALREADY_COMPLETED',
        error: 'Ce paiement PayPal a déjà été confirmé et ne peut pas être annulé.',
      };
    }

    const paymentEnv = this.getPaymentEnv();
    const cancelMeta = safeJsonParse<{ environment?: string }>(paymentRow.metadata_json, {});
    const storedEnv: 'sandbox' | 'live' | undefined =
      cancelMeta.environment === 'live'
        ? 'live'
        : cancelMeta.environment === 'sandbox'
          ? 'sandbox'
          : undefined;
    const pp = resolvePayPalCredentials(paymentEnv, storedEnv);
    if (paymentRow.provider_session_id && pp.configured) {
      const orderRes = await getPayPalOrder(
        {
          clientId: pp.clientId,
          clientSecret: pp.clientSecret,
          envMode: pp.environment,
        },
        paymentRow.provider_session_id,
        this.options.fetchFn
      );
      if (orderRes.ok && orderRes.status === 'COMPLETED') {
        return {
          ok: false,
          status: 409,
          code: 'PAYMENT_ALREADY_COMPLETED',
          error: `Ce paiement PayPal est déjà validé côté PayPal ${pp.environment === 'live' ? 'Live' : 'Sandbox'}.`,
        };
      }
    }

    const updated = await this.markPaymentFailed(
      paymentRow.id,
      'failed',
      'Paiement PayPal annulé par l’utilisateur avant capture.'
    );
    if (paymentRow.subscription_id) {
      await this.db.run(
        `DELETE FROM subscriptions WHERE id = ? AND user_id = ? AND status = 'pending'`,
        [paymentRow.subscription_id, userId]
      );
    }
    return {
      ok: true,
      payment: updated,
      message: 'Paiement PayPal annulé. Aucun abonnement n’a été activé.',
    };
  }

  /**
   * Handles official Wave webhooks (`POST /api/payments/wave/webhook`):
   * - Validates HMAC-SHA256 `Wave-Signature` header (`t=...,v1=...`) over raw body
   * - Stores every event in `payment_events` and prevents double confirmation via `provider_event_id` UNIQUE
   * - Validates exact FCFA amount, XOF currency, and `client_reference` / `provider_session_id`
   */
  async handleWaveWebhook(
    rawBody: string,
    signatureHeader: string | null | undefined
  ): Promise<
    | { ok: true; duplicate?: boolean; status: PaymentStatus | 'ignored'; payment?: PaymentRecord }
    | ServiceFailure
  > {
    const paymentEnv = this.getPaymentEnv();
    if (!paymentEnv.WAVE_WEBHOOK_SECRET?.trim()) {
      return {
        ok: false,
        status: 503,
        code: 'WAVE_WEBHOOK_NOT_CONFIGURED',
        error: 'Configuration Wave nécessaire : WAVE_WEBHOOK_SECRET manquant côté serveur.',
      };
    }

    const nowSec = Math.floor(this.nowMs() / 1000);
    const sigValid = await verifyWaveWebhookSignature(
      rawBody,
      signatureHeader,
      paymentEnv.WAVE_WEBHOOK_SECRET,
      { nowSeconds: nowSec }
    );

    let event: WaveWebhookEvent | null = null;
    try {
      event = JSON.parse(rawBody) as WaveWebhookEvent;
    } catch {
      event = null;
    }

    const safeRawPayload = redactSensitiveValues(rawBody, paymentEnv).slice(0, 8000);

    if (!sigValid) {
      const auditEventId = genShortId('EVT-INVALID');
      await this.db.run(
        `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
         VALUES (?, NULL, 'wave', ?, ?, 0, ?, ?)`,
        [
          auditEventId,
          `INVALID-${auditEventId}`,
          event?.type || 'unknown',
          safeRawPayload,
          this.nowIso(),
        ]
      );
      return {
        ok: false,
        status: 401,
        code: 'INVALID_WEBHOOK_SIGNATURE',
        error: 'Signature webhook Wave invalide ou expirée.',
      };
    }

    if (!event || typeof event.id !== 'string' || typeof event.type !== 'string') {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_WEBHOOK_PAYLOAD',
        error: 'Charge utile webhook Wave invalide.',
      };
    }

    // Strict idempotency check
    const existingEvt = await this.db.get<{ id: string; payment_id: string | null }>(
      'SELECT id, payment_id FROM payment_events WHERE provider_event_id = ?',
      [event.id]
    );
    if (existingEvt) {
      const existingPay = existingEvt.payment_id
        ? await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [existingEvt.payment_id])
        : null;
      return {
        ok: true,
        duplicate: true,
        status: existingPay?.status ?? 'ignored',
        payment: existingPay ? mapPaymentRow(existingPay) : undefined,
      };
    }

    const sessionId = event.data?.id || null;
    const clientRef = event.data?.client_reference || null;

    let paymentRow: PaymentRow | null = null;
    if (sessionId) {
      paymentRow = await this.db.get<PaymentRow>(
        'SELECT * FROM payments WHERE provider_session_id = ?',
        [sessionId]
      );
    }
    if (!paymentRow && clientRef) {
      paymentRow = await this.db.get<PaymentRow>(
        'SELECT * FROM payments WHERE order_reference = ?',
        [clientRef]
      );
    }

    if (!paymentRow) {
      await this.db.run(
        `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
         VALUES (?, NULL, 'wave', ?, ?, 1, ?, ?)`,
        [genShortId('EVT'), event.id, event.type, safeRawPayload, this.nowIso()]
      );
      return { ok: true, status: 'ignored' };
    }

    // Record valid signed event before mutating state
    await this.db.run(
      `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
       VALUES (?, ?, 'wave', ?, ?, 1, ?, ?)`,
      [genShortId('EVT'), paymentRow.id, event.id, event.type, safeRawPayload, this.nowIso()]
    );

    const isCompletedEvent =
      event.type === 'checkout.session.completed' || event.data?.payment_status === 'succeeded';
    const isFailedEvent =
      event.type === 'checkout.session.payment_failed' || event.data?.payment_status === 'cancelled';
    const isExpiredEvent =
      event.type === 'checkout.session.expired' || event.data?.checkout_status === 'expired';

    if (isCompletedEvent) {
      const amountNum = Math.round(Number(event.data?.amount));
      const currency = String(event.data?.currency ?? '').toUpperCase();
      if (!Number.isFinite(amountNum) || amountNum !== paymentRow.amount_fcfa || currency !== 'XOF') {
        await this.markPaymentFailed(
          paymentRow.id,
          'failed',
          `Rejet sécurité : montant webhook (${event.data?.amount} ${currency}) différent de la commande (${paymentRow.amount_fcfa} XOF).`
        );
        return {
          ok: false,
          status: 400,
          code: 'PAYMENT_TAMPER_DETECTED',
          error: 'Montant ou devise Wave incohérent avec la commande serveur.',
        };
      }

      if (paymentRow.status === 'succeeded') {
        return { ok: true, duplicate: true, status: 'succeeded', payment: mapPaymentRow(paymentRow) };
      }

      const updated = await this.fulfillSucceededPayment(paymentRow.id, this.nowIso());
      return { ok: true, status: 'succeeded', payment: updated };
    }

    if (isExpiredEvent) {
      const updated = await this.markPaymentFailed(
        paymentRow.id,
        'expired',
        'Session de paiement Wave expirée.'
      );
      return { ok: true, status: 'expired', payment: updated };
    }

    if (isFailedEvent) {
      const reason =
        event.data?.last_payment_error?.message ||
        event.data?.last_payment_error?.code ||
        'Paiement Wave refusé ou annulé.';
      const updated = await this.markPaymentFailed(paymentRow.id, 'failed', reason);
      return { ok: true, status: 'failed', payment: updated };
    }

    return { ok: true, status: paymentRow.status, payment: mapPaymentRow(paymentRow) };
  }

  /**
   * Parses either JSON or `application/x-www-form-urlencoded` (including nested bracket keys)
   */
  private parseWebhookPayload(rawBody: string, contentType?: string): Record<string, unknown> {
    const trimmed = rawBody.trim();
    if (!trimmed) return {};
    if ((contentType && contentType.includes('application/json')) || trimmed.startsWith('{')) {
      try {
        return JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        // fall through to URLSearchParams
      }
    }
    const params = new URLSearchParams(trimmed);
    const root: Record<string, unknown> = {};
    for (const [rawKey, value] of params.entries()) {
      const bracketMatch = rawKey.match(/^([^\[]+)((?:\[[^\]]*\])+)$/);
      if (!bracketMatch) {
        root[rawKey] = value;
      } else {
        const parts = [
          bracketMatch[1],
          ...Array.from(bracketMatch[2].matchAll(/\[([^\]]*)\]/g)).map((m) => m[1]),
        ].filter(Boolean);
        let cur: Record<string, unknown> = root;
        for (let i = 0; i < parts.length - 1; i += 1) {
          const p = parts[i];
          if (!cur[p] || typeof cur[p] !== 'object') {
            cur[p] = {};
          }
          cur = cur[p] as Record<string, unknown>;
        }
        cur[parts[parts.length - 1]] = value;
      }
    }
    return root;
  }

  /**
   * Unified cryptographic webhook / notification handler for the 3 supported providers:
   * - `wave` (HMAC-SHA256 `Wave-Signature`)
   * - `orange_money` (constant-time `notif_token` verification + mandatory `/transactionstatus` API check)
   * - `paypal` (official `/v1/notifications/verify-webhook-signature` + server-side `/capture`)
   */
  async handleProviderWebhook(
    provider: PaymentProviderCode,
    rawBody: string,
    headers: Record<string, string | undefined>,
    forcedPayPalEnv?: 'sandbox' | 'live'
  ): Promise<
    | { ok: true; duplicate?: boolean; status: PaymentStatus | 'ignored'; payment?: PaymentRecord }
    | ServiceFailure
  > {
    if (provider === 'wave') {
      return this.handleWaveWebhook(rawBody, headers['wave-signature']);
    }

    const paymentEnv = this.getPaymentEnv();
    const safeRawPayload = redactSensitiveValues(rawBody, paymentEnv).slice(0, 8000);
    const payload = this.parseWebhookPayload(rawBody, headers['content-type']);

    if (provider === 'orange_money') {
      const clientId = paymentEnv.ORANGE_MONEY_CLIENT_ID?.trim() || '';
      const clientSecret = paymentEnv.ORANGE_MONEY_CLIENT_SECRET?.trim() || '';
      const merchantKey = paymentEnv.ORANGE_MONEY_MERCHANT_KEY?.trim() || '';
      if (!clientId || !clientSecret || !merchantKey) {
        return {
          ok: false,
          status: 503,
          code: 'ORANGE_MONEY_NOT_CONFIGURED',
          error: 'Configuration Orange Money Sénégal requise côté serveur.',
        };
      }

      const notifToken = typeof payload.notif_token === 'string' ? payload.notif_token.trim() : '';
      const statusStr = String(payload.status || 'UNKNOWN').toUpperCase();
      const orderId = typeof payload.order_id === 'string' ? payload.order_id.trim() : '';
      const payToken = typeof payload.pay_token === 'string' ? payload.pay_token.trim() : '';

      let paymentRow: PaymentRow | null = null;
      if (orderId) {
        paymentRow = await this.db.get<PaymentRow>(
          `SELECT * FROM payments WHERE order_reference = ? AND provider = 'orange_money'`,
          [orderId]
        );
      }
      if (!paymentRow && payToken) {
        paymentRow = await this.db.get<PaymentRow>(
          `SELECT * FROM payments WHERE provider_session_id = ? AND provider = 'orange_money'`,
          [payToken]
        );
      }
      if (!paymentRow && notifToken) {
        const candidates = await this.db.all<PaymentRow>(
          `SELECT * FROM payments WHERE provider = 'orange_money' ORDER BY created_at DESC LIMIT 100`
        );
        for (const candidate of candidates) {
          const meta = safeJsonParse<{ notifToken?: string }>(candidate.metadata_json, {});
          if (meta.notifToken && constantTimeStringEqual(meta.notifToken, notifToken)) {
            paymentRow = candidate;
            break;
          }
        }
      }

      const storedMeta = paymentRow
        ? safeJsonParse<{ notifToken?: string }>(paymentRow.metadata_json, {})
        : {};
      const validNotifToken = Boolean(
        paymentRow &&
          storedMeta.notifToken &&
          notifToken &&
          constantTimeStringEqual(storedMeta.notifToken, notifToken)
      );

      if (!validNotifToken || !paymentRow) {
        const auditId = genShortId('EVT-INVALID');
        await this.db.run(
          `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
           VALUES (?, ?, 'orange_money', ?, ?, 0, ?, ?)`,
          [auditId, paymentRow?.id ?? null, `INVALID-${auditId}`, statusStr, safeRawPayload, this.nowIso()]
        );
        return {
          ok: false,
          status: 401,
          code: 'INVALID_WEBHOOK_SIGNATURE',
          error: 'Jeton notif_token Orange Money invalide ou absent.',
        };
      }

      const eventKey = `om:${paymentRow.id}:${notifToken}:${statusStr}`;
      const existingEvt = await this.db.get<{ id: string; payment_id: string | null }>(
        'SELECT id, payment_id FROM payment_events WHERE provider_event_id = ?',
        [eventKey]
      );
      if (existingEvt) {
        const existingPay = existingEvt.payment_id
          ? await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [existingEvt.payment_id])
          : null;
        return {
          ok: true,
          duplicate: true,
          status: existingPay?.status ?? 'ignored',
          payment: existingPay ? mapPaymentRow(existingPay) : undefined,
        };
      }

      if (!paymentRow.provider_session_id) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_WEBHOOK_PAYLOAD',
          error: 'Aucun pay_token enregistré pour cette commande Orange Money.',
        };
      }

      // Mandatory server-to-server status verification with Orange Money API
      const checkRes = await checkOrangeMoneyTransactionStatus(
        { clientId, clientSecret, envMode: paymentEnv.ORANGE_MONEY_ENV },
        {
          orderReference: paymentRow.order_reference,
          amountFcfa: paymentRow.amount_fcfa,
          payToken: paymentRow.provider_session_id,
        },
        this.options.fetchFn
      );
      if (!checkRes.ok) {
        return {
          ok: false,
          status: checkRes.status,
          code: checkRes.code,
          error: redactSensitiveValues(checkRes.error, paymentEnv),
        };
      }

      await this.db.run(
        `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
         VALUES (?, ?, 'orange_money', ?, ?, 1, ?, ?)`,
        [genShortId('EVT'), paymentRow.id, eventKey, checkRes.status, safeRawPayload, this.nowIso()]
      );

      if (checkRes.status === 'SUCCESS') {
        if (checkRes.txnid) {
          await this.db.run('UPDATE payments SET provider_capture_id = ? WHERE id = ?', [
            checkRes.txnid,
            paymentRow.id,
          ]);
        }
        const fulfilled = await this.fulfillSucceededPayment(paymentRow.id, this.nowIso());
        return { ok: true, status: 'succeeded', payment: fulfilled };
      }

      if (checkRes.status === 'EXPIRED') {
        const updated = await this.markPaymentFailed(
          paymentRow.id,
          'expired',
          'Session de paiement Orange Money expirée.'
        );
        return { ok: true, status: 'expired', payment: updated };
      }

      if (checkRes.status === 'FAILED') {
        const updated = await this.markPaymentFailed(
          paymentRow.id,
          'failed',
          'Paiement Orange Money refusé ou annulé.'
        );
        return { ok: true, status: 'failed', payment: updated };
      }

      return { ok: true, status: paymentRow.status, payment: mapPaymentRow(paymentRow) };
    }

    if (provider === 'paypal') {
      const pp = resolvePayPalCredentials(paymentEnv, forcedPayPalEnv);
      const ppLabel = pp.environment === 'live' ? 'PayPal Live' : 'PayPal Sandbox';
      if (!pp.configured || !pp.webhookId) {
        const missingWebhook =
          pp.environment === 'live' ? 'PAYPAL_LIVE_WEBHOOK_ID' : 'PAYPAL_WEBHOOK_ID';
        const missing = [...pp.missingKeys, ...(pp.webhookId ? [] : [missingWebhook])];
        return {
          ok: false,
          status: 503,
          code: 'PAYPAL_NOT_CONFIGURED',
          error: `Configuration ${ppLabel} requise côté serveur (${missing.join(', ')}).`,
        };
      }

      const eventType = String(payload.event_type || 'unknown');
      const sigValid = await verifyPayPalWebhookSignature(
        {
          clientId: pp.clientId,
          clientSecret: pp.clientSecret,
          webhookId: pp.webhookId,
          envMode: pp.environment,
        },
        headers,
        payload,
        this.options.fetchFn
      );

      if (!sigValid) {
        const auditId = genShortId('EVT-INVALID');
        await this.db.run(
          `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
           VALUES (?, NULL, 'paypal', ?, ?, 0, ?, ?)`,
          [auditId, `INVALID-${auditId}`, eventType, safeRawPayload, this.nowIso()]
        );
        return {
          ok: false,
          status: 401,
          code: 'INVALID_WEBHOOK_SIGNATURE',
          error: 'Signature webhook PayPal invalide ou non vérifiée.',
        };
      }

      const eventId = typeof payload.id === 'string' ? payload.id.trim() : '';
      if (!eventId) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_WEBHOOK_PAYLOAD',
          error: 'Identifiant événement PayPal manquant.',
        };
      }

      const existingEvt = await this.db.get<{ id: string; payment_id: string | null }>(
        'SELECT id, payment_id FROM payment_events WHERE provider_event_id = ?',
        [eventId]
      );
      if (existingEvt) {
        const existingPay = existingEvt.payment_id
          ? await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [existingEvt.payment_id])
          : null;
        return {
          ok: true,
          duplicate: true,
          status: existingPay?.status ?? 'ignored',
          payment: existingPay ? mapPaymentRow(existingPay) : undefined,
        };
      }

      const resource = (payload.resource ?? {}) as Record<string, unknown>;
      const supplementary = (resource.supplementary_data ?? {}) as Record<string, unknown>;
      const relatedIds = (supplementary.related_ids ?? {}) as Record<string, unknown>;
      const resourceUnits = Array.isArray(resource.purchase_units)
        ? (resource.purchase_units as Array<Record<string, unknown>>)
        : [];
      const relatedOrderId =
        typeof relatedIds.order_id === 'string'
          ? relatedIds.order_id
          : typeof resource.id === 'string' && eventType.startsWith('CHECKOUT.ORDER')
            ? resource.id
            : null;
      const customId =
        typeof resource.custom_id === 'string'
          ? resource.custom_id
          : typeof resourceUnits[0]?.custom_id === 'string'
            ? resourceUnits[0].custom_id
            : typeof resourceUnits[0]?.reference_id === 'string'
              ? resourceUnits[0].reference_id
              : null;
      const resourceCaptureId =
        typeof relatedIds.capture_id === 'string'
          ? relatedIds.capture_id
          : typeof resource.id === 'string' && eventType.startsWith('PAYMENT.CAPTURE')
            ? resource.id
            : null;

      let paymentRow: PaymentRow | null = null;
      if (relatedOrderId) {
        paymentRow = await this.db.get<PaymentRow>(
          `SELECT * FROM payments WHERE provider_session_id = ? AND provider = 'paypal'`,
          [relatedOrderId]
        );
      }
      if (!paymentRow && resourceCaptureId) {
        paymentRow = await this.db.get<PaymentRow>(
          `SELECT * FROM payments WHERE provider_capture_id = ? AND provider = 'paypal'`,
          [resourceCaptureId]
        );
      }
      if (!paymentRow && customId) {
        paymentRow = await this.db.get<PaymentRow>(
          `SELECT * FROM payments WHERE order_reference = ? AND provider = 'paypal'`,
          [customId]
        );
      }

      if (!paymentRow) {
        await this.db.run(
          `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
           VALUES (?, NULL, 'paypal', ?, ?, 1, ?, ?)`,
          [genShortId('EVT'), eventId, eventType, safeRawPayload, this.nowIso()]
        );
        return { ok: true, status: 'ignored' };
      }

      await this.db.run(
        `INSERT INTO payment_events (id, payment_id, provider, provider_event_id, event_type, signature_valid, raw_payload, processed_at)
         VALUES (?, ?, 'paypal', ?, ?, 1, ?, ?)`,
        [genShortId('EVT'), paymentRow.id, eventId, eventType, safeRawPayload, this.nowIso()]
      );

      const meta = safeJsonParse<{
        currencyCode?: string;
        expectedProviderAmount?: number;
        environment?: string;
      }>(paymentRow.metadata_json, {});
      if (meta.environment && meta.environment !== pp.environment) {
        return {
          ok: false,
          status: 400,
          code: 'PAYMENT_ENVIRONMENT_MISMATCH',
          error: `Rejet sécurité : webhook ${ppLabel} reçu pour une commande créée en mode ${meta.environment}.`,
        };
      }
      const expectedCurrency = (
        meta.currencyCode || resolvePayPalCheckoutCurrency(undefined, pp.currency)
      )
        .trim()
        .toUpperCase();
      const expectedProviderAmount =
        typeof meta.expectedProviderAmount === 'number' &&
        Number.isFinite(meta.expectedProviderAmount)
          ? meta.expectedProviderAmount
          : paymentRow.amount_fcfa;

      if (eventType === 'CHECKOUT.ORDER.APPROVED' && paymentRow.provider_session_id) {
        const capRes = await capturePayPalOrder(
          { clientId: pp.clientId, clientSecret: pp.clientSecret, envMode: pp.environment },
          paymentRow.provider_session_id,
          this.options.fetchFn
        );
        if (!capRes.ok) {
          return {
            ok: false,
            status: capRes.status,
            code: capRes.code,
            error: redactSensitiveValues(capRes.error, paymentEnv),
          };
        }
        if (
          capRes.referenceId &&
          capRes.referenceId !== paymentRow.order_reference
        ) {
          await this.markPaymentFailed(
            paymentRow.id,
            'failed',
            `Rejet sécurité ${ppLabel} : référence (${capRes.referenceId}) incohérente.`
          );
          return {
            ok: false,
            status: 400,
            code: 'PAYMENT_TAMPER_DETECTED',
            error: `Référence ${ppLabel} incohérente avec la commande serveur.`,
          };
        }
        if (
          capRes.currency !== expectedCurrency ||
          Math.abs(capRes.amountValue - expectedProviderAmount) > 0.01
        ) {
          await this.markPaymentFailed(
            paymentRow.id,
            'failed',
            `Rejet sécurité ${ppLabel} : montant (${capRes.amountValue} ${capRes.currency}) incohérent.`
          );
          return {
            ok: false,
            status: 400,
            code: 'PAYMENT_TAMPER_DETECTED',
            error: `Montant ou devise ${ppLabel} incohérent avec la commande serveur.`,
          };
        }
        if (
          capRes.status === 'COMPLETED' &&
          (!capRes.captureStatus || capRes.captureStatus === 'COMPLETED') &&
          capRes.captureId
        ) {
          const dupCapture = await this.findDuplicatePayPalCapture(
            capRes.captureId,
            paymentRow.id
          );
          if (dupCapture) {
            return {
              ok: false,
              status: 409,
              code: 'DUPLICATE_CAPTURE_DETECTED',
              error: 'Capture PayPal déjà rattachée à une autre commande.',
            };
          }
          const paidAtIso = capRes.createTime || this.nowIso();
          await this.recordPayPalCaptureDetails(paymentRow, {
            orderId: paymentRow.provider_session_id,
            captureId: capRes.captureId,
            currencyCode: capRes.currency,
            amountValue: capRes.amountValue,
            paidAtIso,
            environment: pp.environment,
          });
          const fulfilled = await this.fulfillSucceededPayment(paymentRow.id, paidAtIso);
          return { ok: true, status: 'succeeded', payment: fulfilled };
        }
      }

      if (eventType === 'PAYMENT.CAPTURE.COMPLETED') {
        const resourceStatus =
          typeof resource.status === 'string' ? resource.status.toUpperCase() : '';
        if (resourceStatus && resourceStatus !== 'COMPLETED') {
          return { ok: true, status: paymentRow.status, payment: mapPaymentRow(paymentRow) };
        }
        if (!resourceCaptureId) {
          return {
            ok: false,
            status: 400,
            code: 'INVALID_WEBHOOK_PAYLOAD',
            error: `Identifiant de capture ${ppLabel} manquant.`,
          };
        }
        if (customId && customId !== paymentRow.order_reference) {
          await this.markPaymentFailed(
            paymentRow.id,
            'failed',
            `Rejet sécurité ${ppLabel} : référence webhook (${customId}) incohérente.`
          );
          return {
            ok: false,
            status: 400,
            code: 'PAYMENT_TAMPER_DETECTED',
            error: `Référence ${ppLabel} incohérente avec la commande serveur.`,
          };
        }
        const amountObj = (resource.amount ?? {}) as Record<string, unknown>;
        const rawAmountVal = Number(amountObj.value ?? 0);
        const amountVal = Number.isFinite(rawAmountVal) ? Math.round(rawAmountVal * 100) / 100 : 0;
        const currencyVal = String(amountObj.currency_code ?? '').toUpperCase();
        if (
          currencyVal !== expectedCurrency ||
          Math.abs(amountVal - expectedProviderAmount) > 0.01
        ) {
          await this.markPaymentFailed(
            paymentRow.id,
            'failed',
            `Rejet sécurité ${ppLabel} : capture (${amountVal} ${currencyVal}) différente de ${expectedProviderAmount} ${expectedCurrency}.`
          );
          return {
            ok: false,
            status: 400,
            code: 'PAYMENT_TAMPER_DETECTED',
            error: `Montant ou devise ${ppLabel} incohérent avec la commande serveur.`,
          };
        }
        const dupCapture = await this.findDuplicatePayPalCapture(
          resourceCaptureId,
          paymentRow.id
        );
        if (dupCapture) {
          return {
            ok: false,
            status: 409,
            code: 'DUPLICATE_CAPTURE_DETECTED',
            error: 'Capture PayPal déjà rattachée à une autre commande.',
          };
        }
        const paidAtIso =
          typeof resource.create_time === 'string' ? resource.create_time : this.nowIso();
        await this.recordPayPalCaptureDetails(paymentRow, {
          orderId: paymentRow.provider_session_id || relatedOrderId || paymentRow.order_reference,
          captureId: resourceCaptureId,
          currencyCode: currencyVal,
          amountValue: amountVal,
          paidAtIso,
          environment: pp.environment,
        });
        const fulfilled = await this.fulfillSucceededPayment(paymentRow.id, paidAtIso);
        return { ok: true, status: 'succeeded', payment: fulfilled };
      }

      if (eventType === 'PAYMENT.CAPTURE.REFUNDED' || eventType === 'PAYMENT.CAPTURE.REVERSED') {
        const refunded = await this.applyPaymentRefundState(
          paymentRow.id,
          resourceCaptureId || eventId,
          `Remboursement / annulation PayPal (${eventType}).`
        );
        return { ok: true, status: 'refunded', payment: refunded };
      }

      if (eventType === 'PAYMENT.CAPTURE.DENIED' || eventType === 'CHECKOUT.ORDER.VOIDED') {
        const updated = await this.markPaymentFailed(
          paymentRow.id,
          'failed',
          `Paiement PayPal refusé ou annulé (${eventType}).`
        );
        return { ok: true, status: 'failed', payment: updated };
      }

      return { ok: true, status: paymentRow.status, payment: mapPaymentRow(paymentRow) };
    }

    return {
      ok: false,
      status: 400,
      code: 'UNSUPPORTED_PROVIDER',
      error: 'Prestataire de paiement non supporté.',
    };
  }

  private async markPaymentFailed(
    paymentId: string,
    nextStatus: 'failed' | 'expired',
    reason: string
  ): Promise<PaymentRecord> {
    const nowIso = this.nowIso();
    await this.db.run(
      `UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ? AND status NOT IN ('succeeded', 'refunded')`,
      [nextStatus, reason, nowIso, paymentId]
    );
    await this.db.run(
      `UPDATE invoices SET status = ? WHERE payment_id = ? AND status != 'paid'`,
      [nextStatus, paymentId]
    );
    const row = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
    return mapPaymentRow(row!);
  }

  private async fulfillSucceededPayment(paymentId: string, paidAtIso: string): Promise<PaymentRecord> {
    const payment = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (!payment) {
      throw new Error('Payment missing during fulfillment');
    }
    if (payment.status === 'succeeded' || payment.status === 'refunded') {
      return mapPaymentRow(payment);
    }

    const plan = (await this.getPlanByCode(payment.plan_code)) ?? DEFAULT_PLAN_CATALOG[payment.plan_code];
    const meta = safeJsonParse<{ commercialKind?: string; billingCycle?: string }>(
      payment.metadata_json,
      {}
    );
    const isAnnual =
      meta.commercialKind === 'annual_subscription' || meta.billingCycle === 'annual';
    const nowMs = this.nowMs();
    const nowIso = this.nowIso();
    const periodStart = nowIso;
    const periodEnd = addPeriodDaysIso(nowMs, isAnnual ? 365 : 30);

    // Atomic compare-and-swap prevents concurrent webhook + return URL double-fulfillment
    const cas = await this.db.run(
      `UPDATE payments SET status = 'succeeded', paid_at = ?, failure_reason = NULL, updated_at = ?
       WHERE id = ? AND status NOT IN ('succeeded', 'refunded')`,
      [paidAtIso, nowIso, paymentId]
    );
    if (!cas.changes) {
      const current = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
      return mapPaymentRow(current ?? payment);
    }
    await this.db.run(
      `UPDATE invoices SET status = 'paid', paid_at = ? WHERE payment_id = ?`,
      [paidAtIso, paymentId]
    );

    if (payment.payment_kind === 'extra_agent') {
      const subRow = await this.db.get<SubscriptionRow>(
        `SELECT * FROM subscriptions WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
        [payment.user_id]
      );
      if (subRow) {
        const nextExtraQuota = Number(subRow.extra_agents_quota) + Number(payment.extra_agents_delta || 1);
        const nextMonthlyFcfa = plan.monthlyPriceFcfa + nextExtraQuota * plan.extraAgentPriceFcfa;
        await this.db.run(
          `UPDATE subscriptions
           SET extra_agents_quota = ?, monthly_price_fcfa = ?, updated_at = ?
           WHERE id = ?`,
          [nextExtraQuota, nextMonthlyFcfa, nowIso, subRow.id]
        );
      }

      if (payment.target_agent_id) {
        await this.db.run(
          `UPDATE agents
           SET status = 'active', is_included_in_plan = 0, billing_state = 'paid_extra', updated_at = ?
           WHERE id = ? AND user_id = ?`,
          [nowIso, payment.target_agent_id, payment.user_id]
        );
      }
    } else if (payment.payment_kind === 'renewal') {
      const subRow = payment.subscription_id
        ? await this.db.get<SubscriptionRow>('SELECT * FROM subscriptions WHERE id = ?', [
            payment.subscription_id,
          ])
        : await this.db.get<SubscriptionRow>(
            'SELECT * FROM subscriptions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1',
            [payment.user_id]
          );

      if (subRow) {
        const suspendedAgents = await this.db.all<AgentRow>(
          `SELECT * FROM agents WHERE user_id = ? AND status IN ('active', 'suspended') ORDER BY created_at ASC`,
          [payment.user_id]
        );
        const requiredExtra = Math.max(
          Number(subRow.extra_agents_quota),
          Math.max(0, suspendedAgents.length - plan.includedAgents)
        );
        const nextMonthly = plan.monthlyPriceFcfa + requiredExtra * plan.extraAgentPriceFcfa;
        const existingEndMs = subRow.current_period_end
          ? Date.parse(subRow.current_period_end)
          : NaN;
        const extendFromExisting =
          subRow.status === 'active' &&
          Number.isFinite(existingEndMs) &&
          existingEndMs > nowMs;
        const renewalPeriodStart = extendFromExisting ? subRow.current_period_start : periodStart;
        const renewalPeriodEnd = extendFromExisting
          ? addPeriodDaysIso(existingEndMs, isAnnual ? 365 : 30)
          : periodEnd;
        await this.db.run(
          `UPDATE subscriptions
           SET plan_code = ?, status = 'active', included_agents_quota = ?, extra_agents_quota = ?,
               monthly_price_fcfa = ?, current_period_start = ?, current_period_end = ?, updated_at = ?
           WHERE id = ?`,
          [
            plan.code,
            plan.includedAgents,
            requiredExtra,
            nextMonthly,
            renewalPeriodStart,
            renewalPeriodEnd,
            nowIso,
            subRow.id,
          ]
        );

        let includedAssigned = 0;
        for (const a of suspendedAgents) {
          const isInc = includedAssigned < plan.includedAgents ? 1 : 0;
          if (isInc) includedAssigned += 1;
          await this.db.run(
            `UPDATE agents
             SET status = 'active', is_included_in_plan = ?, billing_state = ?, updated_at = ?
             WHERE id = ?`,
            [isInc, isInc ? 'included' : 'paid_extra', nowIso, a.id]
          );
        }
      }
    } else if (payment.payment_kind === 'upgrade') {
      // Cancel/supersede older active STARTER subs and activate/update to PRO
      const existingActive = await this.db.get<SubscriptionRow>(
        `SELECT * FROM subscriptions WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
        [payment.user_id]
      );
      const userAgents = await this.db.all<AgentRow>(
        `SELECT * FROM agents WHERE user_id = ? AND status IN ('active', 'suspended') ORDER BY created_at ASC`,
        [payment.user_id]
      );
      const nextExtra = Math.max(
        payment.extra_agents_delta,
        Math.max(0, userAgents.length - plan.includedAgents)
      );
      const nextMonthly = plan.monthlyPriceFcfa + nextExtra * plan.extraAgentPriceFcfa;

      if (existingActive) {
        await this.db.run(
          `UPDATE subscriptions
           SET plan_code = ?, status = 'active', included_agents_quota = ?, extra_agents_quota = ?,
               monthly_price_fcfa = ?, current_period_start = ?, current_period_end = ?, updated_at = ?
           WHERE id = ?`,
          [
            plan.code,
            plan.includedAgents,
            nextExtra,
            nextMonthly,
            periodStart,
            periodEnd,
            nowIso,
            existingActive.id,
          ]
        );
        await this.db.run(
          'UPDATE payments SET subscription_id = ? WHERE id = ?',
          [existingActive.id, paymentId]
        );
      } else {
        const subId = genShortId('NX-SUB');
        await this.db.run(
          `INSERT INTO subscriptions (
             id, user_id, plan_code, status, included_agents_quota, extra_agents_quota,
             monthly_price_fcfa, current_period_start, current_period_end,
             cancel_at_period_end, created_at, updated_at
           ) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, 0, ?, ?)`,
          [
            subId,
            payment.user_id,
            plan.code,
            plan.includedAgents,
            nextExtra,
            nextMonthly,
            periodStart,
            periodEnd,
            nowIso,
            nowIso,
          ]
        );
        await this.db.run('UPDATE payments SET subscription_id = ? WHERE id = ?', [subId, paymentId]);
      }

      // First agent becomes included free in PRO!
      let includedAssigned = 0;
      for (const a of userAgents) {
        const isInc = includedAssigned < plan.includedAgents ? 1 : 0;
        if (isInc) includedAssigned += 1;
        await this.db.run(
          `UPDATE agents SET status = 'active', is_included_in_plan = ?, billing_state = ?, updated_at = ? WHERE id = ?`,
          [isInc, isInc ? 'included' : 'paid_extra', nowIso, a.id]
        );
      }
    } else {
      // Initial subscription activation
      await this.db.run(
        `UPDATE subscriptions
         SET status = 'expired', updated_at = ?
         WHERE user_id = ? AND status = 'active'`,
        [nowIso, payment.user_id]
      );

      let subId = payment.subscription_id;
      const monthlyTotal = plan.monthlyPriceFcfa + Number(payment.extra_agents_delta) * plan.extraAgentPriceFcfa;

      if (subId) {
        await this.db.run(
          `UPDATE subscriptions
           SET plan_code = ?, status = 'active', included_agents_quota = ?, extra_agents_quota = ?,
               monthly_price_fcfa = ?, current_period_start = ?, current_period_end = ?, updated_at = ?
           WHERE id = ?`,
          [
            plan.code,
            plan.includedAgents,
            payment.extra_agents_delta,
            monthlyTotal,
            periodStart,
            periodEnd,
            nowIso,
            subId,
          ]
        );
      } else {
        subId = genShortId('NX-SUB');
        await this.db.run(
          `INSERT INTO subscriptions (
             id, user_id, plan_code, status, included_agents_quota, extra_agents_quota,
             monthly_price_fcfa, current_period_start, current_period_end,
             cancel_at_period_end, created_at, updated_at
           ) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, 0, ?, ?)`,
          [
            subId,
            payment.user_id,
            plan.code,
            plan.includedAgents,
            payment.extra_agents_delta,
            monthlyTotal,
            periodStart,
            periodEnd,
            nowIso,
            nowIso,
          ]
        );
        await this.db.run('UPDATE payments SET subscription_id = ? WHERE id = ?', [subId, paymentId]);
      }

      // Reactivate any preserved agents up to the newly purchased quota
      const preservedAgents = await this.db.all<AgentRow>(
        `SELECT * FROM agents WHERE user_id = ? AND status = 'suspended' AND billing_state = 'suspended_unpaid' ORDER BY created_at ASC`,
        [payment.user_id]
      );
      const cap = plan.includedAgents + Number(payment.extra_agents_delta);
      let reactivated = 0;
      let incUsed = 0;
      for (const a of preservedAgents) {
        if (reactivated >= cap) break;
        const isInc = incUsed < plan.includedAgents ? 1 : 0;
        if (isInc) incUsed += 1;
        await this.db.run(
          `UPDATE agents SET status = 'active', is_included_in_plan = ?, billing_state = ?, updated_at = ? WHERE id = ?`,
          [isInc, isInc ? 'included' : 'paid_extra', nowIso, a.id]
        );
        reactivated += 1;
      }
    }

    await this.syncAgentsToWorkspace(payment.user_id);
    const refreshed = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
    return mapPaymentRow(refreshed!);
  }

  // ==================== CLIENT AGENTS CRUD (QUOTA + OWNERSHIP ENFORCED) ====================

  async listClientAgents(userId: string): Promise<SaasClientAgent[]> {
    await this.sweepExpiredSubscriptions(userId);
    const rows = await this.db.all<AgentRow>(
      `SELECT * FROM agents WHERE user_id = ? AND status != 'deleted' ORDER BY created_at DESC`,
      [userId]
    );
    return rows.map(mapAgentRow);
  }

  async createClientAgent(
    userId: string,
    input: {
      name: string;
      description: string;
      category: AgentCategory;
      rules?: Partial<AgentRulesConfig>;
    }
  ): Promise<{ ok: true; agent: SaasClientAgent } | ServiceFailure> {
    await this.ensurePlansSeeded();
    await this.sweepExpiredSubscriptions(userId);

    const userRow = await this.db.get<UserBasicRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!userRow || userRow.status !== 'active') {
      return { ok: false, status: 403, code: 'ACCOUNT_UNAVAILABLE', error: 'Compte suspendu ou introuvable.' };
    }
    const perms = mapBasicUser(userRow).permissions;
    if (userRow.role !== 'admin' && !perms.canManageAgents) {
      return {
        ok: false,
        status: 403,
        code: 'PERMISSION_DENIED',
        error: 'Permission « Gestion des agents » désactivée sur votre compte.',
      };
    }

    const name = input.name.trim();
    const description = input.description.trim();
    const category = DEFAULT_AGENT_CATEGORIES.includes(input.category) ? input.category : 'Operations';
    if (name.length < 3 || name.length > 100) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_AGENT_NAME',
        error: 'Le nom de l’agent doit contenir entre 3 et 100 caractères.',
      };
    }
    if (description.length < 10 || description.length > 500) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_AGENT_DESCRIPTION',
        error: 'La description de l’agent doit contenir entre 10 et 500 caractères.',
      };
    }

    const latestSub = await this.getLatestSubscription(userId);
    if (!latestSub) {
      return {
        ok: false,
        status: 403,
        code: 'SUBSCRIPTION_REQUIRED',
        error:
          'Aucun abonnement actif. Choisissez le plan STARTER (5 000 FCFA/mois) ou PRO (10 000 FCFA/mois avec 1 agent inclus) pour créer un agent IA.',
      };
    }
    if (latestSub.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'SUBSCRIPTION_EXPIRED',
        error:
          latestSub.status === 'expired'
            ? 'Votre abonnement a expiré. Renouvelez votre abonnement pour créer ou réactiver vos agents IA.'
            : 'Votre abonnement n’est pas encore activé (paiement en attente de confirmation).',
      };
    }

    const activeAgents = await this.db.all<AgentRow>(
      `SELECT * FROM agents WHERE user_id = ? AND status = 'active'`,
      [userId]
    );
    const totalAllowed = latestSub.includedAgentsQuota + latestSub.extraAgentsQuota;
    const plan = (await this.getPlanByCode(latestSub.planCode)) ?? DEFAULT_PLAN_CATALOG[latestSub.planCode];

    if (activeAgents.length >= totalAllowed) {
      const quote = calculateExtraAgentQuote(plan, latestSub.extraAgentsQuota, 1);
      return {
        ok: false,
        status: 402,
        code: 'AGENT_LIMIT_REACHED',
        error:
          totalAllowed === 0
            ? `Votre plan STARTER inclut 0 agent gratuit. Chaque agent supplémentaire coûte +${plan.extraAgentPriceFcfa.toLocaleString('fr-FR')} FCFA / mois (nouveau total : ${quote.nextMonthlyFcfa.toLocaleString('fr-FR')} FCFA / mois).`
            : `Limite de votre plan ${latestSub.planCode} atteinte (${activeAgents.length}/${totalAllowed} agent(s) autorisé(s)). Ajouter 1 agent supplémentaire coûte +${plan.extraAgentPriceFcfa.toLocaleString('fr-FR')} FCFA / mois (nouveau total : ${quote.nextMonthlyFcfa.toLocaleString('fr-FR')} FCFA / mois).`,
        details: { quote },
      };
    }

    const includedUsedCount = activeAgents.filter((a) => a.is_included_in_plan === 1).length;
    const isIncluded = includedUsedCount < latestSub.includedAgentsQuota;
    const billingState: AgentBillingState = isIncluded ? 'included' : 'paid_extra';
    const rules = parseRulesJson(JSON.stringify(input.rules ?? {}));
    const agentId = genShortId('NX-AGT');
    const nowIso = this.nowIso();

    await this.db.run(
      `INSERT INTO agents (
         id, user_id, name, description, category, status,
         is_included_in_plan, billing_state, rules_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
      [
        agentId,
        userId,
        name,
        description,
        category,
        isIncluded ? 1 : 0,
        billingState,
        JSON.stringify(rules),
        nowIso,
        nowIso,
      ]
    );

    await this.syncAgentsToWorkspace(userId);
    const row = await this.db.get<AgentRow>('SELECT * FROM agents WHERE id = ?', [agentId]);
    return { ok: true, agent: mapAgentRow(row!) };
  }

  async updateClientAgent(
    userId: string,
    agentId: string,
    input: {
      name?: string;
      description?: string;
      category?: AgentCategory;
      status?: 'active' | 'suspended';
      rules?: Partial<AgentRulesConfig>;
    }
  ): Promise<{ ok: true; agent: SaasClientAgent } | ServiceFailure> {
    await this.sweepExpiredSubscriptions(userId);
    const existing = await this.db.get<AgentRow>(
      `SELECT * FROM agents WHERE id = ? AND status != 'deleted'`,
      [agentId]
    );
    if (!existing) {
      return { ok: false, status: 404, code: 'AGENT_NOT_FOUND', error: 'Agent IA introuvable.' };
    }
    if (existing.user_id !== userId) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN_AGENT_ACCESS',
        error: 'Accès refusé : cet agent appartient à un autre compte client.',
      };
    }

    if (input.status === 'active' && existing.status !== 'active') {
      if (existing.billing_state === 'pending_payment') {
        return {
          ok: false,
          status: 402,
          code: 'PAYMENT_REQUIRED_FOR_AGENT',
          error: 'Cet agent est en attente de confirmation de paiement.',
        };
      }
      const sub = await this.getLatestSubscription(userId);
      if (!sub || sub.status !== 'active') {
        return {
          ok: false,
          status: 403,
          code: 'SUBSCRIPTION_EXPIRED',
          error: 'Abonnement inactif ou expiré : veuillez renouveler votre abonnement pour réactiver cet agent.',
        };
      }
      const activeCountRow = await this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM agents WHERE user_id = ? AND status = 'active'`,
        [userId]
      );
      if (Number(activeCountRow?.cnt ?? 0) >= sub.includedAgentsQuota + sub.extraAgentsQuota) {
        return {
          ok: false,
          status: 402,
          code: 'AGENT_LIMIT_REACHED',
          error: 'Quota d’agents actifs atteint pour votre abonnement actuel.',
        };
      }
    }

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    const nextDesc = input.description !== undefined ? input.description.trim() : existing.description;
    if (nextName.length < 3 || nextDesc.length < 10) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_AGENT_INPUT',
        error: 'Le nom (min 3 car.) et la description (min 10 car.) sont obligatoires.',
      };
    }
    const nextCategory =
      input.category && DEFAULT_AGENT_CATEGORIES.includes(input.category)
        ? input.category
        : existing.category;
    const nextStatus: ClientAgentStatus =
      input.status === 'suspended' || input.status === 'active'
        ? existing.status === 'pending_payment'
          ? 'pending_payment'
          : input.status
        : existing.status;

    const currentRules = parseRulesJson(existing.rules_json);
    const nextRules: AgentRulesConfig = input.rules
      ? {
          override: input.rules.override ?? currentRules.override,
          note: input.rules.note !== undefined ? input.rules.note.slice(0, 300) : currentRules.note,
        }
      : currentRules;

    await this.db.run(
      `UPDATE agents SET name = ?, description = ?, category = ?, status = ?, rules_json = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextName,
        nextDesc,
        nextCategory,
        nextStatus,
        JSON.stringify(nextRules),
        this.nowIso(),
        agentId,
        userId,
      ]
    );

    await this.syncAgentsToWorkspace(userId);
    const updated = await this.db.get<AgentRow>('SELECT * FROM agents WHERE id = ?', [agentId]);
    return { ok: true, agent: mapAgentRow(updated!) };
  }

  async deleteClientAgent(
    userId: string,
    agentId: string
  ): Promise<{ ok: true } | ServiceFailure> {
    const existing = await this.db.get<AgentRow>(
      `SELECT * FROM agents WHERE id = ? AND status != 'deleted'`,
      [agentId]
    );
    if (!existing) {
      return { ok: false, status: 404, code: 'AGENT_NOT_FOUND', error: 'Agent IA introuvable.' };
    }
    if (existing.user_id !== userId) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN_AGENT_ACCESS',
        error: 'Accès refusé : vous ne pouvez pas supprimer l’agent d’un autre client.',
      };
    }

    await this.db.run(
      `UPDATE agents SET status = 'deleted', updated_at = ? WHERE id = ? AND user_id = ?`,
      [this.nowIso(), agentId, userId]
    );
    await this.syncAgentsToWorkspace(userId);
    return { ok: true };
  }

  // ==================== INVOICE OWNERSHIP ====================

  async getInvoiceForUser(
    userId: string,
    invoiceId: string
  ): Promise<{ ok: true; invoice: InvoiceRecord } | ServiceFailure> {
    const row = await this.db.get<InvoiceRow>('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!row) {
      return { ok: false, status: 404, code: 'INVOICE_NOT_FOUND', error: 'Facture introuvable.' };
    }
    if (row.user_id !== userId) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN_INVOICE_ACCESS',
        error: 'Accès refusé : cette facture appartient à un autre client.',
      };
    }
    return { ok: true, invoice: mapInvoiceRow(row) };
  }

  // ==================== ADMIN SAAS CONSOLE ====================

  private async verifyAdminUser(adminUserId: string): Promise<ServiceFailure | null> {
    const admin = await this.db.get<{ role: UserRole; status: UserStatus }>(
      'SELECT role, status FROM users WHERE id = ?',
      [adminUserId]
    );
    if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ADMIN_REQUIRED',
        error: 'Accès strictement réservé à l’administrateur NEXUS.',
      };
    }
    return null;
  }

  private async applyPaymentRefundState(
    paymentId: string,
    refundRef: string,
    reason: string
  ): Promise<PaymentRecord> {
    const payment = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (!payment) {
      throw new Error('Payment missing during refund state update');
    }

    const nowIso = this.nowIso();
    await this.db.run(
      `UPDATE payments
       SET status = 'refunded', refund_reference = ?, refunded_at = ?, failure_reason = ?, updated_at = ?
       WHERE id = ?`,
      [refundRef, nowIso, reason, nowIso, paymentId]
    );
    await this.db.run(
      `UPDATE invoices SET status = 'refunded' WHERE payment_id = ?`,
      [paymentId]
    );

    if (payment.payment_kind === 'extra_agent') {
      if (payment.target_agent_id) {
        await this.db.run(
          `UPDATE agents SET status = 'suspended', billing_state = 'suspended_unpaid', updated_at = ? WHERE id = ?`,
          [nowIso, payment.target_agent_id]
        );
      }
      if (payment.subscription_id) {
        const subRow = await this.db.get<SubscriptionRow>('SELECT * FROM subscriptions WHERE id = ?', [
          payment.subscription_id,
        ]);
        if (subRow) {
          const plan =
            (await this.getPlanByCode(subRow.plan_code)) ?? DEFAULT_PLAN_CATALOG[subRow.plan_code];
          const nextExtra = Math.max(
            0,
            Number(subRow.extra_agents_quota) - Number(payment.extra_agents_delta || 1)
          );
          const nextMonthly = plan.monthlyPriceFcfa + nextExtra * plan.extraAgentPriceFcfa;
          await this.db.run(
            `UPDATE subscriptions SET extra_agents_quota = ?, monthly_price_fcfa = ?, updated_at = ? WHERE id = ?`,
            [nextExtra, nextMonthly, nowIso, subRow.id]
          );
        }
      }
    } else if (payment.subscription_id) {
      await this.db.run(
        `UPDATE subscriptions SET status = 'cancelled', updated_at = ? WHERE id = ?`,
        [nowIso, payment.subscription_id]
      );
      await this.db.run(
        `UPDATE agents SET status = 'suspended', billing_state = 'suspended_unpaid', updated_at = ?
         WHERE user_id = ? AND status = 'active'`,
        [nowIso, payment.user_id]
      );
    }

    await this.syncAgentsToWorkspace(payment.user_id);
    const updated = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
    return mapPaymentRow(updated!);
  }

  async logAdminAction(
    adminUserId: string,
    actionType: string,
    targetId: string | null,
    summary: string
  ): Promise<void> {
    const admin = await this.db.get<{ email: string }>('SELECT email FROM users WHERE id = ?', [
      adminUserId,
    ]);
    const safeSummary = redactSensitiveValues(summary, this.getPaymentEnv()).slice(0, 500);
    await this.db.run(
      `INSERT INTO admin_activity_logs (id, admin_user_id, admin_email, action_type, target_id, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        genShortId('ADM'),
        adminUserId,
        admin?.email || 'admin',
        actionType,
        targetId,
        safeSummary,
        this.nowIso(),
      ]
    );
  }

  async refundPaymentByAdmin(
    adminUserId: string,
    paymentId: string,
    reason?: string
  ): Promise<{ ok: true; payment: PaymentRecord } | ServiceFailure> {
    const err = await this.verifyAdminUser(adminUserId);
    if (err) return err;

    const payment = await this.db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (!payment) {
      return { ok: false, status: 404, code: 'PAYMENT_NOT_FOUND', error: 'Paiement introuvable.' };
    }
    if (payment.status !== 'succeeded') {
      return {
        ok: false,
        status: 409,
        code: 'PAYMENT_NOT_REFUNDABLE',
        error: 'Seul un paiement confirmé peut être remboursé.',
      };
    }

    const paymentEnv = this.getPaymentEnv();
    const cleanReason =
      reason?.trim() || 'Remboursement déclenché par l’administrateur NEXUS.';

    if (payment.provider === 'paypal') {
      if (!payment.provider_capture_id) {
        return {
          ok: false,
          status: 409,
          code: 'PAYPAL_CAPTURE_ID_MISSING',
          error: 'Identifiant de capture PayPal absent pour ce paiement.',
        };
      }
      const refundMeta = safeJsonParse<{ environment?: string }>(payment.metadata_json, {});
      const storedEnv: 'sandbox' | 'live' | undefined =
        refundMeta.environment === 'live'
          ? 'live'
          : refundMeta.environment === 'sandbox'
            ? 'sandbox'
            : undefined;
      const pp = resolvePayPalCredentials(paymentEnv, storedEnv);
      const refundRes = await refundPayPalCapture(
        {
          clientId: pp.clientId,
          clientSecret: pp.clientSecret,
          envMode: pp.environment,
        },
        payment.provider_capture_id,
        { noteToPayer: cleanReason },
        this.options.fetchFn
      );
      if (!refundRes.ok) {
        return {
          ok: false,
          status: refundRes.status,
          code: refundRes.code,
          error: redactSensitiveValues(refundRes.error, paymentEnv),
        };
      }

      const updated = await this.applyPaymentRefundState(payment.id, refundRes.refundId, cleanReason);
      await this.logAdminAction(
        adminUserId,
        'PAYMENT_REFUND',
        payment.id,
        `Remboursement PayPal ${pp.environment === 'live' ? 'Live' : 'Sandbox'} (${payment.order_reference} · ${payment.amount_fcfa} FCFA · ref ${refundRes.refundId})`
      );
      return { ok: true, payment: updated };
    }

    return {
      ok: false,
      status: 501,
      code: 'REFUND_API_UNAVAILABLE',
      error:
        payment.provider === 'wave'
          ? 'Le remboursement API direct n’est pas activé pour Wave Business Checkout : utilisez votre portail marchand Wave Business pour rembourser cette transaction.'
          : 'Le remboursement API direct n’est pas pris en charge par Orange Money Web Payment v1 : utilisez votre portail marchand Orange Money.',
    };
  }

  async getAdminSaasOverview(
    adminUserId: string,
    requestOrigin?: string
  ): Promise<{ ok: true; overview: AdminSaasOverview } | ServiceFailure> {
    const err = await this.verifyAdminUser(adminUserId);
    if (err) return err;

    await this.ensurePlansSeeded();
    await this.sweepExpiredSubscriptions();

    const [
      clientsCountRow,
      activeSubCountRow,
      starterSubRow,
      proSubRow,
      expiredSubCountRow,
      agentsTotalRow,
      agentsActiveRow,
      confirmedPayRow,
      pendingPayRow,
      failedPayRow,
      refundedPayRow,
      plans,
      subRows,
      payRows,
      invRows,
      errorPayRows,
      eventRows,
      activityRows,
    ] = await Promise.all([
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'client'`),
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'active'`),
      this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'active' AND plan_code = 'STARTER'`
      ),
      this.db.get<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'active' AND plan_code = 'PRO'`
      ),
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM subscriptions WHERE status = 'expired'`),
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM agents WHERE status != 'deleted'`),
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM agents WHERE status = 'active'`),
      this.db.get<{ cnt: number; rev: number }>(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount_fcfa), 0) AS rev FROM payments WHERE status = 'succeeded'`
      ),
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM payments WHERE status = 'pending'`),
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM payments WHERE status IN ('failed', 'expired')`),
      this.db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM payments WHERE status = 'refunded'`),
      this.listPlans(true),
      this.db.all<SubscriptionRow & { user_email: string; user_full_name: string }>(
        `SELECT s.*, u.email AS user_email, u.full_name AS user_full_name
         FROM subscriptions s INNER JOIN users u ON u.id = s.user_id
         ORDER BY s.updated_at DESC LIMIT 100`
      ),
      this.db.all<PaymentRow>(
        `SELECT p.*, u.email AS user_email, u.full_name AS user_full_name
         FROM payments p INNER JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC LIMIT 100`
      ),
      this.db.all<InvoiceRow>(
        `SELECT i.*, u.email AS user_email, u.full_name AS user_full_name
         FROM invoices i INNER JOIN users u ON u.id = i.user_id
         ORDER BY i.issued_at DESC LIMIT 100`
      ),
      this.db.all<PaymentRow>(
        `SELECT p.*, u.email AS user_email, u.full_name AS user_full_name
         FROM payments p INNER JOIN users u ON u.id = p.user_id
         WHERE p.status IN ('failed', 'expired')
         ORDER BY p.updated_at DESC LIMIT 50`
      ),
      this.db.all<{
        id: string;
        payment_id: string | null;
        provider: string;
        provider_event_id: string;
        event_type: string;
        signature_valid: number;
        processed_at: string;
      }>(
        `SELECT id, payment_id, provider, provider_event_id, event_type, signature_valid, processed_at
         FROM payment_events ORDER BY processed_at DESC LIMIT 50`
      ),
      this.db.all<{
        id: string;
        admin_user_id: string;
        admin_email: string;
        action_type: string;
        target_id: string | null;
        summary: string;
        created_at: string;
      }>(
        `SELECT id, admin_user_id, admin_email, action_type, target_id, summary, created_at
         FROM admin_activity_logs ORDER BY created_at DESC LIMIT 50`
      ),
    ]);

    const paymentEvents: AdminPaymentEventSummary[] = eventRows.map((e) => ({
      id: e.id,
      paymentId: e.payment_id,
      provider: e.provider,
      providerEventId: e.provider_event_id,
      eventType: e.event_type,
      signatureValid: Boolean(e.signature_valid),
      processedAt: e.processed_at,
    }));

    const adminActivityLogs: AdminActivityLogEntry[] = activityRows.map((a) => ({
      id: a.id,
      adminUserId: a.admin_user_id,
      adminEmail: a.admin_email,
      actionType: a.action_type,
      targetId: a.target_id,
      summary: a.summary,
      createdAt: a.created_at,
    }));

    const paymentEnv = this.getPaymentEnv();

    return {
      ok: true,
      overview: {
        metrics: {
          totalClients: Number(clientsCountRow?.cnt ?? 0),
          activeSubscriptions: Number(activeSubCountRow?.cnt ?? 0),
          starterSubscriptions: Number(starterSubRow?.cnt ?? 0),
          proSubscriptions: Number(proSubRow?.cnt ?? 0),
          expiredSubscriptions: Number(expiredSubCountRow?.cnt ?? 0),
          totalAgentsCreated: Number(agentsTotalRow?.cnt ?? 0),
          activeAgentsCount: Number(agentsActiveRow?.cnt ?? 0),
          confirmedPaymentsCount: Number(confirmedPayRow?.cnt ?? 0),
          pendingPaymentsCount: Number(pendingPayRow?.cnt ?? 0),
          failedPaymentsCount: Number(failedPayRow?.cnt ?? 0),
          refundedPaymentsCount: Number(refundedPayRow?.cnt ?? 0),
          confirmedRevenueFcfa: Number(confirmedPayRow?.rev ?? 0),
        },
        plans,
        subscriptions: subRows.map((r) => ({
          ...mapSubscriptionRow(r),
          userEmail: r.user_email,
          userFullName: r.user_full_name,
        })),
        payments: payRows.map(mapPaymentRow),
        invoices: invRows.map(mapInvoiceRow),
        paymentErrors: errorPayRows.map(mapPaymentRow),
        paymentEvents,
        adminActivityLogs,
        adminPayoutSummary: buildAdminPayoutSummary(paymentEnv),
        waveReadiness: getWaveReadiness(paymentEnv, requestOrigin),
        multiProviderReadiness: getMultiProviderReadiness(paymentEnv, requestOrigin),
      },
    };
  }

  async getAdminClientDetails(
    adminUserId: string,
    targetUserId: string
  ): Promise<{ ok: true; details: AdminClientDetails } | ServiceFailure> {
    const err = await this.verifyAdminUser(adminUserId);
    if (err) return err;

    await this.sweepExpiredSubscriptions(targetUserId);

    const userRow = await this.db.get<UserBasicRow>('SELECT * FROM users WHERE id = ?', [targetUserId]);
    if (!userRow) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Client introuvable.' };
    }

    const [subRows, agentRows, payRows, invRows] = await Promise.all([
      this.db.all<SubscriptionRow>(
        'SELECT * FROM subscriptions WHERE user_id = ? ORDER BY created_at DESC',
        [targetUserId]
      ),
      this.db.all<AgentRow>(
        `SELECT * FROM agents WHERE user_id = ? AND status != 'deleted' ORDER BY created_at DESC`,
        [targetUserId]
      ),
      this.db.all<PaymentRow>(
        'SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC',
        [targetUserId]
      ),
      this.db.all<InvoiceRow>(
        'SELECT * FROM invoices WHERE user_id = ? ORDER BY issued_at DESC',
        [targetUserId]
      ),
    ]);

    return {
      ok: true,
      details: {
        user: mapBasicUser(userRow),
        subscriptions: subRows.map(mapSubscriptionRow),
        agents: agentRows.map(mapAgentRow),
        payments: payRows.map(mapPaymentRow),
        invoices: invRows.map(mapInvoiceRow),
      },
    };
  }

  async updatePlanByAdmin(
    adminUserId: string,
    planCode: PlanCode,
    input: {
      monthlyPriceFcfa?: number;
      includedAgents?: number;
      extraAgentPriceFcfa?: number;
      descriptionFr?: string;
      descriptionEn?: string;
      isActive?: boolean;
    }
  ): Promise<{ ok: true; plan: BillingPlan } | ServiceFailure> {
    const err = await this.verifyAdminUser(adminUserId);
    if (err) return err;

    const existing = await this.getPlanByCode(planCode);
    if (!existing) {
      return { ok: false, status: 404, code: 'PLAN_NOT_FOUND', error: 'Plan introuvable.' };
    }

    const nextMonthly =
      input.monthlyPriceFcfa !== undefined
        ? Math.max(0, Math.round(Number(input.monthlyPriceFcfa)))
        : existing.monthlyPriceFcfa;
    const nextIncluded =
      input.includedAgents !== undefined
        ? Math.max(0, Math.floor(Number(input.includedAgents)))
        : existing.includedAgents;
    const nextExtra =
      input.extraAgentPriceFcfa !== undefined
        ? Math.max(0, Math.round(Number(input.extraAgentPriceFcfa)))
        : existing.extraAgentPriceFcfa;

    await this.db.run(
      `UPDATE plans
       SET monthly_price_fcfa = ?, included_agents = ?, extra_agent_price_fcfa = ?,
           description_fr = ?, description_en = ?, is_active = ?, updated_at = ?
       WHERE code = ?`,
      [
        nextMonthly,
        nextIncluded,
        nextExtra,
        input.descriptionFr?.trim() || existing.descriptionFr,
        input.descriptionEn?.trim() || existing.descriptionEn,
        input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.isActive ? 1 : 0,
        this.nowIso(),
        planCode,
      ]
    );

    await this.logAdminAction(
      adminUserId,
      'PLAN_UPDATE',
      planCode,
      `Mise à jour plan ${planCode} (${nextMonthly} FCFA/mois, ${nextIncluded} inclus, +${nextExtra} FCFA/extra)`
    );

    const updated = await this.getPlanByCode(planCode);
    return { ok: true, plan: updated! };
  }
}
