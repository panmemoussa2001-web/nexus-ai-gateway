import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  CreditCard,
  ExternalLink,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { calculatePlanMonthlyFcfa, formatFcfa } from '../../shared/billing';
import { isTrustedProviderCheckoutUrl } from '../../shared/paymentProviders';
import {
  formatPaymentMethodLabel,
  formatProviderLabel,
  getDefaultSelectedMethod,
  PaymentMethodSelector,
} from '../components/PaymentMethodSelector';
import { WaveConfigBanner } from '../components/WaveConfigBanner';
import { useNexus } from '../state/NexusContext';
import type { InvoiceRecord, PaymentMethodCode, PaymentRecord, PlanCode } from '../types/nexus';

export const SubscriptionsPage: React.FC = () => {
  const {
    user,
    plansCatalog,
    billingOverview,
    publicWaveReadiness,
    publicMultiProviderReadiness,
    settings,
    startWaveCheckout,
    navigate,
    t,
  } = useNexus();

  const isFr = settings.language === 'fr';
  const multiReadiness = billingOverview?.multiProviderReadiness ?? publicMultiProviderReadiness;
  const readiness = billingOverview?.waveReadiness ?? publicWaveReadiness;

  const [desiredAgents, setDesiredAgents] = useState<number>(1);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodCode>(() =>
    getDefaultSelectedMethod(multiReadiness)
  );
  const [submittingPlan, setSubmittingPlan] = useState<PlanCode | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<{
    payment: PaymentRecord;
    invoice: InvoiceRecord;
    waveConfigured: boolean;
    configMessage?: string;
  } | null>(null);

  const activeSubscription =
    billingOverview?.subscription?.status === 'active' ? billingOverview.subscription : null;

  const selectedMethodInfo = multiReadiness?.methods.find((m) => m.method === selectedMethod);
  const isSelectedMethodEnabled = Boolean(selectedMethodInfo?.enabled);

  useEffect(() => {
    if (multiReadiness && !isSelectedMethodEnabled && multiReadiness.anyConfigured) {
      setSelectedMethod(getDefaultSelectedMethod(multiReadiness));
    }
  }, [multiReadiness, isSelectedMethodEnabled]);

  const starterPlan = plansCatalog.find((p) => p.code === 'STARTER') ?? plansCatalog[0];
  const proPlan = plansCatalog.find((p) => p.code === 'PRO') ?? plansCatalog[1] ?? plansCatalog[0];

  const starterCalc = useMemo(
    () => calculatePlanMonthlyFcfa(starterPlan, desiredAgents),
    [starterPlan, desiredAgents]
  );
  const proCalc = useMemo(
    () => calculatePlanMonthlyFcfa(proPlan, desiredAgents),
    [proPlan, desiredAgents]
  );

  const handleSubscribe = async (planCode: PlanCode) => {
    setCheckoutError(null);
    if (!user) {
      navigate('account');
      return;
    }

    const planObj = planCode === 'PRO' ? proPlan : starterPlan;
    const isUpgrade =
      Boolean(activeSubscription) &&
      activeSubscription?.planCode === 'STARTER' &&
      planCode === 'PRO';
    const extraForOrder = Math.max(0, desiredAgents - planObj.includedAgents);

    setSubmittingPlan(planCode);
    const res = await startWaveCheckout({
      kind: isUpgrade ? 'upgrade' : 'subscription',
      planCode,
      paymentMethod: selectedMethod,
      extraAgentsCount: extraForOrder,
    });
    setSubmittingPlan(null);

    if (!res.ok || !res.payment || !res.invoice) {
      setCheckoutError(
        res.error ??
          (isFr
            ? 'Impossible d’initier la commande de paiement.'
            : 'Unable to start payment order.')
      );
      return;
    }

    setCreatedOrder({
      payment: res.payment,
      invoice: res.invoice,
      waveConfigured: Boolean(res.waveConfigured),
      configMessage: res.configMessage,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.saas.plansTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.saas.plansSubtitle}
          </p>
        </div>

        {user && (
          <button
            type="button"
            onClick={() => navigate('billing')}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
          >
            <CreditCard className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
            <span>{t.nav.billing}</span>
          </button>
        )}
      </div>

      <WaveConfigBanner readiness={readiness} multiReadiness={multiReadiness} />

      <PaymentMethodSelector
        readiness={multiReadiness}
        selectedMethod={selectedMethod}
        onSelectMethod={setSelectedMethod}
      />

      {checkoutError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          {checkoutError}
        </div>
      )}

      {/* Pending / Created Order Summary */}
      {createdOrder && (
        <section
          aria-label={isFr ? 'Résumé de commande' : 'Order Summary'}
          data-testid="wave-order-summary"
          className="rounded-lg border border-blue-500/40 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
                {createdOrder.payment.orderReference} · {createdOrder.invoice.invoiceNumber} ·{' '}
                {formatPaymentMethodLabel(createdOrder.payment.paymentMethod)} (
                {formatProviderLabel(createdOrder.payment.provider)})
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {isFr
                  ? `Commande ${createdOrder.payment.planCode} enregistrée (${formatFcfa(createdOrder.payment.amountFcfa, 'fr')})`
                  : `${createdOrder.payment.planCode} Order Created (${formatFcfa(createdOrder.payment.amountFcfa, 'en')})`}
              </h2>
            </div>

            <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {formatFcfa(createdOrder.payment.amountFcfa, settings.language)}
            </div>
          </div>

          {createdOrder.payment.checkoutUrl &&
          isTrustedProviderCheckoutUrl(createdOrder.payment.checkoutUrl) ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {t.saas.wavePendingNotice}
              </p>
              <a
                href={createdOrder.payment.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
              >
                <span>
                  {t.saas.wavePayBtn} ({formatPaymentMethodLabel(createdOrder.payment.paymentMethod)})
                </span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          ) : (
            <div className="space-y-2 text-xs sm:text-sm text-amber-800 dark:text-amber-300">
              <p className="font-medium">
                {createdOrder.configMessage || t.saas.waveConfigNeededBody}
              </p>
              <button
                type="button"
                onClick={() => navigate('billing')}
                className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>{isFr ? 'Consulter la commande dans Facturation' : 'View order in Billing'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Two Plan Cards: STARTER & PRO */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[starterPlan, proPlan].map((plan) => {
          const isPro = plan.code === 'PRO';
          const calc = isPro ? proCalc : starterCalc;
          const isCurrentPlan = activeSubscription?.planCode === plan.code;
          const isUpgradeCandidate =
            Boolean(activeSubscription) && activeSubscription?.planCode === 'STARTER' && isPro;
          const features = isFr ? plan.featuresFr : plan.featuresEn;

          return (
            <section
              key={plan.code}
              data-testid={`plan-card-${plan.code}`}
              className={`rounded-lg border p-6 sm:p-7 flex flex-col justify-between gap-6 ${
                isPro
                  ? 'border-blue-500/60 bg-white dark:bg-[#0E1729]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]'
              }`}
            >
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {isPro ? (
                        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{plan.name}</span>
                      {isPro && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                            {t.saas.recommendedLabel}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {isFr ? plan.descriptionFr : plan.descriptionEn}
                    </p>
                  </div>
                </div>

                <div className="border-y border-slate-200 dark:border-slate-800 py-4 space-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatFcfa(plan.monthlyPriceFcfa, settings.language)}
                    </span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      {t.saas.perMonth}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {plan.includedAgents > 0 ? t.saas.includedFreeAgent : t.saas.noIncludedAgents}
                    {' · '}
                    {isFr
                      ? `+${plan.extraAgentPriceFcfa.toLocaleString('fr-FR')} FCFA / mois par agent supplémentaire`
                      : `+${plan.extraAgentPriceFcfa.toLocaleString('en-US')} FCFA / month per additional agent`}
                  </div>
                </div>

                <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
                  {features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check
                        className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3 pt-2">
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    {isFr
                      ? `Estimation pour ${desiredAgents} agent(s) actif(s)`
                      : `Estimate for ${desiredAgents} active agent(s)`}
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatFcfa(calc.totalMonthlyFcfa, settings.language)} {t.saas.perMonth}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={
                    submittingPlan === plan.code ||
                    (isCurrentPlan && desiredAgents <= activeSubscription.totalAllowedAgents) ||
                    (Boolean(user) && !isSelectedMethodEnabled)
                  }
                  onClick={() => {
                    void handleSubscribe(plan.code);
                  }}
                  data-testid={`subscribe-btn-${plan.code}`}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    isPro
                      ? 'bg-blue-600 text-white hover:bg-blue-500'
                      : 'border border-slate-300 dark:border-slate-700 bg-slate-900 text-white dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>
                    {!user
                      ? isFr
                        ? `Se connecter pour choisir ${plan.code}`
                        : `Sign in to select ${plan.code}`
                      : !isSelectedMethodEnabled
                        ? isFr
                          ? 'Moyen de paiement non activé'
                          : 'Payment method disabled'
                        : isCurrentPlan
                          ? t.saas.currentPlanBtn
                          : isUpgradeCandidate
                            ? t.saas.upgradeToProBtn
                            : `${t.saas.selectPlanBtn} · ${formatPaymentMethodLabel(selectedMethod)} (${formatFcfa(calc.totalMonthlyFcfa, settings.language)})`}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {/* Interactive Monthly Cost Simulator (FCFA) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.saas.calculatorTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="agent-count-estimator"
              className="text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              {t.saas.calculatorLabel}:
            </label>
            <div className="flex items-center gap-1.5">
              {[0, 1, 2, 3, 5].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDesiredAgents(preset)}
                  className={`rounded border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-colors ${
                    desiredAgents === preset
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset}
                </button>
              ))}
              <input
                id="agent-count-estimator"
                type="number"
                min={0}
                max={50}
                value={desiredAgents}
                onChange={(e) => setDesiredAgents(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2 py-1 font-mono text-xs text-slate-900 dark:text-white tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-4">{t.saas.planLabel}</th>
                <th className="py-2 pr-4">{isFr ? 'Base mensuelle' : 'Base fee'}</th>
                <th className="py-2 pr-4">{isFr ? 'Inclus gratuit' : 'Free included'}</th>
                <th className="py-2 pr-4">{isFr ? 'Agents facturés (+2 000)' : 'Billable extra'}</th>
                <th className="py-2 text-right">{t.saas.calculatorTotal}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              <tr>
                <td className="py-2.5 pr-4 font-sans font-semibold text-slate-900 dark:text-white">
                  STARTER
                </td>
                <td className="py-2.5 pr-4">{formatFcfa(starterCalc.baseMonthlyFcfa, settings.language)}</td>
                <td className="py-2.5 pr-4">{starterCalc.includedAgents}</td>
                <td className="py-2.5 pr-4">
                  {starterCalc.billableExtraAgents} ({formatFcfa(starterCalc.extraAgentsTotalFcfa, settings.language)})
                </td>
                <td className="py-2.5 text-right font-bold text-slate-900 dark:text-white">
                  {formatFcfa(starterCalc.totalMonthlyFcfa, settings.language)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-sans font-semibold text-blue-600 dark:text-blue-400">
                  PRO
                </td>
                <td className="py-2.5 pr-4">{formatFcfa(proCalc.baseMonthlyFcfa, settings.language)}</td>
                <td className="py-2.5 pr-4 text-emerald-600 dark:text-emerald-400 font-semibold">
                  {proCalc.includedAgents}
                </td>
                <td className="py-2.5 pr-4">
                  {proCalc.billableExtraAgents} ({formatFcfa(proCalc.extraAgentsTotalFcfa, settings.language)})
                </td>
                <td className="py-2.5 text-right font-bold text-blue-600 dark:text-blue-400">
                  {formatFcfa(proCalc.totalMonthlyFcfa, settings.language)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
