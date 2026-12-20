import React from 'react';
import { CheckCircle2, Globe, Lock, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { PAYPAL_PRIMARY_CURRENCIES } from '../../shared/paymentProviders';
import { getUiCopy } from '../i18n/uiCopy';
import { useNexus } from '../state/NexusContext';
import type {
  MultiProviderReadiness,
  PaymentMethodAvailability,
  PaymentMethodCode,
  PaymentProviderCode,
} from '../types/nexus';

export function formatPaymentMethodLabel(method: PaymentMethodCode | string | undefined): string {
  switch (method) {
    case 'wave':
      return 'Wave';
    case 'orange_money':
      return 'Orange Money';
    case 'paypal':
      return 'PayPal';
    default:
      return method || '—';
  }
}

export function formatProviderLabel(provider: PaymentProviderCode | string | undefined): string {
  switch (provider) {
    case 'wave':
      return 'Wave Business';
    case 'orange_money':
      return 'Orange Money';
    case 'paypal':
      return 'PayPal Business';
    default:
      return provider || '—';
  }
}

export function getDefaultSelectedMethod(
  readiness: MultiProviderReadiness | null | undefined
): PaymentMethodCode {
  const firstEnabled = readiness?.methods.find((m) => m.enabled);
  return firstEnabled?.method ?? 'wave';
}

const FALLBACK_METHODS: PaymentMethodAvailability[] = [
  {
    method: 'wave',
    labelFr: 'Wave (FCFA)',
    labelEn: 'Wave (FCFA)',
    category: 'mobile_money',
    enabled: false,
    activeProvider: null,
    availableProviders: [],
    supportedProviders: ['wave'],
    requirementNoteFr:
      'Paiement en FCFA (XOF). Nécessite WAVE_API_KEY + WAVE_WEBHOOK_SECRET côté serveur.',
    requirementNoteEn:
      'Settled in FCFA (XOF). Requires WAVE_API_KEY + WAVE_WEBHOOK_SECRET on server.',
  },
  {
    method: 'orange_money',
    labelFr: 'Orange Money (FCFA)',
    labelEn: 'Orange Money (FCFA)',
    category: 'mobile_money',
    enabled: false,
    activeProvider: null,
    availableProviders: [],
    supportedProviders: ['orange_money'],
    requirementNoteFr:
      'Paiement en FCFA (XOF). Nécessite un compte marchand Orange Money API Web Payment v1.',
    requirementNoteEn:
      'Settled in FCFA (XOF). Requires Orange Money Web Payment API v1 credentials.',
  },
  {
    method: 'paypal',
    labelFr: 'PayPal (EUR / USD)',
    labelEn: 'PayPal (EUR / USD)',
    category: 'online_wallet',
    enabled: false,
    activeProvider: null,
    availableProviders: [],
    supportedProviders: ['paypal'],
    requirementNoteFr:
      'Paiement international en EUR, USD ou devises acceptées (conversion EUR si disponible sur le compte marchand).',
    requirementNoteEn:
      'International checkout in EUR, USD, or supported PayPal currencies (EUR conversion when enabled on merchant account).',
  },
];

const METHOD_BADGE: Record<PaymentMethodCode, { code: string; accentClass: string }> = {
  wave: {
    code: 'WV',
    accentClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
  orange_money: {
    code: 'OM',
    accentClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
  },
  paypal: {
    code: 'PP',
    accentClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  },
};

interface PaymentMethodSelectorProps {
  readiness: MultiProviderReadiness | null | undefined;
  selectedMethod: PaymentMethodCode;
  onSelectMethod: (method: PaymentMethodCode) => void;
  paypalCurrency?: 'EUR' | 'USD';
  onPaypalCurrencyChange?: (curr: 'EUR' | 'USD') => void;
  compact?: boolean;
}

export const PaymentMethodSelector: React.FC<PaymentMethodSelectorProps> = ({
  readiness,
  selectedMethod,
  onSelectMethod,
  paypalCurrency = 'EUR',
  onPaypalCurrencyChange,
  compact = false,
}) => {
  const { settings } = useNexus();
  const isFr = settings.language === 'fr';
  const copy = getUiCopy(settings.language);
  const rawMethods = readiness?.methods?.length ? readiness.methods : FALLBACK_METHODS;
  const methods = rawMethods.filter((m) =>
    ['wave', 'orange_money', 'paypal'].includes(m.method)
  );
  const enabledCount = methods.filter((m) => m.enabled).length;

  return (
    <section
      aria-label={copy.payMethodTitle}
      data-testid="payment-method-selector"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
            {copy.payMethodTitle} (Wave · Orange Money · PayPal)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            {copy.payMethodSubtitle}
          </p>
        </div>

        <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 self-start sm:self-auto tabular-nums">
          {enabledCount}/3 {copy.configuredBadge}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label={copy.payMethodTitle}
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
      >
        {methods.map((item) => {
          const isSelected = selectedMethod === item.method;
          const badge = METHOD_BADGE[item.method];
          const label = isFr ? item.labelFr : item.labelEn;
          const note = isFr ? item.requirementNoteFr : item.requirementNoteEn;

          return (
            <button
              key={item.method}
              type="button"
              role="radio"
              aria-checked={item.enabled && isSelected}
              aria-disabled={!item.enabled}
              disabled={!item.enabled}
              data-testid={`payment-method-${item.method}`}
              onClick={() => {
                if (item.enabled) onSelectMethod(item.method);
              }}
              className={`text-start rounded-md border p-3.5 transition-colors flex flex-col justify-between gap-2.5 ${
                item.enabled
                  ? isSelected
                    ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 ring-1 ring-blue-600'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070D1A] hover:border-blue-500/70'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#070D1A]/50 opacity-80 cursor-not-allowed'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold shrink-0 ${badge.accentClass}`}
                  >
                    {badge.code}
                  </span>
                  <span className="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                    {label}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.category === 'mobile_money' ? (
                    <Smartphone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  ) : (
                    <Wallet className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  )}
                  {item.enabled ? (
                    <CheckCircle2
                      className={`h-4 w-4 ${
                        isSelected
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                      aria-hidden="true"
                    />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  )}
                </div>
              </div>

              {item.enabled && item.activeProvider ? (
                <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  {copy.configuredBadge} · {formatProviderLabel(item.activeProvider)}{' '}
                  {item.method === 'paypal'
                    ? `(${readiness?.providers?.paypal?.environment === 'live' ? 'Live' : 'Sandbox'} · EUR / USD)`
                    : '(FCFA)'}
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    {copy.setupRequiredBadge}
                  </div>
                  {!compact && (
                    <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                      {note}
                    </p>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {onPaypalCurrencyChange && (
        <div
          data-testid="paypal-currency-box"
          className="rounded-md border border-indigo-500/30 bg-indigo-500/5 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2 min-w-0">
            <Globe className="h-4 w-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900 dark:text-white">
                {copy.paypalCurrencyLabel} ({paypalCurrency})
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {copy.paypalSettlementNote}
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label={copy.paypalCurrencyLabel}
            className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#070D1A] p-1 shrink-0 self-start sm:self-center"
          >
            {PAYPAL_PRIMARY_CURRENCIES.map((curr) => (
              <button
                key={curr}
                type="button"
                data-testid={`paypal-currency-${curr}`}
                aria-pressed={paypalCurrency === curr}
                onClick={() => onPaypalCurrencyChange(curr)}
                className={`rounded px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                  paypalCurrency === curr
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {curr}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span>
          {selectedMethod === 'paypal'
            ? copy.paypalSettlementNote
            : selectedMethod === 'orange_money'
              ? copy.orangeFcfaNote
              : copy.waveFcfaNote}
        </span>
      </div>
    </section>
  );
};
