import React, { useEffect, useState } from 'react';
import { Bell, Download, Lock, Save, Shield } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';

const ADMIN_ENTITY_MAP: Record<string, { entity: string; title: string }> = {
  'admin-users': { entity: 'users', title: 'Tous les utilisateurs' },
  'admin-clients': { entity: 'clients', title: 'Clients' },
  'admin-sellers': { entity: 'sellers', title: 'Vendeurs' },
  'admin-companies': { entity: 'companies', title: 'Entreprises' },
  'admin-services': { entity: 'services', title: 'Services publiés' },
  'admin-missions': { entity: 'missions', title: 'Missions' },
  'admin-orders': { entity: 'orders', title: 'Commandes' },
  'admin-products': { entity: 'products', title: 'Produits numériques' },
  'admin-payments': { entity: 'payments', title: 'Paiements' },
  'admin-withdrawals': { entity: 'withdrawals', title: 'Demandes de retrait' },
  'admin-commissions': { entity: 'commissions', title: 'Commissions plateforme' },
  'admin-subscriptions': { entity: 'subscriptions', title: 'Abonnements' },
  'admin-claims': { entity: 'claims', title: 'Réclamations' },
  'admin-reports': { entity: 'reports', title: 'Signalements' },
  'admin-audit': { entity: 'audit', title: 'Journaux d’activité' },
};

export const AdminDashboardPage: React.FC<{ section: string }> = ({ section }) => {
  const { user, refreshPublicConfig, showToast, fmt } = useMoneyFlow();
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [globalSettings, setGlobalSettings] = useState<Record<string, unknown> | null>(null);
  const [broadcastForm, setBroadcastForm] = useState({ title: '', body: '', category: 'account' });

  const loadData = async () => {
    if (user?.role !== 'admin') return;
    if (section === 'admin-overview' || section === 'admin-stats') {
      const res = await apiRequest<{ stats: Record<string, number>; aiConfigured: boolean }>(
        '/api/mf/admin/overview'
      );
      if (res.ok && res.data) {
        setStats(res.data.stats);
        setAiConfigured(Boolean(res.data.aiConfigured));
      }
      return;
    }
    if (section === 'admin-settings') {
      const res = await apiRequest<{ settings: Record<string, unknown> }>('/api/mf/admin/settings');
      if (res.ok && res.data?.settings) setGlobalSettings(res.data.settings);
      return;
    }
    const meta = ADMIN_ENTITY_MAP[section];
    if (meta) {
      const res = await apiRequest<{ rows: Array<Record<string, unknown>> }>(
        `/api/mf/admin/entities/${meta.entity}`
      );
      if (res.ok && res.data?.rows) setRows(res.data.rows);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, user?.id]);

  if (user?.role !== 'admin') {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-8 text-center">
        <Shield className="mx-auto h-10 w-10 text-rose-500 mb-3" />
        <p className="font-display text-lg font-bold">Accès réservé aux administrateurs</p>
      </div>
    );
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalSettings) return;
    const res = await apiRequest('/api/mf/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(globalSettings),
    });
    if (!res.ok) {
      showToast(res.error || 'Échec de mise à jour.', 'error');
      return;
    }
    await refreshPublicConfig();
    showToast('Paramètres globaux appliqués à la plateforme.', 'success');
  };

  const handleBackup = async () => {
    const res = await apiRequest<Record<string, unknown>>('/api/mf/admin/backup');
    if (!res.ok || !res.data) return;
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `moneyflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Sauvegarde JSON exportée (sans secrets).', 'success');
  };

  const handleProcessWithdrawal = async (id: string, status: 'approved' | 'paid' | 'rejected') => {
    const res = await apiRequest(`/api/mf/admin/withdrawals/${id}/process`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      showToast(res.error || 'Impossible de mettre à jour ce retrait.', 'error');
      return;
    }
    showToast(`Retrait mis à jour : ${status}.`, 'success');
    loadData();
  };

  if (section === 'admin-settings' && globalSettings) {
    return (
      <form onSubmit={handleSaveSettings} className="max-w-3xl space-y-6">
        <h1 className="font-display text-2xl font-extrabold">Paramètres globaux de la plateforme</h1>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Nom de la plateforme</label>
              <input
                value={String(globalSettings.platformName || '')}
                onChange={(e) =>
                  setGlobalSettings((s) => ({ ...s!, platformName: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Créateur / Propriétaire</label>
              <input
                value={String(globalSettings.creatorName || '')}
                onChange={(e) =>
                  setGlobalSettings((s) => ({ ...s!, creatorName: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Slogan</label>
            <input
              value={String(globalSettings.slogan || '')}
              onChange={(e) => setGlobalSettings((s) => ({ ...s!, slogan: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">Commission (%)</label>
              <input
                type="number"
                min={0}
                max={50}
                value={Number(globalSettings.commissionPct ?? 10)}
                onChange={(e) =>
                  setGlobalSettings((s) => ({ ...s!, commissionPct: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Retrait min (FCFA)</label>
              <input
                type="number"
                min={500}
                value={Number(globalSettings.minWithdrawalFcfa ?? 5000)}
                onChange={(e) =>
                  setGlobalSettings((s) => ({ ...s!, minWithdrawalFcfa: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Quota IA / jour</label>
              <input
                type="number"
                min={0}
                value={Number(globalSettings.aiDailyQuota ?? 15)}
                onChange={(e) =>
                  setGlobalSettings((s) => ({ ...s!, aiDailyQuota: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Quota IA / mois</label>
              <input
                type="number"
                min={0}
                value={Number(globalSettings.aiMonthlyQuota ?? 200)}
                onChange={(e) =>
                  setGlobalSettings((s) => ({ ...s!, aiMonthlyQuota: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-semibold">
            {[
              { k: 'paymentPaypalEnabled', label: 'Activer PayPal' },
              { k: 'paymentWaveEnabled', label: 'Activer Wave' },
              { k: 'paymentOrangeMoneyEnabled', label: 'Activer Orange Money' },
              { k: 'aiEnabled', label: 'Activer Assistant IA' },
              { k: 'allowPublicRegistration', label: 'Autoriser inscriptions publiques' },
              { k: 'maintenanceMode', label: 'Mode maintenance' },
            ].map((chk) => (
              <label key={chk.k} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(globalSettings[chk.k])}
                  onChange={(e) =>
                    setGlobalSettings((s) => ({ ...s!, [chk.k]: e.target.checked }))
                  }
                />
                {chk.label}
              </label>
            ))}
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Conditions d’utilisation</label>
            <textarea
              rows={3}
              value={String(globalSettings.tosText || '')}
              onChange={(e) => setGlobalSettings((s) => ({ ...s!, tosText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Politique de confidentialité</label>
            <textarea
              rows={3}
              value={String(globalSettings.privacyText || '')}
              onChange={(e) => setGlobalSettings((s) => ({ ...s!, privacyText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
          >
            <Save className="h-4 w-4" />
            Sauvegarder & appliquer
          </button>
        </div>
      </form>
    );
  }

  if (section === 'admin-notifications') {
    return (
      <div className="max-w-2xl space-y-6">
        <h1 className="font-display text-2xl font-extrabold flex items-center gap-2">
          <Bell className="h-6 w-6 text-[#16C7B2]" />
          Diffusion de notifications
        </h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await apiRequest<{ sent: number }>('/api/mf/admin/notifications/broadcast', {
              method: 'POST',
              body: JSON.stringify(broadcastForm),
            });
            if (res.ok) {
              showToast(`Notification envoyée à ${res.data?.sent ?? 0} utilisateur(s).`, 'success');
              setBroadcastForm({ title: '', body: '', category: 'account' });
            }
          }}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4"
        >
          <input
            required
            placeholder="Titre de la notification"
            value={broadcastForm.title}
            onChange={(e) => setBroadcastForm((f) => ({ ...f, title: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
          />
          <textarea
            required
            rows={3}
            placeholder="Message..."
            value={broadcastForm.body}
            onChange={(e) => setBroadcastForm((f) => ({ ...f, body: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
          >
            Envoyer à tous les comptes actifs
          </button>
        </form>
      </div>
    );
  }

  if (section === 'admin-exports' || section === 'admin-security') {
    return (
      <div className="max-w-2xl space-y-6">
        <h1 className="font-display text-2xl font-extrabold flex items-center gap-2">
          <Lock className="h-6 w-6 text-[#D9AD57]" />
          {section === 'admin-exports' ? 'Rapports & sauvegardes' : 'Sécurité & sauvegardes'}
        </h1>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Protections actives : requêtes SQL paramétrées, CSRF, RBAC strict, mots de passe hachés, redaction des secrets et journaux d’audit.
          </p>
          <button
            type="button"
            onClick={handleBackup}
            className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Télécharger une sauvegarde JSON (sans secrets)
          </button>
        </div>
      </div>
    );
  }

  if (ADMIN_ENTITY_MAP[section]) {
    const meta = ADMIN_ENTITY_MAP[section];
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold">{meta.title}</h1>
        {rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center text-sm text-slate-500">
            Aucun enregistrement dans la base de données pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-white/10 uppercase text-slate-500">
                <tr>
                  {Object.keys(rows[0])
                    .slice(0, 6)
                    .map((col) => (
                      <th key={col} className="px-4 py-3 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  {section === 'admin-withdrawals' && <th className="px-4 py-3 text-right">Actions</th>}
                  {(section === 'admin-claims' || section === 'admin-reports') && (
                    <th className="px-4 py-3 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {rows.map((r, idx) => (
                  <tr key={String(r.id || idx)}>
                    {Object.keys(rows[0])
                      .slice(0, 6)
                      .map((col) => (
                        <td key={col} className="px-4 py-2.5 max-w-[220px] truncate">
                          {String(r[col] ?? '—')}
                        </td>
                      ))}
                    {section === 'admin-withdrawals' &&
                      !['paid', 'rejected'].includes(String(r.status)) && (
                        <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleProcessWithdrawal(String(r.id), 'paid')}
                            className="rounded bg-[#16C7B2] px-2 py-1 font-bold text-[#101B35] cursor-pointer"
                          >
                            Marquer payé
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProcessWithdrawal(String(r.id), 'rejected')}
                            className="rounded bg-rose-500/20 px-2 py-1 font-bold text-rose-500 cursor-pointer"
                          >
                            Refuser
                          </button>
                        </td>
                      )}
                    {section === 'admin-claims' && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/mf/admin/claims/${String(r.id)}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'resolved', resolutionNote: 'Traitée par admin' }),
                            });
                            loadData();
                          }}
                          className="rounded bg-[#16C7B2] px-2 py-1 font-bold text-[#101B35] cursor-pointer"
                        >
                          Résoudre
                        </button>
                      </td>
                    )}
                    {section === 'admin-reports' && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/mf/admin/reports/${String(r.id)}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'reviewed', adminNote: 'Vérifié' }),
                            });
                            loadData();
                          }}
                          className="rounded bg-[#16C7B2] px-2 py-1 font-bold text-[#101B35] cursor-pointer"
                        >
                          Traiter
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // Overview & Stats (100% real DB aggregates)
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#101B35] dark:text-white">
          Console d’administration — MONEYFLOW GLOBAL
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-300">
          Statistiques réelles issues de la base de données · IA : {aiConfigured ? 'Configurée' : 'Non configurée (GEMINI_API_KEY absente)'}
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Utilisateurs inscrits', value: String(stats?.usersTotal ?? 0) },
          { label: 'Clients', value: String(stats?.clientsTotal ?? 0) },
          { label: 'Vendeurs', value: String(stats?.sellersTotal ?? 0) },
          { label: 'Services publiés', value: String(stats?.servicesTotal ?? 0) },
          { label: 'Missions', value: String(stats?.missionsTotal ?? 0) },
          { label: 'Produits numériques', value: String(stats?.digitalProductsTotal ?? 0) },
          { label: 'Commandes totales', value: String(stats?.ordersTotal ?? 0) },
          { label: 'Volume commandes', value: fmt(stats?.ordersVolumeFcfa ?? 0), accent: true },
          { label: 'Commissions validées', value: fmt(stats?.commissionsEarnedFcfa ?? 0), accent: true },
          { label: 'Revenus paiements', value: fmt(stats?.paymentsRevenueFcfa ?? 0) },
          { label: 'Retraits en attente', value: `${stats?.pendingWithdrawalsCount ?? 0} (${fmt(stats?.pendingWithdrawalsFcfa ?? 0)})` },
          { label: 'Abonnements actifs', value: String(stats?.activeSubscriptions ?? 0) },
          { label: 'Réclamations ouvertes', value: String(stats?.openClaimsCount ?? 0) },
          { label: 'Signalements ouverts', value: String(stats?.openReportsCount ?? 0) },
          { label: 'Appels IA', value: String(stats?.aiCallsTotal ?? 0) },
          { label: 'Coût IA estimé (USD)', value: `$${(stats?.aiEstimatedCostUsd ?? 0).toFixed(4)}` },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
          >
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{card.label}</p>
            <p
              className={`mt-2 font-display text-xl font-extrabold tabular-nums ${
                card.accent ? 'text-[#16C7B2]' : 'text-[#101B35] dark:text-white'
              }`}
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
