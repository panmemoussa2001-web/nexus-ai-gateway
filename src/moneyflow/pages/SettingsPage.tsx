import React, { useEffect, useState } from 'react';
import { Download, Save, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow, type MfTextSize, type MfTheme } from '../context/MoneyFlowContext';
import { MF_CURRENCIES, MF_LANGUAGES, type MfCurrency, type MfLang } from '../i18n';

export const SettingsPage: React.FC<{ defaultTab?: 'account' | 'seller' }> = ({
  defaultTab = 'account',
}) => {
  const {
    profile,
    theme,
    setTheme,
    textSize,
    setTextSize,
    lang,
    setLang,
    currency,
    setCurrency,
    refreshSession,
    showToast,
  } = useMoneyFlow();

  const [tab, setTab] = useState<'account' | 'security' | 'notifications' | 'appearance' | 'privacy' | 'seller'>(
    defaultTab === 'seller' ? 'seller' : 'account'
  );
  const [sessions, setSessions] = useState<Array<{ id: string; deviceLabel: string; ipHint?: string; isCurrent: boolean }>>([]);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    country: '',
    city: '',
    bio: '',
    businessName: '',
    sellerDescription: '',
    skillsText: '',
    availability: 'available',
    responseTime: '24h',
    hourlyRateFcfa: 0,
    payoutMethod: 'wave',
    payoutReference: '',
    serviceTerms: '',
    profileVisibility: 'public',
  });

  useEffect(() => {
    setTab(defaultTab === 'seller' ? 'seller' : 'account');
  }, [defaultTab]);

  useEffect(() => {
    if (profile) {
      setForm((f) => ({
        ...f,
        firstName: profile.firstName || '',
        lastName: profile.lastName || '',
        phone: profile.phone || '',
        country: profile.country || '',
        city: profile.city || '',
        bio: profile.bio || '',
        businessName: profile.businessName || '',
        sellerDescription: profile.sellerDescription || '',
        skillsText: (profile.skills || []).join(', '),
        availability: profile.availability || 'available',
        responseTime: profile.responseTime || '24h',
        hourlyRateFcfa: profile.hourlyRateFcfa || 0,
        payoutMethod: profile.payoutMethod || 'wave',
        serviceTerms: profile.serviceTerms || '',
        profileVisibility: profile.profileVisibility || 'public',
      }));
    }
  }, [profile]);

  useEffect(() => {
    if (tab === 'security') {
      apiRequest<{ sessions: typeof sessions }>('/api/auth/sessions').then((r) => {
        if (r.ok && r.data?.sessions) setSessions(r.data.sessions);
      });
    }
  }, [tab]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/mf/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        ...form,
        skills: form.skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        themePref: theme,
        textSize,
        preferredLanguage: lang,
        preferredCurrency: currency,
      }),
    });
    if (!res.ok) {
      showToast(res.error || 'Échec de la sauvegarde.', 'error');
      return;
    }
    await refreshSession();
    showToast('Paramètres sauvegardés.', 'success');
  };

  const handleExportData = async () => {
    const res = await apiRequest<Record<string, unknown>>('/api/mf/privacy/export');
    if (!res.ok || !res.data) return;
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'moneyflow-mes-donnees.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Export JSON téléchargé.', 'success');
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
        {tab === 'seller' ? 'Paramètres vendeur' : 'Paramètres du compte'}
      </h1>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
        {[
          { id: 'account', label: 'Compte' },
          { id: 'security', label: 'Sécurité & sessions' },
          { id: 'appearance', label: 'Apparence & langue' },
          { id: 'privacy', label: 'Confidentialité' },
          { id: 'seller', label: 'Profil vendeur' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer ${
              tab === item.id
                ? 'bg-[#16C7B2] text-[#101B35]'
                : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'appearance' && (
        <div className="max-w-2xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-5">
          <div>
            <label className="block text-xs font-bold mb-2">Thème de l’interface</label>
            <div className="grid grid-cols-3 gap-2">
              {(['dark', 'light', 'auto'] as MfTheme[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  className={`rounded-xl py-2.5 text-xs font-bold border cursor-pointer ${
                    theme === mode
                      ? 'bg-[#16C7B2] text-[#101B35] border-[#16C7B2]'
                      : 'border-slate-300 dark:border-white/15'
                  }`}
                >
                  {mode === 'dark' ? 'Sombre' : mode === 'light' ? 'Clair' : 'Automatique'}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Langue</label>
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as MfLang)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              >
                {MF_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Devise d’affichage</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as MfCurrency)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              >
                {MF_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-2">Taille du texte</label>
            <div className="grid grid-cols-3 gap-2">
              {(['small', 'normal', 'large'] as MfTextSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setTextSize(sz)}
                  className={`rounded-xl py-2 text-xs font-bold border cursor-pointer ${
                    textSize === sz
                      ? 'bg-[#16C7B2] text-[#101B35] border-[#16C7B2]'
                      : 'border-slate-300 dark:border-white/15'
                  }`}
                >
                  {sz === 'small' ? 'Compact' : sz === 'normal' ? 'Standard' : 'Grand'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'security' && (
        <div className="max-w-2xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4">
          <h2 className="font-display text-lg font-extrabold">Sessions actives & appareils</h2>
          {sessions.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune autre session active.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {sessions.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">{s.deviceLabel}</p>
                    <p className="text-xs text-slate-400">
                      IP : {s.ipHint || 'inconnue'} {s.isCurrent ? '· Session actuelle' : ''}
                    </p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/auth/sessions/${s.id}`, { method: 'DELETE' });
                        setSessions((prev) => prev.filter((x) => x.id !== s.id));
                        showToast('Session révoquée.', 'info');
                      }}
                      className="text-xs font-bold text-rose-500 hover:underline cursor-pointer"
                    >
                      Déconnecter
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'privacy' && (
        <div className="max-w-2xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4">
          <h2 className="font-display text-lg font-extrabold">Données personnelles & RGPD</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Téléchargez une copie complète de vos données enregistrées sur MONEYFLOW GLOBAL ou demandez la suppression de votre compte.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExportData}
              className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-4 py-2.5 text-xs font-extrabold text-[#101B35] cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Exporter mes données (JSON)
            </button>
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/mf/privacy/request-deletion', { method: 'POST' });
                showToast('Demande de suppression enregistrée.', 'info');
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 px-4 py-2.5 text-xs font-bold text-rose-500 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              Demander la suppression
            </button>
          </div>
        </div>
      )}

      {(tab === 'account' || tab === 'seller') && (
        <form
          onSubmit={handleSave}
          className="max-w-2xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4"
        >
          {tab === 'account' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  placeholder="Prénom"
                  value={form.firstName}
                  onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
                <input
                  placeholder="Nom"
                  value={form.lastName}
                  onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  placeholder="Pays"
                  value={form.country}
                  onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
                <input
                  placeholder="Ville"
                  value={form.city}
                  onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
                <input
                  placeholder="Téléphone"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={3}
                placeholder="Présentation personnelle"
                value={form.bio}
                onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </>
          ) : (
            <>
              <input
                placeholder="Nom commercial / Studio"
                value={form.businessName}
                onChange={(e) => setForm((f) => ({ ...f, businessName: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                placeholder="Description professionnelle de vos services..."
                value={form.sellerDescription}
                onChange={(e) => setForm((f) => ({ ...f, sellerDescription: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
              <input
                placeholder="Compétences (séparées par des virgules)"
                value={form.skillsText}
                onChange={(e) => setForm((f) => ({ ...f, skillsText: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={form.availability}
                  onChange={(e) => setForm((f) => ({ ...f, availability: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                >
                  <option value="available">Disponible</option>
                  <option value="busy">Occupé</option>
                  <option value="away">Absent</option>
                </select>
                <input
                  placeholder="Délai réponse (ex: 2h)"
                  value={form.responseTime}
                  onChange={(e) => setForm((f) => ({ ...f, responseTime: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Tarif horaire (FCFA)"
                  value={form.hourlyRateFcfa}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, hourlyRateFcfa: Number(e.target.value) }))
                  }
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={form.payoutMethod}
                  onChange={(e) => setForm((f) => ({ ...f, payoutMethod: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                >
                  <option value="wave">Wave</option>
                  <option value="orange_money">Orange Money</option>
                  <option value="paypal">PayPal</option>
                </select>
                <input
                  placeholder={
                    profile?.payoutReferenceMasked
                      ? `Masqué : ${profile.payoutReferenceMasked}`
                      : 'Référence paiement (masquée après enregistrement)'
                  }
                  value={form.payoutReference}
                  onChange={(e) => setForm((f) => ({ ...f, payoutReference: e.target.value }))}
                  className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Conditions de service (révisions, délais...)"
                value={form.serviceTerms}
                onChange={(e) => setForm((f) => ({ ...f, serviceTerms: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
          >
            <Save className="h-4 w-4" />
            Enregistrer les modifications
          </button>
        </form>
      )}
    </div>
  );
};
