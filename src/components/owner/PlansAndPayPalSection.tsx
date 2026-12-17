import React, { useState } from 'react';
import { CheckCircle2, CreditCard, ExternalLink, History, Link2, ShieldAlert, ShieldCheck, Unlink } from 'lucide-react';
import { formatFcfa, formatMoney } from '../../../shared/billing';
import { formatDateWithLocale, type CurrencyCode } from '../../../shared/i18n';
import { apiRequest } from '../../lib/apiClient';
import type {
  BillingPlan,
  Language,
  OwnerPayPalStatus,
  PaymentRecord,
  PlanChangeLogRecord,
  PlanCode,
} from '../../types/nexus';

interface Props {
  lang: Language;
  currency?: CurrencyCode;
  plans: BillingPlan[];
  planHistory: PlanChangeLogRecord[];
  paypalStatus: OwnerPayPalStatus | null;
  paypalPayments?: PaymentRecord[];
  onRefresh: () => Promise<void>;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

export const PlansAndPayPalSection: React.FC<Props> = ({
  lang,
  currency = 'XOF',
  plans,
  planHistory,
  paypalStatus,
  paypalPayments = [],
  onRefresh,
  onFeedback,
}) => {
  const isFr = lang === 'fr';
  const [planDrafts, setPlanDrafts] = useState<
    Record<string, { monthly: string; included: string; extra: string }>
  >({});
  const [verifyingPayPal, setVerifyingPayPal] = useState(false);
  const [payPalDrawer, setPayPalDrawer] = useState<'none' | 'connect' | 'revoke'>('none');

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
                    {formatMoney(p.monthlyPriceFcfa, currency, lang)} / {isFr ? 'mois' : 'mo'}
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
                  <span className="font-mono text-slate-500">
                    {formatDateWithLocale(h.createdAt, { language: lang, includeTime: true })}
                  </span> ·{' '}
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
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPayPalDrawer((d) => (d === 'connect' ? 'none' : 'connect'))}
              className="inline-flex items-center gap-1.5 rounded border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isFr ? 'Connecter mon compte PayPal' : 'Connect PayPal Account'}</span>
            </button>
            <button
              type="button"
              disabled={verifyingPayPal}
              onClick={() => void handleVerifyPayPal()}
              className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{verifyingPayPal ? '...' : isFr ? 'Vérifier OAuth PayPal' : 'Verify PayPal OAuth'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPayPalDrawer((d) => (d === 'revoke' ? 'none' : 'revoke'))}
              className="inline-flex items-center gap-1.5 rounded border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
            >
              <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isFr ? 'Déconnecter / Révoquer' : 'Disconnect / Revoke'}</span>
            </button>
          </div>
        </div>

        {payPalDrawer === 'connect' && (
          <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-4 text-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                <span>
                  {isFr
                    ? 'Procédure officielle de connexion PayPal Business REST API'
                    : 'Official PayPal Business REST API Onboarding'}
                </span>
              </div>
              <a
                href="https://developer.paypal.com/dashboard/applications"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>PayPal Developer</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <ol className="list-decimal ps-5 space-y-1 text-slate-600 dark:text-slate-300">
              <li>
                {isFr
                  ? 'Créez une application REST Live ou Sandbox sur developer.paypal.com avec votre compte PayPal Business vérifié.'
                  : 'Create a REST Live/Sandbox app on developer.paypal.com using your verified PayPal Business account.'}
              </li>
              <li>
                {isFr
                  ? 'Déclarez les secrets côté serveur Cloudflare Workers via wrangler secret put : PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_WEBHOOK_ID, PAYPAL_ENV et PAYPAL_CURRENCY (ex. EUR ou USD).'
                  : 'Set Cloudflare Worker secrets: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_WEBHOOK_ID, PAYPAL_ENV, PAYPAL_CURRENCY.'}
              </li>
              <li>
                {isFr
                  ? `Configurez le Webhook officiel dans PayPal Developer vers ${paypalStatus?.webhookUrl ?? '/api/payments/paypal/webhook'} (événements CHECKOUT.ORDER.APPROVED et PAYMENT.CAPTURE.COMPLETED).`
                  : `Point PayPal Webhook to ${paypalStatus?.webhookUrl ?? '/api/payments/paypal/webhook'}.`}
              </li>
              <li>
                {isFr
                  ? 'Cliquez ensuite sur « Vérifier OAuth PayPal » pour valider l’échange réel de jeton OAuth2 avec les serveurs PayPal.'
                  : 'Click "Verify PayPal OAuth" to validate live token exchange with PayPal.'}
              </li>
            </ol>
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              {isFr
                ? 'Sécurité stricte : ne saisissez jamais votre mot de passe PayPal dans NEXUS ni dans aucun fichier source.'
                : 'Strict security: never enter or store your PayPal login password anywhere in NEXUS.'}
            </p>
          </div>
        )}

        {payPalDrawer === 'revoke' && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-4 text-xs space-y-2">
            <div className="font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isFr
                  ? 'Révocation sécurisée de la connexion PayPal Business'
                  : 'Secure PayPal Business Disconnection Checklist'}
              </span>
            </div>
            <ol className="list-decimal ps-5 space-y-1 text-slate-600 dark:text-slate-300">
              <li>
                {isFr
                  ? 'Supprimez ou révoquez le Client Secret dans PayPal Developer → Apps & Credentials.'
                  : 'Revoke or delete the REST app secret in PayPal Developer → Apps & Credentials.'}
              </li>
              <li>
                {isFr
                  ? 'Supprimez les secrets PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET et PAYPAL_WEBHOOK_ID sur Cloudflare (`npx wrangler secret delete ...`).'
                  : 'Delete PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, and PAYPAL_WEBHOOK_ID from Cloudflare.'}
              </li>
              <li>
                {isFr
                  ? 'Cliquez sur « Vérifier OAuth PayPal » pour confirmer que le canal PayPal est désactivé sans perdre l’historique de facturation existant.'
                  : 'Click "Verify PayPal OAuth" to confirm PayPal checkout is cleanly disabled without affecting existing billing history.'}
              </li>
            </ol>
          </div>
        )}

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
                {paypalStatus?.environment ?? 'sandbox'} (Sandbox uniquement) · {paypalStatus?.currency ?? 'EUR'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{isFr ? 'Webhook PayPal :' : 'PayPal Webhook:'}</span>{' '}
              <span className="font-mono font-semibold">
                {paypalStatus?.webhookIdConfigured
                  ? isFr ? 'PAYPAL_WEBHOOK_ID configuré' : 'PAYPAL_WEBHOOK_ID configured'
                  : isFr ? 'Optionnel (PAYPAL_WEBHOOK_ID non requis pour capture retour)' : 'Optional (not required for return capture)'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">{isFr ? 'URL Webhook :' : 'Official Webhook URL:'}</span>{' '}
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
                  ? 'Éligibilité internationale & Sécurité PayPal (aucun mot de passe stocké)'
                  : 'International Business Eligibility & Security'}
              </span>
            </div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc ps-4">
              <li>
                {isFr
                  ? 'API PayPal REST Sandbox activée exclusivement (api-m.sandbox.paypal.com) tant que les tests sont en cours.'
                  : 'PayPal REST Sandbox API enabled exclusively (api-m.sandbox.paypal.com) for testing.'}
              </li>
              <li>
                {isFr
                  ? 'Utilisez uniquement PAYPAL_CLIENT_ID et PAYPAL_CLIENT_SECRET via secrets Cloudflare (`wrangler secret put`), jamais côté client.'
                  : 'Configure PayPal REST API secrets via `wrangler secret put`; never expose secrets to client code.'}
              </li>
              <li>
                {isFr
                  ? 'Chaque paiement PayPal n’active les abonnements qu’après capture et vérification réelle côté serveur auprès de PayPal.'
                  : 'PayPal subscriptions activate only after verified server capture with PayPal.'}
              </li>
            </ul>
          </div>
        </div>

        {/* PayPal Transactions Audit / Empty State */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2 text-xs">
          <div className="font-semibold text-slate-900 dark:text-white">
            {isFr ? `Transactions PayPal (${paypalPayments.length})` : `PayPal Transactions (${paypalPayments.length})`}
          </div>
          {paypalPayments.length === 0 ? (
            <div className="rounded border border-dashed border-slate-300 dark:border-slate-700 p-4 text-slate-500">
              {isFr ? 'Aucun paiement PayPal enregistré' : 'No PayPal payments recorded yet'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pe-3">{isFr ? 'Référence' : 'Reference'}</th>
                    <th className="py-2 pe-3">{isFr ? 'ID Capture PayPal' : 'PayPal Capture ID'}</th>
                    <th className="py-2 pe-3">{isFr ? 'Client' : 'Customer'}</th>
                    <th className="py-2 pe-3">{isFr ? 'Montant' : 'Amount'}</th>
                    <th className="py-2">{isFr ? 'Statut' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paypalPayments.slice(0, 10).map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pe-3 font-mono">{p.orderReference}</td>
                      <td className="py-2 pe-3 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                        {p.providerCaptureId || '—'}
                      </td>
                      <td className="py-2 pe-3">{p.userEmail ?? p.userId}</td>
                      <td className="py-2 pe-3 font-mono">
                        {p.providerCurrency && typeof p.providerAmount === 'number'
                          ? `${p.providerAmount.toFixed(2)} ${p.providerCurrency} (`
                          : ''}
                        {formatMoney(p.amountFcfa, currency, lang)}
                        {p.providerCurrency && typeof p.providerAmount === 'number' ? ')' : ''}
                      </td>
                      <td className="py-2 font-mono">{p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

