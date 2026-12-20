import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bell, Check, HelpCircle, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { formatDateShort } from '../i18n';

export const NotificationsAndClaimsPage: React.FC<{
  mode: 'notifications' | 'claims' | 'help';
}> = ({ mode }) => {
  const { user, settings, showToast, refreshBadges, lang } = useMoneyFlow();
  const [notifs, setNotifs] = useState<
    Array<{ id: string; category: string; title: string; body: string; is_read: number; created_at: string }>
  >([]);
  const [claims, setClaims] = useState<
    Array<{ id: string; subject: string; description: string; status: string; resolution_note: string; created_at: string }>
  >([]);
  const [claimForm, setClaimForm] = useState({ subject: '', category: 'order', description: '' });

  const loadData = async () => {
    if (!user) return;
    if (mode === 'notifications') {
      const res = await apiRequest<{ notifications: typeof notifs }>('/api/mf/notifications');
      if (res.ok && res.data?.notifications) setNotifs(res.data.notifications);
      refreshBadges();
    } else if (mode === 'claims') {
      const res = await apiRequest<{ claims: typeof claims }>('/api/mf/claims');
      if (res.ok && res.data?.claims) setClaims(res.data.claims);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, user?.id]);

  if (mode === 'help') {
    return (
      <div className="max-w-3xl space-y-6">
        <div className="flex items-center gap-3">
          <HelpCircle className="h-6 w-6 text-[#16C7B2]" />
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            Centre d’aide
          </h1>
        </div>
        <div className="space-y-4">
          {[
            {
              q: 'Comment fonctionnent les commandes et le portefeuille ?',
              a: 'Lorsque vous commandez un service, les fonds financés sont tracés dans le registre comptable. Le vendeur reçoit son montant net après validation de la livraison.',
            },
            {
              q: 'Moyens de paiement officiels',
              a: 'MONEYFLOW GLOBAL supporte exclusivement PayPal (international), Wave (FCFA) et Orange Money (FCFA). Aucun paiement fictif n’est simulé.',
            },
            {
              q: 'Demandes de retrait vendeur',
              a: 'Les demandes sont vérifiées manuellement par l’administration afin de garantir la sécurité financière.',
            },
            {
              q: 'Support officiel',
              a: `Contactez le support : ${settings.supportEmail} — Plateforme créée par ${settings.creatorName}.`,
            },
          ].map((item) => (
            <div
              key={item.q}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
            >
              <h3 className="font-display text-base font-bold">{item.q}</h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">{item.a}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'claims') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
          Mes réclamations & litiges
        </h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await apiRequest('/api/mf/claims', {
              method: 'POST',
              body: JSON.stringify(claimForm),
            });
            if (!res.ok) {
              showToast(res.error || 'Impossible de soumettre la réclamation.', 'error');
              return;
            }
            showToast('Réclamation enregistrée et transmise à l’équipe.', 'success');
            setClaimForm({ subject: '', category: 'order', description: '' });
            loadData();
          }}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-extrabold flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-[#D9AD57]" />
            Ouvrir une réclamation
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              placeholder="Objet de la réclamation"
              value={claimForm.subject}
              onChange={(e) => setClaimForm((f) => ({ ...f, subject: e.target.value }))}
              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
            <select
              value={claimForm.category}
              onChange={(e) => setClaimForm((f) => ({ ...f, category: e.target.value }))}
              className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            >
              <option value="order">Commande</option>
              <option value="payment">Paiement</option>
              <option value="withdrawal">Retrait</option>
              <option value="account">Compte</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            placeholder="Décrivez précisément le problème rencontré..."
            value={claimForm.description}
            onChange={(e) => setClaimForm((f) => ({ ...f, description: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
          >
            Soumettre la réclamation
          </button>
        </form>

        <div className="space-y-3">
          {claims.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune réclamation ouverte.</p>
          ) : (
            claims.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-sm">{c.subject}</h3>
                  <span className="text-xs font-bold uppercase text-[#D9AD57]">{c.status}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{c.description}</p>
                {c.resolution_note && (
                  <p className="mt-2 text-xs font-semibold text-[#16C7B2]">
                    Réponse admin : {c.resolution_note}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
          Centre de notifications
        </h1>
        <button
          type="button"
          onClick={async () => {
            await apiRequest('/api/mf/notifications/read-all', { method: 'POST' });
            loadData();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-bold cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          Tout marquer lu
        </button>
      </div>

      {notifs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center text-sm text-slate-500">
          <Bell className="mx-auto h-10 w-10 text-slate-400 mb-3" />
          Aucune notification pour le moment.
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifs.map((n) => (
            <div
              key={n.id}
              className={`rounded-xl border p-4 flex items-start justify-between gap-4 ${
                n.is_read
                  ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]'
                  : 'border-[#16C7B2]/50 bg-[#16C7B2]/8 dark:bg-[#162344]'
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase text-[#16C7B2]">
                  {n.category} · {formatDateShort(n.created_at, lang)}
                </p>
                <p className="font-bold text-sm mt-0.5">{n.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/mf/notifications/${n.id}/read`, { method: 'POST' });
                      loadData();
                    }}
                    className="text-xs font-bold text-[#16C7B2] cursor-pointer"
                  >
                    Lu
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/mf/notifications/${n.id}`, { method: 'DELETE' });
                    loadData();
                  }}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
