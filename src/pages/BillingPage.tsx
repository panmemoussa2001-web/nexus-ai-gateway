import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bot,
  Check,
  CreditCard,
  ExternalLink,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { CONVERSION_RATES_FROM_XOF, formatFcfa, formatMoney } from '../../shared/billing';
import {
  CURRENCY_OPTIONS,
  formatDateWithLocale,
  getBcp47Locale,
} from '../../shared/i18n';
import { isTrustedProviderCheckoutUrl } from '../../shared/paymentProviders';
import {
  formatPaymentMethodLabel,
  formatProviderLabel,
  getDefaultSelectedMethod,
  PaymentMethodSelector,
} from '../components/PaymentMethodSelector';
import { WaveConfigBanner } from '../components/WaveConfigBanner';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type { InvoiceRecord, PaymentMethodCode } from '../types/nexus';

interface UsageLedgerItem {
  id: string;
  metricType: string;
  creditsDelta: number;
  amountFcfa: number;
  note: string;
  createdAt: string;
}

export const BillingPage: React.FC = () => {
  const {
    user,
    billingOverview,
    billingLoading,
    publicMultiProviderReadiness,
    refreshBillingOverview,
    startWaveCheckout,
    verifyWavePayment,
    capturePayPalPayment,
    cancelPayPalPayment,
    settings,
    updateLocalePreferences,
    navigate,
    t,
  } = useNexus();

  const isFr = settings.language === 'fr';
  const activeCurrency = settings.currency ?? 'XOF';
  const formatPrice = (fcfa: number) => formatMoney(fcfa, activeCurrency, settings.language);
  const formatLocaleDate = (iso: string | null | undefined, includeTime = false) =>
    formatDateWithLocale(iso, {
      language: settings.language,
      timezone: settings.timezone,
      dateFormat: settings.dateFormat,
      includeTime,
    });
  const multiReadiness = billingOverview?.multiProviderReadiness ?? publicMultiProviderReadiness;
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodCode>(() =>
    getDefaultSelectedMethod(multiReadiness)
  );
  const [paypalCurrency, setPaypalCurrency] = useState<'EUR' | 'USD'>(() =>
    activeCurrency === 'USD' ? 'USD' : 'EUR'
  );
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [renewBusy, setRenewBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);

  // Usage credits ledger
  const [creditsBalance, setCreditsBalance] = useState<number>(0);
  const [usageRecords, setUsageRecords] = useState<UsageLedgerItem[]>([]);
  const [paypalReturnLoading, setPaypalReturnLoading] = useState(false);
  const handledPayPalReturnRef = useRef(false);

  const selectedMethodInfo = multiReadiness?.methods.find((m) => m.method === selectedMethod);
  const isSelectedMethodEnabled = Boolean(selectedMethodInfo?.enabled);

  useEffect(() => {
    if (multiReadiness && !isSelectedMethodEnabled && multiReadiness.anyConfigured) {
      setSelectedMethod(getDefaultSelectedMethod(multiReadiness));
    }
  }, [multiReadiness, isSelectedMethodEnabled]);

  useEffect(() => {
    if (!user || handledPayPalReturnRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const providerParam = (params.get('provider') || '').toLowerCase();
    const paymentStatusParam = (params.get('payment_status') || '').toLowerCase();
    const refParam = params.get('ref') || undefined;
    const tokenParam = params.get('token') || undefined;

    if (providerParam !== 'paypal' || !['success', 'cancel'].includes(paymentStatusParam)) {
      return;
    }

    handledPayPalReturnRef.current = true;
    const cleanParams = new URLSearchParams(window.location.search);
    for (const k of ['payment_status', 'provider', 'ref', 'token', 'PayerID', 'ba_token']) {
      cleanParams.delete(k);
    }
    const cleanSearch = cleanParams.toString();
    const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);

    if (paymentStatusParam === 'cancel') {
      setPaypalReturnLoading(true);
      void (async () => {
        const res = await cancelPayPalPayment({
          orderReference: refParam,
          providerOrderId: tokenParam,
        });
        setPaypalReturnLoading(false);
        if (!res.ok) {
          setActionError(
            res.error ??
              'Paiement PayPal annulé. Aucun abonnement n’a été activé.'
          );
          return;
        }
        setActionError(
          res.message ??
            'Paiement PayPal annulé par l’utilisateur. Aucun débit n’a été effectué et aucun abonnement n’a été activé.'
        );
      })();
      return;
    }

    setPaypalReturnLoading(true);
    setActionMsg(
      'Vérification et capture du paiement PayPal en cours côté serveur...'
    );
    void (async () => {
      const res = await capturePayPalPayment({
        orderReference: refParam,
        providerOrderId: tokenParam,
      });
      setPaypalReturnLoading(false);
      if (!res.ok) {
        setActionMsg(null);
        setActionError(
          res.error ??
            'Échec de la vérification PayPal côté serveur. Aucun abonnement n’a été activé.'
        );
        return;
      }
      const p = res.payment;
      if (p?.status === 'succeeded') {
        const envLabel = p.paymentEnvironment === 'live' ? 'Live' : 'Sandbox';
        setActionError(null);
        setActionMsg(
          `Paiement PayPal ${envLabel} confirmé et capturé (${p.providerCaptureId || p.orderReference}). Abonnement ${p.planCode} activé.`
        );
      } else if (p?.status === 'failed' || p?.status === 'expired') {
        setActionMsg(null);
        setActionError(
          p.failureReason ||
            res.message ||
            'Le paiement PayPal a échoué ou a été refusé. Aucun abonnement n’a été activé.'
        );
      } else {
        setActionMsg(null);
        setActionError(
          res.message ||
            'Aucun abonnement activé : la commande PayPal n’est pas encore approuvée ou capturée côté serveur.'
        );
      }
    })();
  }, [user, capturePayPalPayment, cancelPayPalPayment]);

  const loadUsageCredits = useCallback(async () => {
    if (!user) return;
    const res = await apiRequest<{ creditsBalance: number; records: UsageLedgerItem[] }>(
      '/api/monetization/usage',
      { method: 'GET', lang: settings.language }
    );
    if (res.ok && res.data) {
      setCreditsBalance(res.data.creditsBalance);
      setUsageRecords(res.data.records ?? []);
    }
  }, [user, settings.language]);

  useEffect(() => {
    if (user) {
      void loadUsageCredits();
    } else {
      setCreditsBalance(0);
      setUsageRecords([]);
    }
  }, [user, loadUsageCredits]);

  if (!user) {
    return (
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.saas.billingTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.saas.billingSubtitle}
          </p>
        </div>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 space-y-4">
          {typeof window !== 'undefined' &&
            new URLSearchParams(window.location.search).get('provider') === 'paypal' && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                {new URLSearchParams(window.location.search).get('payment_status') === 'cancel'
                  ? 'Paiement PayPal annulé. Connectez-vous pour consulter vos commandes (aucun abonnement activé).'
                  : 'Retour PayPal détecté. Connectez-vous à votre compte NEXUS pour finaliser la vérification et la capture sécurisée côté serveur.'}
              </div>
            )}
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {isFr
              ? 'Connectez-vous à votre compte client NEXUS pour consulter votre abonnement actif, vos factures en FCFA et vos transactions Wave, Orange Money et PayPal.'
              : 'Sign in to your NEXUS client account to view your active subscription, FCFA invoices, and Wave, Orange Money, and PayPal payments.'}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('account')}
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              <span>{t.common.signIn}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => navigate('subscriptions')}
              className="rounded-md border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.nav.subscriptions}
            </button>
          </div>
        </section>
      </div>
    );
  }

  const sub = billingOverview?.subscription ?? null;
  const plan = billingOverview?.plan ?? null;
  const payments = billingOverview?.payments ?? [];
  const invoices = billingOverview?.invoices ?? [];
  const readiness = billingOverview?.waveReadiness;

  const handleRenew = async () => {
    if (!sub) {
      navigate('subscriptions');
      return;
    }
    setActionError(null);
    setActionMsg(null);
    setRenewBusy(true);
    const res = await startWaveCheckout({
      kind: 'renewal',
      planCode: sub.planCode,
      paymentMethod: selectedMethod,
      paypalCurrency: selectedMethod === 'paypal' ? paypalCurrency : undefined,
    });
    setRenewBusy(false);
    if (!res.ok) {
      setActionError(res.error ?? 'Impossible de créer la commande de renouvellement.');
      return;
    }
    if (res.payment?.checkoutUrl && isTrustedProviderCheckoutUrl(res.payment.checkoutUrl)) {
      setActionMsg(
        isFr
          ? `Session ${formatProviderLabel(res.payment.provider)} (${formatPaymentMethodLabel(res.payment.paymentMethod)}) créée (${res.payment.orderReference}). Utilisez le lien de paiement dans l’historique ci-dessous.`
          : `${formatProviderLabel(res.payment.provider)} (${formatPaymentMethodLabel(res.payment.paymentMethod)}) session created (${res.payment.orderReference}). Use the checkout link below.`
      );
    } else {
      setActionMsg(res.configMessage ?? t.saas.waveConfigNeededBody);
    }
  };

  const handleToggleCancel = async () => {
    if (!sub) return;
    setActionError(null);
    setActionMsg(null);
    setCancelBusy(true);
    const nextCancel = !sub.cancelAtPeriodEnd;
    const res = await apiRequest<{ ok: boolean; cancelAtPeriodEnd: boolean }>(
      '/api/subscriptions/cancel',
      {
        method: 'POST',
        lang: settings.language,
        body: JSON.stringify({ cancelAtPeriodEnd: nextCancel }),
      }
    );
    setCancelBusy(false);
    if (!res.ok) {
      setActionError(res.error ?? 'Impossible de mettre à jour la résiliation.');
      return;
    }
    setActionMsg(
      nextCancel
        ? isFr
          ? 'Résiliation programmée à la fin de la période en cours.'
          : 'Cancellation scheduled at the end of the current period.'
        : isFr
          ? 'Renouvellement de l’abonnement réactivé.'
          : 'Subscription renewal reactivated.'
    );
    await refreshBillingOverview();
  };

  const handleVerifyPayment = async (paymentId: string) => {
    setActionError(null);
    setActionMsg(null);
    setBusyPaymentId(paymentId);
    const res = await verifyWavePayment(paymentId);
    setBusyPaymentId(null);
    if (!res.ok) {
      setActionError(res.error ?? 'Vérification impossible.');
      return;
    }
    const p = res.payment;
    if (p?.status === 'succeeded') {
      setActionMsg(
        res.message ??
          (isFr
            ? `Paiement confirmé (${p.providerCaptureId || p.orderReference}). Abonnement ${p.planCode} activé.`
            : `Payment confirmed (${p.providerCaptureId || p.orderReference}). Subscription active.`)
      );
    } else if (p?.status === 'failed' || p?.status === 'expired') {
      setActionError(
        p.failureReason ||
          res.message ||
          (isFr ? 'Le paiement a échoué ou a été annulé.' : 'Payment failed or cancelled.')
      );
    } else {
      setActionMsg(
        res.message ??
          (isFr
            ? `Statut vérifié : ${p?.status ?? 'pending'}`
            : `Verified status: ${p?.status ?? 'pending'}`)
      );
    }
  };

  const statusLabel = (s: string) => {
    if (isFr) {
      switch (s) {
        case 'active':
          return 'Actif';
        case 'expired':
          return 'Expiré';
        case 'pending':
          return 'En attente';
        case 'succeeded':
        case 'paid':
          return 'Payé / Confirmé';
        case 'failed':
          return 'Échoué';
        case 'refunded':
          return 'Remboursé';
        default:
          return s;
      }
    }
    return s;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.saas.billingTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.saas.billingSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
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
                data-testid={`billing-currency-switcher-${curr.code}`}
                aria-pressed={activeCurrency === curr.code}
                className={`rounded px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                  activeCurrency === curr.code
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {curr.code}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={billingLoading}
            onClick={() => {
              void refreshBillingOverview();
              void loadUsageCredits();
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.account.refreshSessionsBtn}</span>
          </button>
        </div>
      </div>

      <WaveConfigBanner readiness={readiness} multiReadiness={multiReadiness} />

      {activeCurrency !== 'XOF' && (
        <div
          role="note"
          data-testid="billing-currency-conversion-notice"
          className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-900 dark:text-blue-200"
        >
          {isFr
            ? `Affichage indicatif en ${activeCurrency} (1 EUR = ${CONVERSION_RATES_FROM_XOF.EUR} FCFA · 1 USD ≈ ${CONVERSION_RATES_FROM_XOF.USD} FCFA). Les montants officiels facturés sont libellés en FCFA (XOF).`
            : `Indicative display in ${activeCurrency} (1 EUR = ${CONVERSION_RATES_FROM_XOF.EUR} FCFA · 1 USD ≈ ${CONVERSION_RATES_FROM_XOF.USD} FCFA). Official billed amounts are settled in FCFA (XOF).`}
        </div>
      )}

      <PaymentMethodSelector
        compact
        readiness={multiReadiness}
        selectedMethod={selectedMethod}
        onSelectMethod={setSelectedMethod}
        paypalCurrency={paypalCurrency}
        onPaypalCurrencyChange={setPaypalCurrency}
      />

      {paypalReturnLoading && (
        <div
          role="status"
          data-testid="paypal-return-loading"
          className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-3 text-xs sm:text-sm text-blue-800 dark:text-blue-200"
        >
          Vérification sécurisée de la transaction PayPal auprès des serveurs PayPal...
        </div>
      )}
      {actionError && (
        <div
          role="alert"
          data-testid="billing-action-error"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          {actionError}
        </div>
      )}
      {actionMsg && (
        <div
          role="status"
          data-testid="billing-action-status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200"
        >
          {actionMsg}
        </div>
      )}

      {/* Expiry Warnings */}
      {sub?.status === 'expired' && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs sm:text-sm text-rose-800 dark:text-rose-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t.saas.expiredSuspendedWarning}</span>
          </div>
          <button
            type="button"
            disabled={renewBusy || !isSelectedMethodEnabled}
            onClick={() => {
              void handleRenew();
            }}
            className="rounded-md bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            {t.saas.renewBtn}
          </button>
        </div>
      )}

      {billingOverview?.expiringSoon && sub?.status === 'active' && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200"
        >
          <span>
            {t.saas.expiringSoonWarning} ({billingOverview.expiresInDays}{' '}
            {isFr ? 'jour(s)' : 'day(s)'})
          </span>
          <button
            type="button"
            disabled={renewBusy || !isSelectedMethodEnabled}
            onClick={() => {
              void handleRenew();
            }}
            className="rounded-md bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            {t.saas.renewBtn}
          </button>
        </div>
      )}

      {/* Subscription Summary Card */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 space-y-5">
        {!sub ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {t.saas.noSubscriptionTitle}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t.saas.noSubscriptionBody}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('subscriptions')}
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <span>{t.nav.subscriptions}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{user.email}</span>
                  <span aria-hidden="true">·</span>
                  <span>{sub.id}</span>
                  {sub.cancelAtPeriodEnd && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-sans font-semibold text-amber-700 dark:text-amber-300">
                      {isFr ? 'Résiliation à l’échéance' : 'Cancels at period end'}
                    </span>
                  )}
                </div>
                <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                  {t.saas.planLabel} {sub.planCode} — {statusLabel(sub.status)}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={renewBusy || !isSelectedMethodEnabled}
                  onClick={() => {
                    void handleRenew();
                  }}
                  className="rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {t.saas.renewBtn}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('subscriptions')}
                  className="rounded-md border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.saas.changePlanBtn}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('agents')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                >
                  <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.saas.createAgentBtn}</span>
                </button>
                {sub.status === 'active' && (
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => {
                      void handleToggleCancel();
                    }}
                    data-testid="toggle-cancel-subscription-btn"
                    className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    {sub.cancelAtPeriodEnd
                      ? isFr
                        ? 'Annuler la résiliation'
                        : 'Keep subscription'
                      : isFr
                        ? 'Résilier à l’échéance'
                        : 'Cancel at period end'}
                  </button>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t.saas.monthlyRate}</dt>
                <dd className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatPrice(sub.monthlyPriceFcfa)}
                  {activeCurrency !== 'XOF' && (
                    <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {formatFcfa(sub.monthlyPriceFcfa, settings.language)}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t.saas.quotaLabel}</dt>
                <dd className="mt-1 font-mono text-lg font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {billingOverview?.activeAgentsCount ?? 0} / {billingOverview?.totalAllowedAgents ?? 0}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t.saas.expiryDate}</dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                  {sub.currentPeriodEnd ? formatLocaleDate(sub.currentPeriodEnd) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t.common.status}</dt>
                <dd
                  className={`mt-1 text-sm font-semibold ${
                    sub.status === 'active'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : sub.status === 'expired'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {statusLabel(sub.status)}
                </dd>
              </div>
            </dl>

            {plan && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  {isFr ? 'Fonctionnalités incluses dans votre formule :' : 'Included plan features:'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                  {(isFr ? plan.featuresFr : plan.featuresEn).map((f) => (
                    <div key={f} className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-500" aria-hidden="true" />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Usage & Credits Balance */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? 'Crédits d’usage & Consommation' : 'Usage Credits & Consumption'}
            </h2>
          </div>
          <div className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400 tabular-nums">
            {new Intl.NumberFormat(getBcp47Locale(settings.language)).format(creditsBalance)}{' '}
            {isFr ? 'crédits' : 'credits'}
          </div>
        </div>
        {usageRecords.length === 0 ? (
          <div className="p-5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {isFr
              ? 'Aucun mouvement de crédit enregistré. Vous pouvez commander un pack de crédits dans l’onglet Abonnements.'
              : 'No credit ledger movements yet. You can order credit packs from the Subscriptions tab.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs sm:text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1325] text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">{isFr ? 'Métrique' : 'Metric'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Crédits' : 'Credits'}</th>
                  <th className="px-4 py-2.5">{t.saas.amountFcfa}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Note' : 'Note'}</th>
                  <th className="px-4 py-2.5 text-end">{t.common.timestamp}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {usageRecords.map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{rec.metricType}</td>
                    <td className="px-4 py-2.5 font-mono font-semibold tabular-nums">
                      {rec.creditsDelta >= 0 ? `+${rec.creditsDelta}` : rec.creditsDelta}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">
                      <div>{formatPrice(rec.amountFcfa)}</div>
                      {activeCurrency !== 'XOF' && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatFcfa(rec.amountFcfa, settings.language)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{rec.note}</td>
                    <td className="px-4 py-2.5 text-end font-mono text-xs text-slate-500 dark:text-slate-400">
                      {formatLocaleDate(rec.createdAt, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payments History */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <CreditCard className="h-4 w-4 text-blue-500" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.saas.paymentsTitle} ({payments.length})
          </h2>
        </div>

        {payments.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">{t.common.noResults}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs sm:text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1325] text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">{t.saas.orderReference}</th>
                  <th className="px-4 py-3">{t.saas.planLabel}</th>
                  <th className="px-4 py-3">{isFr ? 'Moyen / Prestataire' : 'Method / Provider'}</th>
                  <th className="px-4 py-3">{t.saas.amountFcfa}</th>
                  <th className="px-4 py-3">{t.common.status}</th>
                  <th className="px-4 py-3">{t.common.timestamp}</th>
                  <th className="px-4 py-3 text-end">{t.common.action}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {payments.map((pay) => (
                  <tr key={pay.id}>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                      <div>{pay.orderReference}</div>
                      {pay.providerCaptureId && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          TXN: {pay.providerCaptureId}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {pay.planCode} · {pay.paymentKind}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatPaymentMethodLabel(pay.paymentMethod)}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {' '}
                        · {formatProviderLabel(pay.provider)}
                        {pay.provider === 'paypal'
                          ? pay.paymentEnvironment === 'live'
                            ? ' (Live)'
                            : ' (Sandbox)'
                          : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                      <div>
                        {pay.providerCurrency && typeof pay.providerAmount === 'number'
                          ? `${pay.providerAmount.toFixed(2)} ${pay.providerCurrency}`
                          : formatPrice(pay.amountFcfa)}
                      </div>
                      {(activeCurrency !== 'XOF' ||
                        (pay.providerCurrency && pay.providerCurrency !== 'XOF')) && (
                        <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          {formatFcfa(pay.amountFcfa, settings.language)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          pay.status === 'succeeded'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : pay.status === 'failed' || pay.status === 'expired'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {statusLabel(pay.status)}
                      </span>
                      {pay.failureReason && (
                        <div className="text-[11px] text-rose-500 max-w-[220px] truncate">
                          {pay.failureReason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatLocaleDate(pay.createdAt, true)}
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap space-x-2">
                      {pay.status === 'pending' &&
                        pay.checkoutUrl &&
                        isTrustedProviderCheckoutUrl(pay.checkoutUrl) && (
                          <a
                            href={pay.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-500"
                          >
                            <span>{t.saas.wavePayBtn}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      {pay.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busyPaymentId === pay.id}
                          onClick={() => {
                            void handleVerifyPayment(pay.id);
                          }}
                          className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {t.saas.waveVerifyBtn}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Invoices Table + Detail Box */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <FileText className="h-4 w-4 text-blue-500" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.saas.invoicesTitle} ({invoices.length})
          </h2>
        </div>

        {invoices.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">{t.common.noResults}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs sm:text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1325] text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">{t.saas.invoiceNumber}</th>
                  <th className="px-4 py-3">{t.saas.planLabel}</th>
                  <th className="px-4 py-3">{t.saas.amountFcfa}</th>
                  <th className="px-4 py-3">{t.common.status}</th>
                  <th className="px-4 py-3 text-end">{t.common.timestamp}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {invoices.map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => setSelectedInvoice(selectedInvoice?.id === inv.id ? null : inv)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {inv.planCode}
                      {inv.extraAgentsCount > 0 ? ` (+${inv.extraAgentsCount} agent)` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                      <div>{formatPrice(inv.totalFcfa)}</div>
                      {activeCurrency !== 'XOF' && (
                        <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          {formatFcfa(inv.totalFcfa, settings.language)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-semibold">
                      {statusLabel(inv.status)}
                    </td>
                    <td className="px-4 py-3 text-end font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatLocaleDate(inv.issuedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selectedInvoice && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-mono font-bold text-slate-900 dark:text-white">
                {selectedInvoice.invoiceNumber} · {statusLabel(selectedInvoice.status)}
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {t.agents.closePanel}
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {selectedInvoice.lineItems.map((line, idx) => {
                const rawLine = line as unknown as { label?: string; labelFr?: string; labelEn?: string };
                const lineLabel = isFr
                  ? rawLine.labelFr || rawLine.label || ''
                  : rawLine.labelEn || rawLine.label || '';
                return (
                <div key={`${lineLabel}-${idx}`} className="py-2 flex items-center justify-between gap-4">
                  <span>
                    {lineLabel} × {line.quantity}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-end">
                    {formatPrice(line.totalFcfa)}
                    {activeCurrency !== 'XOF' && (
                      <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        {formatFcfa(line.totalFcfa, settings.language)}
                      </span>
                    )}
                  </span>
                </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
