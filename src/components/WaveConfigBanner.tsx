import React from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Webhook } from 'lucide-react';
import { getUiCopy } from '../i18n/uiCopy';
import { useNexus } from '../state/NexusContext';
import type { MultiProviderReadiness, PaymentProviderCode, WaveReadiness } from '../types/nexus';

interface WaveConfigBannerProps {
  readiness?: WaveReadiness | null | undefined;
  multiReadiness?: MultiProviderReadiness | null | undefined;
  compact?: boolean;
}

const PROVIDER_ORDER: PaymentProviderCode[] = ['wave', 'orange_money', 'paypal'];

export const WaveConfigBanner: React.FC<WaveConfigBannerProps> = ({
  readiness,
  multiReadiness,
  compact = false,
}) => {
  const { settings, t } = useNexus();
  const isFr = settings.language === 'fr';
  const copy = getUiCopy(settings.language);

  if (multiReadiness) {
    if (multiReadiness.anyConfigured && compact) {
      return null;
    }
    if (multiReadiness.anyConfigured && !compact) {
      return null;
    }

    return (
      <div
        role="status"
        data-testid="payment-providers-config-banner"
        className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 sm:p-5 space-y-3 text-amber-900 dark:text-amber-200"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <div className="space-y-1 min-w-0">
            <div className="text-xs sm:text-sm font-semibold">
              {t.saas.waveConfigNeededTitle}
            </div>
            <p className="text-xs leading-relaxed opacity-90">
              {t.saas.waveConfigNeededBody}
            </p>
          </div>
        </div>

        {!compact && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 text-xs">
            {PROVIDER_ORDER.map((code) => {
              const p = multiReadiness.providers[code];
              if (!p) return null;
              return (
                <div
                  key={code}
                  className="rounded border border-amber-500/30 bg-white/75 dark:bg-[#070D1A]/75 px-3 py-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>
                    {p.configured ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>OK</span>
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                        {copy.setupRequiredBadge}
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] opacity-85">
                    {isFr ? p.contractNoteFr : p.contractNoteEn}
                  </p>

                  {p.missingKeys.length > 0 && (
                    <div className="flex items-start gap-1.5 font-mono text-[11px] min-w-0">
                      <KeyRound className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="break-words min-w-0">{p.missingKeys.join(', ')}</span>
                    </div>
                  )}

                  <div className="flex items-start gap-1.5 font-mono text-[11px] opacity-85">
                    <Webhook className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="break-all">{p.webhookUrl}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (!readiness || readiness.configured) {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="wave-config-needed-banner"
      className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 sm:p-5 space-y-2.5 text-amber-900 dark:text-amber-200"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div className="space-y-1 min-w-0">
          <div className="text-xs sm:text-sm font-semibold">
            {t.saas.waveConfigNeededTitle}
          </div>
          <p className="text-xs leading-relaxed opacity-90">
            {t.saas.waveConfigNeededBody}
          </p>
        </div>
      </div>

      {!compact && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
          <div className="rounded border border-amber-500/30 bg-white/60 dark:bg-[#070D1A]/60 px-3 py-2 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{isFr ? 'Clés serveur requises' : 'Required Server Secrets'}</span>
            </div>
            <div className="font-mono text-[11px]">
              WAVE_API_KEY : {readiness.apiKeyPresent ? 'OK' : isFr ? 'Manquante' : 'Missing'}
              <br />
              WAVE_WEBHOOK_SECRET : {readiness.webhookSecretPresent ? 'OK' : isFr ? 'Manquant' : 'Missing'}
            </div>
          </div>

          <div className="rounded border border-amber-500/30 bg-white/60 dark:bg-[#070D1A]/60 px-3 py-2 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Webhook className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{isFr ? 'Endpoint Webhook Wave' : 'Wave Webhook Endpoint'}</span>
            </div>
            <div className="font-mono text-[11px] break-all">
              {readiness.webhookUrl}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
