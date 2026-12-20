import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  CreditCard,
  ExternalLink,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  calculatePlanMonthlyFcfa,
  CONVERSION_RATES_FROM_XOF,
  formatFcfa,
  formatMoney,
} from '../../shared/billing';
import { CURRENCY_OPTIONS } from '../../shared/i18n';
import {
  convertFcfaForPayPal,
  isTrustedProviderCheckoutUrl,
} from '../../shared/paymentProviders';
import {
  formatPaymentMethodLabel,
  formatProviderLabel,
  getDefaultSelectedMethod,
  PaymentMethodSelector,
} from '../components/PaymentMethodSelector';
import { WaveConfigBanner } from '../components/WaveConfigBanner';
import { getUiCopy } from '../i18n/uiCopy';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type {
  InvoiceRecord,
  PaymentMethodCode,
  PaymentRecord,
  PlanCode,
  ServiceCatalogItem,
} from '../types/nexus';

interface AnnualQuoteData {
  monthlyTotalFcfa: number;
  grossAnnualFcfa: number;
  discountPct: number;
  savingsFcfa: number;
  netAnnualFcfa: number;
}

export const SubscriptionsPage: React.FC = () => {
  const {
    user,
    plansCatalog,
    billingOverview,
    publicWaveReadiness,
    publicMultiProviderReadiness,
    settings,
    updateLocalePreferences,
    startWaveCheckout,
    verifyWavePayment,
    refreshBillingOverview,
    navigate,
    t,
  } = useNexus();

  const isFr = settings.language === 'fr';
  const copy = getUiCopy(settings.language);
  const activeCurrency = settings.currency ?? 'XOF';
  const formatPrice = (fcfa: number) => formatMoney(fcfa, activeCurrency, settings.language);
  const formatCanonicalRef = (fcfa: number) =>
    activeCurrency !== 'XOF' ? ` (${formatFcfa(fcfa, settings.language)})` : '';
  const multiReadiness = billingOverview?.multiProviderReadiness ?? publicMultiProviderReadiness;
  const readiness = billingOverview?.waveReadiness ?? publicWaveReadiness;

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [desiredAgents, setDesiredAgents] = useState<number>(1);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodCode>(() =>
    getDefaultSelectedMethod(multiReadiness)
  );
  const [paypalCurrency, setPaypalCurrency] = useState<'EUR' | 'USD'>(() =>
    activeCurrency === 'USD' ? 'USD' : 'EUR'
  );
  const [submittingPlan, setSubmittingPlan] = useState<PlanCode | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<{
    payment: PaymentRecord;
    invoice: InvoiceRecord;
    waveConfigured: boolean;
    configMessage?: string;
  } | null>(null);
  const [annualOrderNotice, setAnnualOrderNotice] = useState<{
    paymentId?: string;
    orderReference: string;
    amountFcfa: number;
    checkoutUrl: string | null;
    provider: string;
    label: string;
  } | null>(null);
  const [verifyingOrder, setVerifyingOrder] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  // Annual quotes + 10-stream enterprise catalog
  const [starterQuote, setStarterQuote] = useState<AnnualQuoteData | null>(null);
  const [proQuote, setProQuote] = useState<AnnualQuoteData | null>(null);
  const [catalogItems, setCatalogItems] = useState<ServiceCatalogItem[]>([]);
  const [catalogQtyByCode, setCatalogQtyByCode] = useState<Record<string, number>>({});
  const [buyingServiceCode, setBuyingServiceCode] = useState<string | null>(null);

  const activeSubscription =
    billingOverview?.subscription?.status === 'active' ? billingOverview.subscription : null;

  const selectedMethodInfo = multiReadiness?.methods.find((m) => m.method === selectedMethod);
  const isSelectedMethodEnabled = Boolean(selectedMethodInfo?.enabled);

  useEffect(() => {
    if (multiReadiness && !isSelectedMethodEnabled && multiReadiness.anyConfigured) {
      setSelectedMethod(getDefaultSelectedMethod(multiReadiness));
    }
  }, [multiReadiness, isSelectedMethodEnabled]);

  useEffect(() => {
    let active = true;
    const loadCatalog = async () => {
      const res = await apiRequest<{ catalog: ServiceCatalogItem[] }>(
        '/api/monetization/catalog',
        { method: 'GET', lang: settings.language }
      );
      if (active && res.ok && res.data?.catalog) {
        setCatalogItems(res.data.catalog);
      }
    };
    void loadCatalog();
    return () => {
      active = false;
    };
  }, [settings.language]);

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

  useEffect(() => {
    if (billingCycle !== 'annual') return;
    let active = true;
    const extraStarter = Math.max(0, desiredAgents - starterPlan.includedAgents);
    const extraPro = Math.max(0, desiredAgents - proPlan.includedAgents);
    const loadQuotes = async () => {
      const [qS, qP] = await Promise.all([
        apiRequest<{ quote: AnnualQuoteData }>(
          `/api/monetization/annual-quote?plan=STARTER&extraAgents=${extraStarter}`,
          { method: 'GET', lang: settings.language }
        ),
        apiRequest<{ quote: AnnualQuoteData }>(
          `/api/monetization/annual-quote?plan=PRO&extraAgents=${extraPro}`,
          { method: 'GET', lang: settings.language }
        ),
      ]);
      if (!active) return;
      if (qS.ok && qS.data?.quote) setStarterQuote(qS.data.quote);
      if (qP.ok && qP.data?.quote) setProQuote(qP.data.quote);
    };
    void loadQuotes();
    return () => {
      active = false;
    };
  }, [billingCycle, desiredAgents, starterPlan.includedAgents, proPlan.includedAgents, settings.language]);

  const computeLocalAnnual = (monthlyTotalFcfa: number): AnnualQuoteData => {
    const gross = monthlyTotalFcfa * 12;
    const net = Math.round(gross * 0.85);
    return {
      monthlyTotalFcfa,
      grossAnnualFcfa: gross,
      discountPct: 15,
      savingsFcfa: gross - net,
      netAnnualFcfa: net,
    };
  };

  const handleSubscribe = async (planCode: PlanCode) => {
    setCheckoutError(null);
    setAnnualOrderNotice(null);
    if (!user) {
      navigate('account');
      return;
    }

    const planObj = planCode === 'PRO' ? proPlan : starterPlan;
    const extraForOrder = Math.max(0, desiredAgents - planObj.includedAgents);

    if (billingCycle === 'annual') {
      setSubmittingPlan(planCode);
      setCheckoutError(null);
      setVerifyFeedback(null);
      const res = await apiRequest<{
        ok: boolean;
        paymentId?: string;
        orderReference: string;
        amountFcfa: number;
        checkoutUrl: string | null;
        provider: string;
      }>('/api/monetization/checkout', {
        method: 'POST',
        lang: settings.language,
        body: JSON.stringify({
          kind: 'annual_subscription',
          planCode,
          extraAgentsCount: extraForOrder,
          paymentMethod: selectedMethod,
          paypalCurrency: selectedMethod === 'paypal' ? paypalCurrency : undefined,
        }),
      });
      setSubmittingPlan(null);
      if (!res.ok || !res.data) {
        setCheckoutError(
          res.error ??
            (isFr
              ? 'Impossible d’initier la commande annuelle.'
              : 'Unable to initiate annual order.')
        );
        return;
      }
      setAnnualOrderNotice({
        paymentId: res.data.paymentId,
        orderReference: res.data.orderReference,
        amountFcfa: res.data.amountFcfa,
        checkoutUrl: res.data.checkoutUrl,
        provider: res.data.provider,
        label: isFr ? `Abonnement annuel ${planCode} (-15%)` : `Annual ${planCode} Plan (-15%)`,
      });
      await refreshBillingOverview();
      return;
    }

    const isUpgrade =
      Boolean(activeSubscription) &&
      activeSubscription?.planCode === 'STARTER' &&
      planCode === 'PRO';

    setSubmittingPlan(planCode);
    const res = await startWaveCheckout({
      kind: isUpgrade ? 'upgrade' : 'subscription',
      planCode,
      paymentMethod: selectedMethod,
      paypalCurrency: selectedMethod === 'paypal' ? paypalCurrency : undefined,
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

  const handleCatalogCheckout = async (item: ServiceCatalogItem) => {
    setCheckoutError(null);
    setAnnualOrderNotice(null);
    if (!user) {
      navigate('account');
      return;
    }
    setVerifyFeedback(null);
    const qty = Math.max(1, catalogQtyByCode[item.code] ?? 1);
    setBuyingServiceCode(item.code);
    const res = await apiRequest<{
      ok: boolean;
      paymentId?: string;
      orderReference: string;
      amountFcfa: number;
      checkoutUrl: string | null;
      provider: string;
    }>('/api/monetization/checkout', {
      method: 'POST',
      lang: settings.language,
      body: JSON.stringify({
        kind: 'catalog_service',
        serviceCode: item.code,
        quantity: qty,
        paymentMethod: selectedMethod,
        paypalCurrency: selectedMethod === 'paypal' ? paypalCurrency : undefined,
      }),
    });
    setBuyingServiceCode(null);
    if (!res.ok || !res.data) {
      setCheckoutError(
        res.error ??
          (isFr
            ? 'Impossible d’initier la commande de service B2B.'
            : 'Unable to start B2B service checkout.')
      );
      return;
    }
    setAnnualOrderNotice({
      paymentId: res.data.paymentId,
      orderReference: res.data.orderReference,
      amountFcfa: res.data.amountFcfa,
      checkoutUrl: res.data.checkoutUrl,
      provider: res.data.provider,
      label: `${isFr ? item.nameFr : item.nameEn} (×${qty})`,
    });
    await refreshBillingOverview();
  };

  const handleVerifyInlineOrder = async (paymentId: string) => {
    setVerifyFeedback(null);
    setVerifyingOrder(true);
    const res = await verifyWavePayment(paymentId);
    setVerifyingOrder(false);
    if (!res.ok) {
      setVerifyFeedback({
        type: 'err',
        text: res.error ?? (isFr ? 'Impossible de vérifier la transaction.' : 'Unable to verify payment.'),
      });
      return;
    }
    const p = res.payment;
    if (p?.status === 'succeeded') {
      setCreatedOrder((prev) => (prev && prev.payment.id === p.id ? { ...prev, payment: p } : prev));
      setVerifyFeedback({
        type: 'ok',
        text: isFr
          ? `Paiement confirmé et capturé (${p.providerCaptureId || p.orderReference}). Votre abonnement ${p.planCode} est actif.`
          : `Payment confirmed and captured (${p.providerCaptureId || p.orderReference}). Your ${p.planCode} subscription is active.`,
      });
    } else if (p?.status === 'failed' || p?.status === 'expired') {
      setVerifyFeedback({
        type: 'err',
        text:
          p.failureReason ||
          res.message ||
          (isFr ? 'Le paiement a échoué ou a été annulé.' : 'Payment failed or cancelled.'),
      });
    } else {
      setVerifyFeedback({
        type: 'warn',
        text:
          res.message ||
          (isFr
            ? 'Paiement toujours en attente. Approuvez d’abord la commande auprès du prestataire puis relancez la vérification.'
            : 'Payment still pending approval.'),
      });
    }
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

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {/* Display Currency Switcher (XOF / EUR / USD) */}
          <div
            role="group"
            aria-label={isFr ? 'Devise d’affichage' : 'Display currency'}
            className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-1"
          >
            {CURRENCY_OPTIONS.map((curr) => (
              <button
                key={curr.code}
                type="button"
                onClick={() => {
                  void updateLocalePreferences({ currency: curr.code });
                }}
                data-testid={`currency-switcher-${curr.code}`}
                aria-pressed={activeCurrency === curr.code}
                className={`rounded px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                  activeCurrency === curr.code
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {curr.code}
              </button>
            ))}
          </div>

          {/* Monthly vs Annual (-15%) Switch */}
          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-1">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              data-testid="billing-cycle-monthly"
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                billingCycle === 'monthly'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isFr ? 'Mensuel' : 'Monthly'}
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              data-testid="billing-cycle-annual"
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                billingCycle === 'annual'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isFr ? 'Annuel (-15%)' : 'Annual (-15%)'}
            </button>
          </div>

          {user && (
            <button
              type="button"
              onClick={() => navigate('billing')}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
              <span>{t.nav.billing}</span>
            </button>
          )}
        </div>
      </div>

      <WaveConfigBanner readiness={readiness} multiReadiness={multiReadiness} />

      {activeCurrency !== 'XOF' && (
        <div
          role="note"
          data-testid="currency-conversion-notice"
          className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-900 dark:text-blue-200"
        >
          {isFr
            ? `Affichage en ${activeCurrency} (1 EUR = ${CONVERSION_RATES_FROM_XOF.EUR} FCFA · 1 USD ≈ ${CONVERSION_RATES_FROM_XOF.USD} FCFA). Wave et Orange Money facturent en FCFA (XOF) ; PayPal facture en EUR ou USD.`
            : `Displayed in ${activeCurrency} (1 EUR = ${CONVERSION_RATES_FROM_XOF.EUR} FCFA · 1 USD ≈ ${CONVERSION_RATES_FROM_XOF.USD} FCFA). Wave and Orange Money settle in FCFA (XOF); PayPal settles in EUR or USD.`}
        </div>
      )}

      <PaymentMethodSelector
        readiness={multiReadiness}
        selectedMethod={selectedMethod}
        onSelectMethod={setSelectedMethod}
        paypalCurrency={paypalCurrency}
        onPaypalCurrencyChange={setPaypalCurrency}
      />

      {checkoutError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          {checkoutError}
        </div>
      )}

      {verifyFeedback && (
        <div
          role={verifyFeedback.type === 'err' ? 'alert' : 'status'}
          data-testid="subscriptions-verify-feedback"
          className={`rounded-lg border px-4 py-3 text-xs sm:text-sm ${
            verifyFeedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : verifyFeedback.type === 'warn'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {verifyFeedback.text}
        </div>
      )}

      {annualOrderNotice && (
        <section
          aria-label={isFr ? 'Commande annuelle ou service B2B' : 'Annual or B2B order'}
          className="rounded-lg border border-emerald-500/40 bg-white dark:bg-[#0E1729] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
              {annualOrderNotice.orderReference} · {annualOrderNotice.provider.toUpperCase()}
              {annualOrderNotice.provider === 'paypal' ? ' (SANDBOX)' : ''}
            </div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {annualOrderNotice.label} — {formatPrice(annualOrderNotice.amountFcfa)}
              {formatCanonicalRef(annualOrderNotice.amountFcfa)}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {annualOrderNotice.checkoutUrl &&
              isTrustedProviderCheckoutUrl(annualOrderNotice.checkoutUrl) && (
                <a
                  href={annualOrderNotice.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <span>
                    {annualOrderNotice.provider === 'paypal'
                      ? isFr
                        ? 'Approuver sur PayPal'
                        : 'Approve on PayPal'
                      : t.saas.wavePayBtn}
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            {annualOrderNotice.paymentId && (
              <button
                type="button"
                disabled={verifyingOrder}
                onClick={() => {
                  void handleVerifyInlineOrder(annualOrderNotice.paymentId!);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 disabled:opacity-50"
              >
                <span>
                  {verifyingOrder
                    ? '...'
                    : annualOrderNotice.provider === 'paypal'
                      ? isFr
                        ? 'Vérifier et capturer PayPal'
                        : 'Verify & Capture PayPal'
                      : t.saas.waveVerifyBtn}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('billing')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <span>{t.nav.billing}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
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
                {formatProviderLabel(createdOrder.payment.provider)}
                {createdOrder.payment.provider === 'paypal'
                  ? createdOrder.payment.paymentEnvironment === 'live'
                    ? ' · Live'
                    : ' · Sandbox'
                  : ''}
                )
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {isFr
                  ? `Commande ${createdOrder.payment.planCode} enregistrée (${formatPrice(createdOrder.payment.amountFcfa)}${formatCanonicalRef(createdOrder.payment.amountFcfa)})`
                  : `${createdOrder.payment.planCode} Order Created (${formatPrice(createdOrder.payment.amountFcfa)}${formatCanonicalRef(createdOrder.payment.amountFcfa)})`}
              </h2>
            </div>

            <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums text-end">
              <div>
                {createdOrder.payment.providerCurrency &&
                typeof createdOrder.payment.providerAmount === 'number'
                  ? `${createdOrder.payment.providerAmount.toFixed(2)} ${createdOrder.payment.providerCurrency}`
                  : formatPrice(createdOrder.payment.amountFcfa)}
              </div>
              <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {formatFcfa(createdOrder.payment.amountFcfa, settings.language)}
              </div>
            </div>
          </div>

          {createdOrder.payment.status === 'succeeded' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300">
              <span>
                {isFr
                  ? `Paiement confirmé (${createdOrder.payment.providerCaptureId || createdOrder.payment.orderReference}). Abonnement ${createdOrder.payment.planCode} actif.`
                  : `Payment confirmed (${createdOrder.payment.providerCaptureId || createdOrder.payment.orderReference}).`}
              </span>
              <button
                type="button"
                onClick={() => navigate('billing')}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <span>{t.nav.billing}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : createdOrder.payment.checkoutUrl &&
            isTrustedProviderCheckoutUrl(createdOrder.payment.checkoutUrl) ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-xl">
                {createdOrder.payment.provider === 'paypal'
                  ? createdOrder.payment.paymentEnvironment === 'live'
                    ? isFr
                      ? 'Paiement réel PayPal Live : approuvez le paiement dans la fenêtre PayPal puis revenez ou cliquez sur « Vérifier et capturer via PayPal » pour activer votre abonnement côté serveur.'
                      : 'PayPal Live payment: approve payment in PayPal, then verify & capture server-side.'
                    : isFr
                      ? 'Mode Test PayPal Sandbox : approuvez le paiement dans la fenêtre PayPal puis revenez ou cliquez sur « Vérifier et capturer via PayPal » pour activer votre abonnement côté serveur.'
                      : 'PayPal Sandbox Test Mode: approve payment in PayPal, then verify & capture server-side.'
                  : t.saas.wavePendingNotice}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={createdOrder.payment.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="provider-checkout-link"
                  className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
                >
                  <span>
                    {createdOrder.payment.provider === 'paypal'
                      ? createdOrder.payment.paymentEnvironment === 'live'
                        ? isFr
                          ? 'Payer sur PayPal'
                          : 'Pay on PayPal'
                        : isFr
                          ? 'Approuver sur PayPal Sandbox'
                          : 'Approve on PayPal Sandbox'
                      : `${t.saas.wavePayBtn} (${formatPaymentMethodLabel(createdOrder.payment.paymentMethod)})`}
                  </span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  disabled={verifyingOrder}
                  data-testid="verify-created-order-btn"
                  onClick={() => {
                    void handleVerifyInlineOrder(createdOrder.payment.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-500/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 disabled:opacity-50"
                >
                  <span>
                    {verifyingOrder
                      ? '...'
                      : createdOrder.payment.provider === 'paypal'
                        ? isFr
                          ? 'Vérifier et capturer via PayPal'
                          : 'Verify & Capture via PayPal'
                        : t.saas.waveVerifyBtn}
                  </span>
                </button>
              </div>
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
          const annualQuote = isPro
            ? proQuote ?? computeLocalAnnual(calc.totalMonthlyFcfa)
            : starterQuote ?? computeLocalAnnual(calc.totalMonthlyFcfa);
          const displayOrderAmount =
            billingCycle === 'annual' ? annualQuote.netAnnualFcfa : calc.totalMonthlyFcfa;

          const isCurrentPlan =
            billingCycle === 'monthly' && activeSubscription?.planCode === plan.code;
          const isUpgradeCandidate =
            billingCycle === 'monthly' &&
            Boolean(activeSubscription) &&
            activeSubscription?.planCode === 'STARTER' &&
            isPro;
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
                      {formatPrice(plan.monthlyPriceFcfa)}
                    </span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      {t.saas.perMonth}
                    </span>
                    {activeCurrency !== 'XOF' && (
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        ({formatFcfa(plan.monthlyPriceFcfa, settings.language)})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {plan.includedAgents > 0 ? t.saas.includedFreeAgent : t.saas.noIncludedAgents}
                    {' · '}
                    {isFr
                      ? `+${formatPrice(plan.extraAgentPriceFcfa)} / mois par agent supplémentaire`
                      : `+${formatPrice(plan.extraAgentPriceFcfa)} / month per additional agent`}
                  </div>
                </div>

                <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
                  {features.map((feat) => {
                    const formattedFeat =
                      activeCurrency !== 'XOF'
                        ? feat.replace(
                            /2[\s\u00A0\u202F,]000\s*FCFA/g,
                            `${formatPrice(plan.extraAgentPriceFcfa)} (${formatFcfa(plan.extraAgentPriceFcfa, settings.language)})`
                          )
                        : feat;
                    return (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check
                          className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                        <span>{formattedFeat}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="space-y-3 pt-2">
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    {billingCycle === 'annual'
                      ? isFr
                        ? `Annuel (-15%, économie ${formatPrice(annualQuote.savingsFcfa)}) · ${desiredAgents} agent(s)`
                        : `Annual (-15%, save ${formatPrice(annualQuote.savingsFcfa)}) · ${desiredAgents} agent(s)`
                      : isFr
                        ? `Estimation pour ${desiredAgents} agent(s) actif(s)`
                        : `Estimate for ${desiredAgents} active agent(s)`}
                  </span>
                  <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums text-end">
                    <div>
                      {formatPrice(displayOrderAmount)}{' '}
                      {billingCycle === 'annual' ? (isFr ? '/ an' : '/ yr') : t.saas.perMonth}
                    </div>
                    {(() => {
                      const ppQuote = convertFcfaForPayPal(displayOrderAmount, paypalCurrency);
                      return (
                        <div
                          data-testid={`paypal-precheckout-${plan.code}`}
                          className={`text-[11px] mt-0.5 ${
                            selectedMethod === 'paypal'
                              ? 'font-semibold text-indigo-600 dark:text-indigo-400'
                              : 'font-normal text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          PayPal ({ppQuote.currencyCode}): {ppQuote.value} {ppQuote.currencyCode} (
                          {formatFcfa(displayOrderAmount, settings.language)})
                        </div>
                      );
                    })()}
                  </div>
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
                            : `${t.saas.selectPlanBtn} · ${formatPaymentMethodLabel(selectedMethod)} (${formatPrice(displayOrderAmount)}${formatCanonicalRef(displayOrderAmount)})`}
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
          <table className="w-full text-start text-xs sm:text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pe-4">{t.saas.planLabel}</th>
                <th className="py-2 pe-4">{isFr ? 'Base mensuelle' : 'Base fee'}</th>
                <th className="py-2 pe-4">{isFr ? 'Inclus gratuit' : 'Free included'}</th>
                <th className="py-2 pe-4">
                  {isFr
                    ? `Agents facturés (+${formatPrice(starterPlan.extraAgentPriceFcfa)})`
                    : `Billable extra (+${formatPrice(starterPlan.extraAgentPriceFcfa)})`}
                </th>
                <th className="py-2 text-end">{t.saas.calculatorTotal}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              <tr>
                <td className="py-2.5 pe-4 font-sans font-semibold text-slate-900 dark:text-white">
                  STARTER
                </td>
                <td className="py-2.5 pe-4">{formatPrice(starterCalc.baseMonthlyFcfa)}</td>
                <td className="py-2.5 pe-4">{starterCalc.includedAgents}</td>
                <td className="py-2.5 pe-4">
                  {starterCalc.billableExtraAgents} ({formatPrice(starterCalc.extraAgentsTotalFcfa)})
                </td>
                <td className="py-2.5 text-end font-bold text-slate-900 dark:text-white">
                  {formatPrice(starterCalc.totalMonthlyFcfa)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pe-4 font-sans font-semibold text-blue-600 dark:text-blue-400">
                  PRO
                </td>
                <td className="py-2.5 pe-4">{formatPrice(proCalc.baseMonthlyFcfa)}</td>
                <td className="py-2.5 pe-4 text-emerald-600 dark:text-emerald-400 font-semibold">
                  {proCalc.includedAgents}
                </td>
                <td className="py-2.5 pe-4">
                  {proCalc.billableExtraAgents} ({formatPrice(proCalc.extraAgentsTotalFcfa)})
                </td>
                <td className="py-2.5 text-end font-bold text-blue-600 dark:text-blue-400">
                  {formatPrice(proCalc.totalMonthlyFcfa)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Enterprise Service Catalog & B2B Credits (10 revenue streams) */}
      {catalogItems.length > 0 && (
        <section
          data-testid="enterprise-catalog-section"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isFr
                  ? 'Catalogue Services Entreprise, Crédits & Déploiements B2B'
                  : 'Enterprise Services, Usage Credits & B2B Deployments'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? 'Commandez des packs de crédits d’actions IA, un accès API dédié, des intégrations avancées ou un accompagnement sur mesure.'
                  : 'Order AI action credit packs, dedicated API access, advanced integrations, or enterprise onboarding.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {catalogItems.map((item) => {
              const qty = catalogQtyByCode[item.code] ?? 1;
              const isBusy = buyingServiceCode === item.code;
              return (
                <article
                  key={item.code}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase text-blue-600 dark:text-blue-400">
                        {item.revenueType}
                      </span>
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums text-end">
                        {formatPrice(item.unitPriceFcfa)}
                        {activeCurrency !== 'XOF' && (
                          <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                            {formatFcfa(item.unitPriceFcfa, settings.language)}
                          </span>
                        )}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {isFr ? item.nameFr : item.nameEn}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {isFr ? item.descriptionFr : item.descriptionEn}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <label htmlFor={`qty-${item.code}`} className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isFr ? 'Qté' : 'Qty'}
                      </label>
                      <input
                        id={`qty-${item.code}`}
                        type="number"
                        min={1}
                        max={20}
                        value={qty}
                        onChange={(e) =>
                          setCatalogQtyByCode((prev) => ({
                            ...prev,
                            [item.code]: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                          }))
                        }
                        className="w-14 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2 py-1 font-mono text-xs text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || (Boolean(user) && !isSelectedMethodEnabled)}
                      onClick={() => {
                        void handleCatalogCheckout(item);
                      }}
                      className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      {!user
                        ? isFr
                          ? 'Connexion requise'
                          : 'Sign in'
                        : isBusy
                          ? '...'
                          : isFr
                            ? `Commander (${formatPrice(item.unitPriceFcfa * qty)}${formatCanonicalRef(item.unitPriceFcfa * qty)})`
                            : `Order (${formatPrice(item.unitPriceFcfa * qty)}${formatCanonicalRef(item.unitPriceFcfa * qty)})`}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
