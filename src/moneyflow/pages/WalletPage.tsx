import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Info, Wallet } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { formatDateShort } from '../i18n';

interface WalletData {
  wallet: {
    availableFcfa: number;
    pendingFcfa: number;
    totalEarnedFcfa: number;
    totalSpentFcfa: number;
    totalCommissionFcfa: number;
    totalRefundedFcfa: number;
    totalWithdrawnFcfa: number;
  };
  ledger: Array<{
    id: string;
    entryType: string;
    amountFcfa: number;
    balanceAfterFcfa: number;
    reference: string;
    description: string;
    createdAt: string;
  }>;
  withdrawals: Array<{
    id: string;
    method: string;
    amountFcfa: number;
    destinationMasked: string;
    status: string;
    adminNote: string;
    createdAt: string;
  }>;
}

export const WalletPage: React.FC<{ defaultTab?: 'wallet' | 'withdrawals' }> = ({
  defaultTab = 'wallet',
}) => {
  const { settings, showToast, fmt, lang } = useMoneyFlow();
  const [data, setData] = useState<WalletData | null>(null);
  const [tab, setTab] = useState<'wallet' | 'withdrawals'>(defaultTab);
  const [method, setMethod] = useState<'wave' | 'orange_money' | 'paypal'>('wave');
  const [amountFcfa, setAmountFcfa] = useState<number>(settings.minWithdrawalFcfa || 5000);
  const [destination, setDestination] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadWallet = async () => {
    const res = await apiRequest<WalletData>('/api/mf/wallet');
    if (res.ok && res.data) setData(res.data);
  };

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  useEffect(() => {
    loadWallet();
  }, []);

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await apiRequest('/api/mf/withdrawals', {
      method: 'POST',
      body: JSON.stringify({ method, amountFcfa, destination }),
    });
    setSubmitting(false);
    if (!res.ok) {
      showToast(res.error || 'Demande de retrait refusée.', 'error');
      return;
    }
    showToast('Demande de retrait enregistrée. En attente de vérification admin.', 'success');
    setDestination('');
    loadWallet();
  };

  const w = data?.wallet;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            {tab === 'withdrawals' ? 'Retraits' : 'Portefeuille & registre comptable'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            Historique intégral et traçable de chaque mouvement financier réel.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('wallet')}
            className={`rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
              tab === 'wallet'
                ? 'bg-[#16C7B2] text-[#101B35]'
                : 'border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344]'
            }`}
          >
            Portefeuille
          </button>
          <button
            type="button"
            onClick={() => setTab('withdrawals')}
            className={`rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
              tab === 'withdrawals'
                ? 'bg-[#16C7B2] text-[#101B35]'
                : 'border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344]'
            }`}
          >
            Retraits
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Solde disponible', value: fmt(w?.availableFcfa ?? 0), accent: true },
          { label: 'Solde en attente', value: fmt(w?.pendingFcfa ?? 0) },
          { label: 'Revenus cumulés', value: fmt(w?.totalEarnedFcfa ?? 0) },
          { label: 'Commissions plateforme', value: fmt(w?.totalCommissionFcfa ?? 0) },
          { label: 'Dépenses totales', value: fmt(w?.totalSpentFcfa ?? 0) },
          { label: 'Remboursements', value: fmt(w?.totalRefundedFcfa ?? 0) },
          { label: 'Retraits effectués', value: fmt(w?.totalWithdrawnFcfa ?? 0) },
        ].map((c) => (
          <div
            key={c.label}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
          >
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{c.label}</p>
            <p
              className={`mt-2 font-display text-xl font-extrabold tabular-nums ${
                c.accent ? 'text-[#16C7B2]' : 'text-[#101B35] dark:text-white'
              }`}
            >
              {c.value}
            </p>
          </div>
        ))}
      </div>

      {tab === 'withdrawals' ? (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <form
            onSubmit={handleWithdraw}
            className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-extrabold">Demander un retrait</h2>
            <div className="flex items-start gap-2 rounded-xl border border-[#D9AD57]/40 bg-[#D9AD57]/10 p-3 text-xs text-[#101B35] dark:text-[#D9AD57]">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Les retraits PayPal, Wave et Orange Money sont vérifiés par l’administration. Le versement automatique nécessite l’intégration officielle des API payout de chaque fournisseur.
              </span>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Méthode de retrait</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              >
                <option value="wave">Wave (FCFA)</option>
                <option value="orange_money">Orange Money (FCFA)</option>
                <option value="paypal">PayPal (International)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">
                Montant (FCFA, min {settings.minWithdrawalFcfa.toLocaleString('fr-FR')})
              </label>
              <input
                required
                type="number"
                min={settings.minWithdrawalFcfa}
                value={amountFcfa}
                onChange={(e) => setAmountFcfa(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">
                {method === 'paypal' ? 'Adresse e-mail PayPal' : 'Numéro de téléphone bénéficiaire'}
              </label>
              <input
                required
                type={method === 'paypal' ? 'email' : 'tel'}
                placeholder={method === 'paypal' ? 'vous@domaine.com' : '+221 77 ...'}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#16C7B2] py-2.5 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] cursor-pointer"
            >
              {submitting ? 'Envoi...' : 'Soumettre la demande'}
            </button>
          </form>

          <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
            <h2 className="font-display text-lg font-extrabold mb-4">Historique des retraits</h2>
            {!data?.withdrawals?.length ? (
              <p className="text-sm text-slate-500 text-center py-8">
                Aucune demande de retrait enregistrée.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/5">
                {data.withdrawals.map((wd) => (
                  <div key={wd.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm uppercase">{wd.method} · {wd.destinationMasked}</p>
                      <p className="text-xs text-slate-400">
                        {formatDateShort(wd.createdAt, lang)} {wd.adminNote ? `· ${wd.adminNote}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-extrabold tabular-nums">{fmt(wd.amountFcfa)}</p>
                      <p className="text-xs font-bold uppercase text-[#16C7B2]">{wd.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
          <h2 className="font-display text-lg font-extrabold mb-4 flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[#16C7B2]" />
            Journal comptable
          </h2>
          {!data?.ledger?.length ? (
            <p className="text-sm text-slate-500 text-center py-8">
              Aucun mouvement financier enregistré dans votre registre pour le moment.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-white/10 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Référence</th>
                    <th className="px-3 py-2.5">Description</th>
                    <th className="px-3 py-2.5 text-right">Montant</th>
                    <th className="px-3 py-2.5 text-right">Solde après</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {data.ledger.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                        {formatDateShort(l.createdAt, lang)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs">{l.reference}</td>
                      <td className="px-3 py-2.5 text-xs">{l.description}</td>
                      <td
                        className={`px-3 py-2.5 text-right font-bold tabular-nums whitespace-nowrap ${
                          l.amountFcfa >= 0 ? 'text-[#16C7B2]' : 'text-rose-500'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {l.amountFcfa >= 0 ? (
                            <ArrowDownLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          )}
                          {fmt(l.amountFcfa)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
                        {fmt(l.balanceAfterFcfa)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
