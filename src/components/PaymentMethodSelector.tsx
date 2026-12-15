import React from 'react';
import { CheckCircle2, Lock, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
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
      return 'Orange Money Sénégal';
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
    labelFr: 'Wave',
    labelEn: 'Wave',
    category: 'mobile_money',
    enabled: false,
    activeProvider: null,
    availableProviders: [],
    supportedProviders: ['wave'],
    requirementNoteFr:
      'Nécessite un compte marchand Wave Business Sénégal vérifié (WAVE_API_KEY + WAVE_WEBHOOK_SECRET).',
    requirementNoteEn:
      'Requires a verified Wave Business Senegal merchant account (WAVE_API_KEY + WAVE_WEBHOOK_SECRET).',
  },
  {
    method: 'orange_money',
    labelFr: 'Orange Money',
    labelEn: 'Orange Money',
    category: 'mobile_money',
    enabled: false,
    activeProvider: null,
    availableProviders: [],
    supportedProviders: ['orange_money'],
    requirementNoteFr:
      'Nécessite un contrat marchand Orange Money Sénégal et l’API Web Payment v1.',
    requirementNoteEn:
      'Requires an Orange Money Senegal merchant contract and Web Payment API v1 credentials.',
  },
  {
    method: 'paypal',
    labelFr: 'PayPal',
    labelEn: 'PayPal',
    category: 'online_wallet',
    enabled: false,
    activeProvider: null,
    availableProviders: [],
    supportedProviders: ['paypal'],
    requirementNoteFr:
      'Nécessite un compte PayPal Business éligible selon les règles régionales PayPal Sénégal.',
    requirementNoteEn:
      'Requires a PayPal Business account eligible under PayPal Senegal regional rules.',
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
  compact?: boolean;
}

export const PaymentMethodSelector: React.FC<PaymentMethodSelectorProps> = ({
  readiness,
  selectedMethod,
  onSelectMethod,
  compact = false,
}) => {
  const { settings } = useNexus();
  const isFr = settings.language === 'fr';
  const rawMethods = readiness?.methods?.length ? readiness.methods : FALLBACK_METHODS;
  const methods = rawMethods.filter((m) =>
    ['wave', 'orange_money', 'paypal'].includes(m.method)
  );
  const enabledCount = methods.filter((m) => m.enabled).length;

  return (
    <section
      aria-label={isFr ? 'Choix du moyen de paiement' : 'Payment Method Selection'}
      data-testid="payment-method-selector"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
            {isFr
              ? 'Moyen de paiement (Wave · Orange Money · PayPal)'
              : 'Payment Method (Wave · Orange Money · PayPal)'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Sélectionnez votre moyen de règlement officiel avant de valider votre abonnement ou agent supplémentaire.'
              : 'Select an official payment method before confirming your subscription or extra AI agent.'}
          </p>
        </div>

        <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300 self-start sm:self-auto">
          {enabledCount}/3 {isFr ? 'actifs' : 'enabled'}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label={isFr ? 'Moyens de paiement' : 'Payment methods'}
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
                  {isFr
                    ? `Disponible · ${formatProviderLabel(item.activeProvider)}`
                    : `Available · ${formatProviderLabel(item.activeProvider)}`}
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    {isFr ? 'Configuration requise' : 'Setup required'}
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

      <div className="flex items-start gap-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span>
          {isFr
            ? 'Versement direct sur le compte marchand : seuls Wave, Orange Money et PayPal sont proposés. Les paiements confirmés sont versés directement sur le compte marchand configuré auprès du prestataire officiel ; aucun portefeuille virtuel interne NEXUS n’est utilisé et aucun paiement n’est simulé.'
            : 'Direct merchant settlement: only Wave, Orange Money, and PayPal are supported. Confirmed payments settle directly to your configured merchant account at the official provider; no virtual NEXUS wallet is used and no payment is simulated.'}
        </span>
      </div>
    </section>
  );
};
