import type { BillingPlan, InvoiceLineItem, PlanCode } from '../src/types/nexus';
import { getBcp47Locale, normalizeCurrency, type CurrencyCode, type Language } from './i18n';

export const DEFAULT_PLAN_CATALOG: Record<PlanCode, BillingPlan> = {
  STARTER: {
    code: 'STARTER',
    name: 'STARTER',
    descriptionFr:
      'Accès complet à la passerelle NEXUS AI Gateway, tableau de bord personnel, paramètres et journaux.',
    descriptionEn:
      'Full NEXUS AI Gateway platform access, personal dashboard, settings, and accessible audit logs.',
    monthlyPriceFcfa: 5000,
    includedAgents: 0,
    extraAgentPriceFcfa: 2000,
    featuresFr: [
      'Accès complet à la plateforme NEXUS',
      'Tableau de bord personnel isolé',
      'Configuration des règles de sécurité',
      'Journaux d’audit et simulateur accessibles',
      '0 agent IA inclus (+2 000 FCFA / mois par agent créé)',
    ],
    featuresEn: [
      'Full NEXUS platform access',
      'Isolated personal dashboard',
      'Security policy configuration',
      'Accessible audit logs & simulator',
      '0 AI agents included (+2,000 FCFA / month per agent)',
    ],
    isActive: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  PRO: {
    code: 'PRO',
    name: 'PRO',
    descriptionFr:
      'Toutes les fonctionnalités STARTER avec 1 agent IA inclus gratuitement et gouvernance avancée.',
    descriptionEn:
      'Everything in STARTER plus 1 FREE included AI agent, advanced governance dashboard, and full decision review.',
    monthlyPriceFcfa: 10000,
    includedAgents: 1,
    extraAgentPriceFcfa: 2000,
    featuresFr: [
      'Toutes les fonctionnalités du plan STARTER',
      '1 agent IA inclus gratuitement (sans double facturation)',
      'Tableau de bord avancé & analytique complète',
      'Centre de validation humaine & journaux complets',
      'Agent IA supplémentaire à +2 000 FCFA / mois',
    ],
    featuresEn: [
      'All STARTER platform features',
      '1 AI agent included free (never double-billed)',
      'Advanced governance dashboard & analytics',
      'Full audit logs & human decision review',
      'Additional AI agents at +2,000 FCFA / month each',
    ],
    isActive: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
};

export interface PlanPricingCalculation {
  planCode: PlanCode;
  baseMonthlyFcfa: number;
  includedAgents: number;
  totalAgents: number;
  billableExtraAgents: number;
  extraAgentUnitFcfa: number;
  extraAgentsTotalFcfa: number;
  totalMonthlyFcfa: number;
}

export function normalizePlanInput(planOrCode: PlanCode | BillingPlan): BillingPlan {
  if (typeof planOrCode === 'string') {
    return DEFAULT_PLAN_CATALOG[planOrCode];
  }
  return planOrCode;
}

/**
 * Pure deterministic monthly FCFA pricing calculator.
 * - STARTER: 5 000 FCFA + N * 2 000 FCFA (0 included free agents)
 * - PRO: 10 000 FCFA + max(0, N - 1) * 2 000 FCFA (1 free included agent, never double-billed)
 */
export function calculatePlanMonthlyFcfa(
  planOrCode: PlanCode | BillingPlan,
  desiredAgentsCount: number
): PlanPricingCalculation {
  const plan = normalizePlanInput(planOrCode);
  const safeCount = Math.max(0, Math.floor(Number.isFinite(desiredAgentsCount) ? desiredAgentsCount : 0));
  const includedAgents = Math.max(0, Math.floor(plan.includedAgents));
  const billableExtraAgents = Math.max(0, safeCount - includedAgents);
  const extraAgentsTotalFcfa = billableExtraAgents * plan.extraAgentPriceFcfa;
  const totalMonthlyFcfa = plan.monthlyPriceFcfa + extraAgentsTotalFcfa;

  return {
    planCode: plan.code,
    baseMonthlyFcfa: plan.monthlyPriceFcfa,
    includedAgents,
    totalAgents: safeCount,
    billableExtraAgents,
    extraAgentUnitFcfa: plan.extraAgentPriceFcfa,
    extraAgentsTotalFcfa,
    totalMonthlyFcfa,
  };
}

export interface ExtraAgentQuote {
  planCode: PlanCode;
  currentMonthlyFcfa: number;
  extraAgentUnitFcfa: number;
  extraAgentsToAdd: number;
  immediateChargeFcfa: number;
  nextTotalAllowedAgents: number;
  nextMonthlyFcfa: number;
}

export function calculateExtraAgentQuote(
  planOrCode: PlanCode | BillingPlan,
  currentExtraAgentsQuota: number,
  extraAgentsToAdd = 1
): ExtraAgentQuote {
  const plan = normalizePlanInput(planOrCode);
  const currentExtra = Math.max(0, Math.floor(currentExtraAgentsQuota));
  const addCount = Math.max(1, Math.floor(extraAgentsToAdd));
  const currentMonthlyFcfa = plan.monthlyPriceFcfa + currentExtra * plan.extraAgentPriceFcfa;
  const immediateChargeFcfa = addCount * plan.extraAgentPriceFcfa;
  const nextExtra = currentExtra + addCount;
  const nextTotalAllowedAgents = plan.includedAgents + nextExtra;
  const nextMonthlyFcfa = plan.monthlyPriceFcfa + nextExtra * plan.extraAgentPriceFcfa;

  return {
    planCode: plan.code,
    currentMonthlyFcfa,
    extraAgentUnitFcfa: plan.extraAgentPriceFcfa,
    extraAgentsToAdd: addCount,
    immediateChargeFcfa,
    nextTotalAllowedAgents,
    nextMonthlyFcfa,
  };
}

export function buildInvoiceLineItems(params: {
  planName: string;
  planPriceFcfa: number;
  includedAgents: number;
  extraAgentsCount: number;
  extraAgentUnitFcfa: number;
  paymentKind: 'subscription' | 'upgrade' | 'renewal' | 'extra_agent';
}): InvoiceLineItem[] {
  const items: InvoiceLineItem[] = [];
  if (params.paymentKind !== 'extra_agent' && params.planPriceFcfa > 0) {
    items.push({
      labelFr:
        params.includedAgents > 0
          ? `Abonnement mensuel ${params.planName} (${params.includedAgents} agent IA inclus)`
          : `Abonnement mensuel ${params.planName} (0 agent inclus)`,
      labelEn:
        params.includedAgents > 0
          ? `Monthly ${params.planName} Plan (${params.includedAgents} AI agent included)`
          : `Monthly ${params.planName} Plan (0 agents included)`,
      quantity: 1,
      unitFcfa: params.planPriceFcfa,
      totalFcfa: params.planPriceFcfa,
    });
  }

  if (params.extraAgentsCount > 0) {
    items.push({
      labelFr: `Agent(s) IA supplémentaire(s) (+${params.extraAgentUnitFcfa.toLocaleString('fr-FR')} FCFA / mois)`,
      labelEn: `Additional AI agent(s) (+${params.extraAgentUnitFcfa.toLocaleString('en-US')} FCFA / month)`,
      quantity: params.extraAgentsCount,
      unitFcfa: params.extraAgentUnitFcfa,
      totalFcfa: params.extraAgentsCount * params.extraAgentUnitFcfa,
    });
  }

  return items;
}

export function isSubscriptionExpired(periodEndIso: string | null | undefined, nowMs = Date.now()): boolean {
  if (!periodEndIso) return false;
  const endMs = Date.parse(periodEndIso);
  if (!Number.isFinite(endMs)) return false;
  return endMs <= nowMs;
}

export function daysUntilExpiry(periodEndIso: string | null | undefined, nowMs = Date.now()): number | null {
  if (!periodEndIso) return null;
  const endMs = Date.parse(periodEndIso);
  if (!Number.isFinite(endMs)) return null;
  return Math.ceil((endMs - nowMs) / 86_400_000);
}

export function addPeriodDaysIso(startMs: number, days = 30): string {
  return new Date(startMs + days * 86_400_000).toISOString();
}

export const CONVERSION_RATES_FROM_XOF: Record<CurrencyCode, number> = {
  XOF: 1,
  EUR: 655.957, // Fixed BCEAO peg (1 EUR = 655.957 XOF)
  USD: 600,     // Indicative reference rate for display
};

export function convertFromFcfa(amountFcfa: number, currency: CurrencyCode | string = 'XOF'): number {
  const safe = Number.isFinite(amountFcfa) ? amountFcfa : 0;
  const code = normalizeCurrency(currency, 'XOF');
  if (code === 'XOF') return Math.round(safe);
  const rate = CONVERSION_RATES_FROM_XOF[code];
  return Math.round((safe / rate) * 100) / 100;
}

export function formatMoney(
  amountFcfa: number,
  currency: CurrencyCode | string = 'XOF',
  lang: Language | string = 'fr'
): string {
  const code = normalizeCurrency(currency, 'XOF');
  const locale = getBcp47Locale(lang);
  if (code === 'XOF') {
    const safe = Math.round(Number.isFinite(amountFcfa) ? amountFcfa : 0);
    return `${new Intl.NumberFormat(locale).format(safe)} FCFA`;
  }
  const converted = convertFromFcfa(amountFcfa, code);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(converted);
  } catch {
    const symbol = code === 'EUR' ? '€' : '$';
    return `${symbol}${converted.toFixed(2)}`;
  }
}

export function formatFcfa(amount: number, lang: Language | string = 'fr'): string {
  return formatMoney(amount, 'XOF', lang);
}
