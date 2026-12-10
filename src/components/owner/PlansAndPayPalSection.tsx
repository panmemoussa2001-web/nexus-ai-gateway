import React, { useState } from 'react';
import { CheckCircle2, CreditCard, History, ShieldCheck } from 'lucide-react';
import { formatFcfa } from '../../../shared/billing';
import { apiRequest } from '../../lib/apiClient';
import type {
  BillingPlan,
  Language,
  OwnerPayPalStatus,
  PlanChangeLogRecord,
  PlanCode,
} from '../../types/nexus';

interface Props {
  lang: Language;
  plans: BillingPlan[];
  planHistory: PlanChangeLogRecord[];
  paypalStatus: OwnerPayPalStatus | null;
  onRefresh: () => Promise<void>;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

export const PlansAndPayPalSection: React.FC<Props> = ({
  lang,
  plans,
  planHistory,
  paypalStatus,
  onRefresh,
  onFeedback,
}) => {
  const isFr = lang === 'fr';
  const [planDrafts, setPlanDrafts] = useState<
    Record<string, { monthly: string; included: string; extra: string }>
  >({});
  const [verifyingPayPal, setVerifyingPayPal] = useState(false);

  React.useEffect(() => {
    const next: Record<string, { monthly: string; included: string; extra: string }> = {};
    for (const p of plans) {
      next[p.code] = {
        monthly: String(p.monthlyPriceFcfa),
        included: String(p.includedAgents),
        extra: String(p.extraAgentPriceFcfa),
      };
    }
    setPlanDrafts(next);
  }, [plans]);

  const handleSavePlan = async (planCode: PlanCode) => {
    const draft = planDrafts[planCode];
    if (!draft) return;
    onFeedback(null);
    const res = await apiRequest(`/api/owner/plans/${encodeURIComponent(planCode)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        monthlyPriceFcfa: Number(draft.monthly),
        includedAgents: Number(draft.included),
        extraAgentPriceFcfa: Number(draft.extra),
      }),
      lang,
    });
    if (!res.ok) {
      onFeedback({ type: 'err', text: res.error ?? 'Échec modification du plan.' });
      return;
    }
    onFeedback({
      type: 'ok',
      text: isFr
        ? `Plan ${planCode} mis à jour pour les futurs achats (abonnements en cours inchangés).`
        : `Plan ${planCode} updated non-retroactively.`,
    });
    await onRefresh();
  };

  const handleVerifyPayPal = async () => {
    setVerifyingPayPal(true);
    onFeedback(null);
    const res = await apiRequest<{ detail?: string }>('/api/owner/paypal/verify', {
      method: 'POST',
      lang,
    });
    setVerifyingPayPal(false);
    if (!res.ok) {
      onFeedback({ type: 'err', text: res.error ?? 'PayPal non configuré.' });
      return;
    }
    onFeedback({ type: 'ok', text: res.data?.detail ?? 'Connexion PayPal vérifiée.' });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Plans STARTER & PRO (Non-retroactive Editing + Audit History) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {isFr
              ? 'Gestion dynamique des Plans (non rétroactive)'
              : 'Dynamic Plan Configuration (Non-Retroactive)'}
          </h2>
          <span className="text-[11px] text-slate-500">
            {isFr
              ? 'Les abonnements actifs conservent leurs conditions contractuelles jusqu’au renouvellement.'
              : 'Existing active subscriptions retain contracted pricing until renewal.'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {plans.map((p) => {
            const d = planDrafts[p.code] ?? {
              monthly: String(p.monthlyPriceFcfa),
              included: String(p.includedAgents),
              extra: String(p.extraAgentPriceFcfa),
            };
            return (
              <div
                key={p.code}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {p.code}
                  </span>
                  <span className="font-mono text-blue-600 dark:text-blue-400">
                    {formatFcfa(p.monthlyPriceFcfa, lang)} / mois
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Mensuel (FCFA)</label>
                    <input
                      type="number"
                      min={0}
                      value={d.monthly}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [p.code]: { ...d, monthly: e.target.value },
                        }))
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Agents inclus</label>
                    <input
                      type="number"
                      min={0}
                      value={d.included}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [p.code]: { ...d, included: e.target.value },
                        }))
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Agent extra (FCFA)</label>
                    <input
                      type="number"
                      min={0}
                      value={d.extra}
                      onChange={(e) =>
                        setPlanDrafts((prev) => ({
                          ...prev,
                          [p.code]: { ...d, extra: e.target.value },
                        }))
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSavePlan(p.code)}
                  className="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
                >
                  {isFr ? `Mettre à jour ${p.code}` : `Update ${p.code}`}
                </button>
              </div>
            );
          })}
        </div>

        {planHistory.length > 0 && (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-1.5 text-xs">
            <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <History className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
              <span>{isFr ? 'Historique des modifications de plans' : 'Plan Modification History'}</span>
            </div>
            <div className="max-h-36 overflow-y-auto space-y-1">
              {planHistory.map((h) => (
                <div key={h.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="font-mono text-slate-500">{h.createdAt.slice(0, 16).replace('T', ' ')}</span> ·{' '}
                  {h.summary}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Paramètres -> Paiements -> PayPal (Owner Business REST API Setup) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="font-display text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
            <CreditCard className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <span>
              {isFr
                ? 'Paramètres → Paiements → PayPal Business'
                : 'Settings → Payments → PayPal Business'}
            </span>
          </h2>
          <button
            type="button"
            disabled={verifyingPayPal}
            onClick={() => void handleVerifyPayPal()}
            className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60 self-start sm:self-auto"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{verifyingPayPal ? '...' : isFr ? 'Vérifier OAuth PayPal' : 'Verify PayPal OAuth'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
          <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">{isFr ? 'Statut configuration' : 'Configuration Status'}</span>
              <span
                className={`font-mono font-semibold ${
                  paypalStatus?.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {paypalStatus?.configured
                  ? isFr ? 'Actif et vérifié' : 'Configured'
                  : isFr ? 'En attente de configuration externe' : 'Awaiting External Secrets'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{isFr ? 'Environnement / Devise :' : 'Environment / Currency:'}</span>{' '}
              <span className="font-mono font-semibold">
                {paypalStatus?.environment ?? 'sandbox'} · {paypalStatus?.currency ?? 'XOF'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{isFr ? 'Webhook officiel :' : 'Official Webhook URL:'}</span>{' '}
              <span className="font-mono break-all text-blue-600 dark:text-blue-400">
                {paypalStatus?.webhookUrl ?? '/api/payments/paypal/webhook'}
              </span>
            </div>
            {paypalStatus && paypalStatus.missingKeys.length > 0 && (
              <div className="text-amber-700 dark:text-amber-300">
                {isFr ? 'Secrets serveur requis manquants :' : 'Missing server secrets:'}{' '}
                <span className="font-mono font-semibold">{paypalStatus.missingKeys.join(', ')}</span>
              </div>
            )}
          </div>

          <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-2">
            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
              <span>
                {isFr
                  ? 'Éligibilité Sénégal & Sécurité PayPal (aucun mot de passe stocké)'
                  : 'Senegal Business Eligibility & Security'}
              </span>
            </div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>
                {isFr
                  ? 'Utilisez uniquement PayPal Developer (Client ID + Secret + Webhook ID) via secrets Cloudflare (`wrangler secret put`), jamais votre mot de passe PayPal.'
                  : 'Configure PayPal REST API secrets via `wrangler secret put`; never enter or store your PayPal password.'}
              </li>
              <li>
                {isFr
                  ? 'Vérifiez auprès de PayPal l’éligibilité de réception commerciale du compte PayPal Business au Sénégal / devise supportée (EUR/USD/XOF selon compte).'
                  : 'Confirm your PayPal Business merchant receiving eligibility for Senegal and configured currency.'}
              </li>
              <li>
                {isFr
                  ? 'Pour déconnecter : révoquez l’App REST dans PayPal Developer Dashboard et supprimez les variables PAYPAL_* côté Cloudflare.'
                  : 'To disconnect cleanly: revoke REST app in PayPal Developer Dashboard and remove PAYPAL_* secrets.'}
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
