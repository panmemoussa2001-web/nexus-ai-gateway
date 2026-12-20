import type { ServiceError, SqlDatabase } from './authCore';
import type { NexusSaasService } from './saasService';
import {
  buildAdminPayoutSummary,
  getMultiProviderReadiness,
  isValidPaymentMethod,
  PAYMENT_METHOD_CATALOG,
  redactSensitiveValues,
  resolvePayPalCheckoutCurrency,
  resolvePayPalCredentials,
  resolveProviderForMethod,
  type PaymentEnvConfig,
} from './paymentProviders';
import { createWaveCheckoutSession, type FetchLike } from './waveService';
import { createOrangeMoneyWebPayment, createPayPalOrder } from './paymentProviders';
import type {
  AdminPayoutSummary,
  FinancialBreakdown,
  PaymentMethodCode,
  PaymentProviderCode,
  PlanCode,
  ServiceCatalogItem,
} from '../src/types/nexus';

interface ServiceCatalogRow {
  code: string;
  revenue_type: ServiceCatalogItem['revenueType'];
  name_fr: string;
  name_en: string;
  description_fr: string;
  description_en: string;
  unit_price_fcfa: number;
  billing_unit: string;
  is_active: number;
  updated_at: string;
}

export interface UsageRecordItem {
  id: string;
  organizationId: string | null;
  userId: string;
  metricType: string;
  creditsDelta: number;
  amountFcfa: number;
  referenceId: string | null;
  note: string;
  createdAt: string;
}

function genId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

function mapCatalogRow(r: ServiceCatalogRow): ServiceCatalogItem {
  return {
    code: r.code,
    revenueType: r.revenue_type,
    nameFr: r.name_fr,
    nameEn: r.name_en,
    descriptionFr: r.description_fr,
    descriptionEn: r.description_en,
    unitPriceFcfa: Number(r.unit_price_fcfa),
    billingUnit: r.billing_unit,
    isActive: Boolean(r.is_active),
    updatedAt: r.updated_at,
  };
}

export function computeAnnualSubscriptionQuote(params: {
  monthlyPriceFcfa: number;
  extraAgentsCount?: number;
  extraAgentPriceFcfa?: number;
  discountPct?: number;
}): {
  monthlyTotalFcfa: number;
  grossAnnualFcfa: number;
  discountPct: number;
  savingsFcfa: number;
  netAnnualFcfa: number;
} {
  const extraCount = Math.max(0, Math.floor(Number(params.extraAgentsCount ?? 0)));
  const extraUnit = Math.max(0, Math.round(Number(params.extraAgentPriceFcfa ?? 2000)));
  const monthlyTotalFcfa = Math.max(0, Math.round(params.monthlyPriceFcfa)) + extraCount * extraUnit;
  const grossAnnualFcfa = monthlyTotalFcfa * 12;
  const discountPct = Math.max(0, Math.min(50, Math.round(Number(params.discountPct ?? 15))));
  const netAnnualFcfa = Math.round(grossAnnualFcfa * (1 - discountPct / 100));
  const savingsFcfa = grossAnnualFcfa - netAnnualFcfa;
  return { monthlyTotalFcfa, grossAnnualFcfa, discountPct, savingsFcfa, netAnnualFcfa };
}

export class NexusMonetizationService {
  private readonly db: SqlDatabase;
  private readonly saasService: NexusSaasService;
  private readonly paymentEnv: PaymentEnvConfig;
  private readonly fetchFn?: FetchLike;

  constructor(
    db: SqlDatabase,
    saasService: NexusSaasService,
    options: { paymentEnv?: PaymentEnvConfig; fetchFn?: FetchLike } = {}
  ) {
    this.db = db;
    this.saasService = saasService;
    this.paymentEnv = options.paymentEnv ?? {};
    this.fetchFn = options.fetchFn;
  }

  private async verifyOwner(userId: string): Promise<ServiceError | null> {
    const row = await this.db.get<{ role: string; status: string }>(
      'SELECT role, status FROM users WHERE id = ?',
      [userId]
    );
    if (!row || row.role !== 'admin' || row.status !== 'active') {
      return { ok: false, status: 403, code: 'OWNER_ONLY', error: 'Action réservée au propriétaire NEXUS.' };
    }
    return null;
  }

  async listServiceCatalog(includeInactive = false): Promise<ServiceCatalogItem[]> {
    const sql = includeInactive
      ? 'SELECT * FROM service_catalog ORDER BY unit_price_fcfa ASC'
      : 'SELECT * FROM service_catalog WHERE is_active = 1 ORDER BY unit_price_fcfa ASC';
    const rows = await this.db.all<ServiceCatalogRow>(sql);
    return rows.map(mapCatalogRow);
  }

  async updateServiceCatalogItem(
    ownerUserId: string,
    code: string,
    input: {
      unitPriceFcfa?: number;
      nameFr?: string;
      nameEn?: string;
      descriptionFr?: string;
      descriptionEn?: string;
      isActive?: boolean;
    }
  ): Promise<{ ok: true; item: ServiceCatalogItem } | ServiceError> {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const existing = await this.db.get<ServiceCatalogRow>('SELECT * FROM service_catalog WHERE code = ?', [code]);
    if (!existing) {
      return { ok: false, status: 404, code: 'CATALOG_ITEM_NOT_FOUND', error: 'Service catalogue introuvable.' };
    }

    const nextPrice =
      input.unitPriceFcfa !== undefined
        ? Math.max(0, Math.round(Number(input.unitPriceFcfa)))
        : existing.unit_price_fcfa;

    await this.db.run(
      `UPDATE service_catalog
       SET unit_price_fcfa = ?, name_fr = ?, name_en = ?, description_fr = ?, description_en = ?, is_active = ?, updated_at = ?
       WHERE code = ?`,
      [
        nextPrice,
        input.nameFr?.trim() || existing.name_fr,
        input.nameEn?.trim() || existing.name_en,
        input.descriptionFr?.trim() || existing.description_fr,
        input.descriptionEn?.trim() || existing.description_en,
        input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.is_active,
        new Date().toISOString(),
        code,
      ]
    );

    await this.saasService.logAdminAction(
      ownerUserId,
      'CATALOG_UPDATE',
      code,
      `Catalogue ${code} mis à jour (${nextPrice} FCFA)`
    );

    const updated = await this.db.get<ServiceCatalogRow>('SELECT * FROM service_catalog WHERE code = ?', [code]);
    return { ok: true, item: mapCatalogRow(updated!) };
  }

  async setSubscriptionCancellation(
    userId: string,
    cancelAtPeriodEnd: boolean
  ): Promise<{ ok: true; cancelAtPeriodEnd: boolean } | ServiceError> {
    const sub = await this.db.get<{ id: string }>(
      `SELECT id FROM subscriptions WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    if (!sub) {
      return { ok: false, status: 404, code: 'NO_ACTIVE_SUBSCRIPTION', error: 'Aucun abonnement actif trouvé.' };
    }
    await this.db.run(`UPDATE subscriptions SET cancel_at_period_end = ?, updated_at = ? WHERE id = ?`, [
      cancelAtPeriodEnd ? 1 : 0,
      new Date().toISOString(),
      sub.id,
    ]);
    return { ok: true, cancelAtPeriodEnd };
  }

  async listUsageAndCredits(userId: string): Promise<{ creditsBalance: number; records: UsageRecordItem[] }> {
    const sumRow = await this.db.get<{ bal: number }>(
      `SELECT COALESCE(SUM(credits_delta), 0) AS bal FROM usage_records WHERE user_id = ?`,
      [userId]
    );
    const rows = await this.db.all<{
      id: string;
      organization_id: string | null;
      user_id: string;
      metric_type: string;
      credits_delta: number;
      amount_fcfa: number;
      reference_id: string | null;
      note: string;
      created_at: string;
    }>(`SELECT * FROM usage_records WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`, [userId]);

    return {
      creditsBalance: Number(sumRow?.bal ?? 0),
      records: rows.map((r) => ({
        id: r.id,
        organizationId: r.organization_id,
        userId: r.user_id,
        metricType: r.metric_type,
        creditsDelta: Number(r.credits_delta),
        amountFcfa: Number(r.amount_fcfa),
        referenceId: r.reference_id,
        note: r.note,
        createdAt: r.created_at,
      })),
    };
  }

  async createCatalogOrAnnualCheckout(
    userId: string,
    input: {
      kind: 'annual_subscription' | 'catalog_service';
      planCode?: PlanCode;
      serviceCode?: string;
      extraAgentsCount?: number;
      quantity?: number;
      paymentMethod?: PaymentMethodCode;
      preferredProvider?: PaymentProviderCode;
      paypalCurrency?: string;
      originUrl?: string;
    }
  ): Promise<
    | {
        ok: true;
        orderReference: string;
        amountFcfa: number;
        checkoutUrl: string | null;
        provider: PaymentProviderCode;
        paymentId: string;
        invoiceId: string;
      }
    | ServiceError
  > {
    const paymentMethod: PaymentMethodCode = input.paymentMethod ?? 'wave';
    if (!isValidPaymentMethod(paymentMethod)) {
      return { ok: false, status: 400, code: 'INVALID_PAYMENT_METHOD', error: 'Moyen de paiement invalide.' };
    }

    const { provider: resolvedProvider, readiness } = resolveProviderForMethod(
      this.paymentEnv,
      paymentMethod,
      input.preferredProvider
    );
    if (!resolvedProvider) {
      const info = PAYMENT_METHOD_CATALOG[paymentMethod];
      return {
        ok: false,
        status: 503,
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
        error: `Moyen de paiement « ${info.labelFr} » désactivé : ${info.requirementNoteFr} Aucun paiement n’a été simulé.`,
      };
    }

    let amountFcfa = 0;
    let planCode: PlanCode = input.planCode === 'PRO' ? 'PRO' : 'STARTER';
    let label = '';
    const extraAgentsDelta = Math.max(0, Math.floor(Number(input.extraAgentsCount ?? 0)));

    if (input.kind === 'annual_subscription') {
      const plan = await this.saasService.getPlanByCode(planCode);
      if (!plan) {
        return { ok: false, status: 400, code: 'INVALID_PLAN', error: 'Plan introuvable.' };
      }
      const quote = computeAnnualSubscriptionQuote({
        monthlyPriceFcfa: plan.monthlyPriceFcfa,
        extraAgentsCount: extraAgentsDelta,
        extraAgentPriceFcfa: plan.extraAgentPriceFcfa,
        discountPct: 15,
      });
      amountFcfa = quote.netAnnualFcfa;
      label = `Abonnement annuel NEXUS ${plan.code} (-${quote.discountPct}%)`;
    } else {
      const item = await this.db.get<ServiceCatalogRow>(
        'SELECT * FROM service_catalog WHERE code = ? AND is_active = 1',
        [input.serviceCode ?? '']
      );
      if (!item) {
        return { ok: false, status: 404, code: 'CATALOG_ITEM_NOT_FOUND', error: 'Service catalogue introuvable ou inactif.' };
      }
      const qty = Math.max(1, Math.min(100, Math.floor(Number(input.quantity ?? 1))));
      amountFcfa = Number(item.unit_price_fcfa) * qty;
      label = `${item.name_fr} (x${qty})`;
    }

    const paymentId = genId('NX-PAY');
    const invoiceId = genId('NX-INV');
    const orderReference = `ORD-${Date.now().toString(36).toUpperCase()}-${paymentId.slice(-6)}`;
    const nowIso = new Date().toISOString();
    const invoiceNumber = `FAC-${nowIso.slice(0, 10).replace(/-/g, '')}-${paymentId.slice(-5)}`;
    const appBase = (this.paymentEnv.APP_URL?.trim() || input.originUrl || 'http://localhost:3000').replace(/\/+$/, '');
    const successUrl = `${appBase}/?page=billing&payment_status=success&provider=${resolvedProvider}&ref=${encodeURIComponent(orderReference)}`;
    const cancelUrl = `${appBase}/?page=billing&payment_status=cancel&provider=${resolvedProvider}&ref=${encodeURIComponent(orderReference)}`;

    let providerSessionId: string | null = null;
    let checkoutUrl: string | null = null;
    let errMsg: string | null = null;
    let errStatus = 502;
    let extraMeta: Record<string, unknown> = {};

    if (resolvedProvider === 'wave') {
      const res = await createWaveCheckoutSession(
        this.paymentEnv.WAVE_API_KEY || '',
        { amountFcfa, currency: 'XOF', clientReference: orderReference, successUrl, errorUrl: cancelUrl },
        this.fetchFn
      );
      if (res.ok) {
        providerSessionId = res.session.id;
        checkoutUrl = res.session.wave_launch_url;
      } else {
        errMsg = res.error;
        errStatus = res.status;
      }
    } else if (resolvedProvider === 'orange_money') {
      const res = await createOrangeMoneyWebPayment(
        {
          clientId: this.paymentEnv.ORANGE_MONEY_CLIENT_ID || '',
          clientSecret: this.paymentEnv.ORANGE_MONEY_CLIENT_SECRET || '',
          merchantKey: this.paymentEnv.ORANGE_MONEY_MERCHANT_KEY || '',
          envMode: this.paymentEnv.ORANGE_MONEY_ENV,
        },
        {
          amountFcfa,
          orderReference,
          returnUrl: successUrl,
          cancelUrl,
          notifUrl: `${appBase}/api/payments/orange_money/webhook`,
          lang: 'fr',
        },
        this.fetchFn
      );
      if (res.ok) {
        providerSessionId = res.payToken;
        checkoutUrl = res.paymentUrl;
      } else {
        errMsg = res.error;
        errStatus = res.status;
      }
    } else {
      const pp = resolvePayPalCredentials(this.paymentEnv);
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
        { amountFcfa, orderReference, description: label, returnUrl: successUrl, cancelUrl },
        this.fetchFn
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
        errMsg = res.error;
        errStatus = res.status;
      }
    }

    if (errMsg) {
      return {
        ok: false,
        status: errStatus,
        code: 'PROVIDER_CHECKOUT_ERROR',
        error: redactSensitiveValues(errMsg, this.paymentEnv),
      };
    }

    const dbKind = input.kind === 'annual_subscription' ? 'subscription' : 'renewal';
    await this.db.run(
      `INSERT INTO payments (
         id, user_id, subscription_id, order_reference, payment_kind, plan_code,
         extra_agents_delta, target_agent_id, amount_fcfa, currency, provider, payment_method,
         provider_session_id, checkout_url, status, metadata_json, created_at, updated_at
       ) VALUES (?, ?, NULL, ?, ?, ?, ?, NULL, ?, 'XOF', ?, ?, ?, ?, 'pending', ?, ?, ?)`,
      [
        paymentId,
        userId,
        orderReference,
        dbKind,
        planCode,
        extraAgentsDelta,
        amountFcfa,
        resolvedProvider,
        paymentMethod,
        providerSessionId,
        checkoutUrl,
        JSON.stringify({
          commercialKind: input.kind,
          serviceCode: input.serviceCode ?? null,
          billingCycle: input.kind === 'annual_subscription' ? 'annual' : 'one_time_or_service',
          label,
          ...extraMeta,
        }),
        nowIso,
        nowIso,
      ]
    );

    await this.db.run(
      `INSERT INTO invoices (
         id, invoice_number, user_id, subscription_id, payment_id, plan_code,
         plan_price_fcfa, extra_agents_count, extra_agent_unit_fcfa,
         extra_agents_total_fcfa, total_fcfa, currency, status, line_items_json, issued_at
       ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 0, 0, ?, 'XOF', 'pending', ?, ?)`,
      [
        invoiceId,
        invoiceNumber,
        userId,
        paymentId,
        planCode,
        amountFcfa,
        extraAgentsDelta,
        amountFcfa,
        JSON.stringify([{ label, quantity: 1, unitFcfa: amountFcfa, totalFcfa: amountFcfa }]),
        nowIso,
      ]
    );

    void readiness;
    return {
      ok: true,
      orderReference,
      amountFcfa,
      checkoutUrl,
      provider: resolvedProvider,
      paymentId,
      invoiceId,
    };
  }

  async getOwnerFinancialSummary(ownerUserId: string): Promise<
    | {
        ok: true;
        breakdown: FinancialBreakdown;
        catalog: ServiceCatalogItem[];
        adminPayoutSummary: AdminPayoutSummary;
        multiProviderReadiness: ReturnType<typeof getMultiProviderReadiness>;
      }
    | ServiceError
  > {
    const err = await this.verifyOwner(ownerUserId);
    if (err) return err;

    const rows = await this.db.all<{
      status: string;
      payment_kind: string;
      amount_fcfa: number;
      metadata_json: string;
      paid_at: string | null;
      created_at: string;
    }>(`SELECT status, payment_kind, amount_fcfa, metadata_json, paid_at, created_at FROM payments`);

    const nowMs = Date.now();
    const dayStartMs = nowMs - 24 * 60 * 60 * 1000;
    const weekStartMs = nowMs - 7 * 24 * 60 * 60 * 1000;
    const monthStartMs = nowMs - 30 * 24 * 60 * 60 * 1000;
    const yearStartMs = nowMs - 365 * 24 * 60 * 60 * 1000;

    const breakdown: FinancialBreakdown = {
      confirmedRevenueFcfa: 0,
      pendingRevenueFcfa: 0,
      refundedRevenueFcfa: 0,
      failedPaymentsCount: 0,
      monthlyRevenueFcfa: 0,
      annualRevenueFcfa: 0,
      extraAgentsRevenueFcfa: 0,
      creditsAndServicesRevenueFcfa: 0,
      periods: {
        todayFcfa: 0,
        weekFcfa: 0,
        monthFcfa: 0,
        yearFcfa: 0,
      },
    };

    for (const r of rows) {
      const amt = Number(r.amount_fcfa ?? 0);
      if (r.status === 'succeeded') {
        breakdown.confirmedRevenueFcfa += amt;
        const ts = Date.parse(r.paid_at || r.created_at);
        if (Number.isFinite(ts) && breakdown.periods) {
          if (ts >= dayStartMs) breakdown.periods.todayFcfa += amt;
          if (ts >= weekStartMs) breakdown.periods.weekFcfa += amt;
          if (ts >= monthStartMs) breakdown.periods.monthFcfa += amt;
          if (ts >= yearStartMs) breakdown.periods.yearFcfa += amt;
        }
        let meta: { commercialKind?: string; billingCycle?: string } = {};
        try {
          meta = JSON.parse(r.metadata_json || '{}');
        } catch {
          meta = {};
        }
        if (meta.commercialKind === 'annual_subscription' || meta.billingCycle === 'annual') {
          breakdown.annualRevenueFcfa += amt;
        } else if (meta.commercialKind === 'catalog_service') {
          breakdown.creditsAndServicesRevenueFcfa += amt;
        } else if (r.payment_kind === 'extra_agent') {
          breakdown.extraAgentsRevenueFcfa += amt;
        } else {
          breakdown.monthlyRevenueFcfa += amt;
        }
      } else if (r.status === 'pending') {
        breakdown.pendingRevenueFcfa += amt;
      } else if (r.status === 'refunded') {
        breakdown.refundedRevenueFcfa += amt;
      } else if (r.status === 'failed' || r.status === 'expired') {
        breakdown.failedPaymentsCount += 1;
      }
    }

    const catalog = await this.listServiceCatalog(true);
    return {
      ok: true,
      breakdown,
      catalog,
      adminPayoutSummary: buildAdminPayoutSummary(this.paymentEnv),
      multiProviderReadiness: getMultiProviderReadiness(this.paymentEnv),
    };
  }
}
