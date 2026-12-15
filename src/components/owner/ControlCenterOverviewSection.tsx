import React, { useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Server, Sliders, Wrench } from 'lucide-react';
import { formatMoney } from '../../../shared/billing';
import { formatDateWithLocale, type CurrencyCode } from '../../../shared/i18n';
import { apiRequest } from '../../lib/apiClient';
import type {
  AdminSaasOverview,
  AppSettingsHistoryRecord,
  FeatureFlagRecord,
  FinancialBreakdown,
  Language,
  LiveActivityItem,
  PlatformComponentHealth,
  PublicAppConfig,
  SystemIncidentRecord,
} from '../../types/nexus';

interface Props {
  lang: Language;
  currency?: CurrencyCode;
  financial: FinancialBreakdown | null;
  adminOverview: AdminSaasOverview | null;
  liveItems: LiveActivityItem[];
  healthComponents: PlatformComponentHealth[];
  incidents: SystemIncidentRecord[];
  appConfig: PublicAppConfig | null;
  featureFlags: FeatureFlagRecord[];
  configHistory: AppSettingsHistoryRecord[];
  onRefresh: () => Promise<void>;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
  onPublicConfigSaved?: () => Promise<void>;
}

export const ControlCenterOverviewSection: React.FC<Props> = ({
  lang,
  currency = 'XOF',
  financial,
  adminOverview,
  liveItems,
  healthComponents,
  incidents,
  appConfig,
  featureFlags,
  configHistory,
  onRefresh,
  onFeedback,
  onPublicConfigSaved,
}) => {
  const isFr = lang === 'fr';
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [prioFilter, setPrioFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Dynamic app settings draft
  const [appNameDraft, setAppNameDraft] = useState(appConfig?.appName ?? 'NEXUS AI GATEWAY');
  const [taglineDraft, setTaglineDraft] = useState(
    appConfig?.tagline ?? 'Confiance. Contrôle. Intelligence.'
  );
  const [descDraft, setDescDraft] = useState(appConfig?.description ?? '');
  const [maintModeDraft, setMaintModeDraft] = useState(Boolean(appConfig?.maintenanceMode));
  const [maintMsgDraft, setMaintMsgDraft] = useState(appConfig?.maintenanceMessage ?? '');
  const [changeSummary, setChangeSummary] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Sync draft values when appConfig first arrives
  React.useEffect(() => {
    if (!appConfig) return;
    setAppNameDraft(appConfig.appName);
    setTaglineDraft(appConfig.tagline);
    setDescDraft(appConfig.description);
    setMaintModeDraft(appConfig.maintenanceMode);
    setMaintMsgDraft(appConfig.maintenanceMessage);
  }, [appConfig]);

  // Incident form state
  const [incComponent, setIncComponent] = useState('backend_api');
  const [incSeverity, setIncSeverity] = useState<'info' | 'warning' | 'critical'>('warning');
  const [incTitle, setIncTitle] = useState('');
  const [incDetail, setIncDetail] = useState('');
  const [savingIncident, setSavingIncident] = useState(false);

  const filteredLive = liveItems.filter((item) => {
    if (catFilter !== 'ALL' && item.category !== catFilter) return false;
    if (prioFilter !== 'ALL' && item.priority !== prioFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.actorLabel.toLowerCase().includes(q) ||
        (item.userId ?? '').toLowerCase().includes(q) ||
        (item.organizationId ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    onFeedback(null);
    const res = await apiRequest('/api/owner/app-config', {
      method: 'PATCH',
      body: JSON.stringify({
        appName: appNameDraft,
        tagline: taglineDraft,
        description: descDraft,
        maintenanceMode: maintModeDraft,
        maintenanceMessage: maintMsgDraft,
        changeSummary: changeSummary.trim() || undefined,
      }),
      lang,
    });
    setSavingConfig(false);
    if (!res.ok) {
      onFeedback({ type: 'err', text: res.error ?? 'Échec enregistrement configuration.' });
      return;
    }
    setChangeSummary('');
    onFeedback({ type: 'ok', text: isFr ? 'Configuration plateforme enregistrée.' : 'Platform configuration saved.' });
    await onRefresh();
    if (onPublicConfigSaved) await onPublicConfigSaved();
  };

  const handleToggleFlag = async (flagKey: string, nextVal: boolean) => {
    onFeedback(null);
    const res = await apiRequest('/api/owner/app-config', {
      method: 'PATCH',
      body: JSON.stringify({
        flags: { [flagKey]: nextVal },
        changeSummary: `Feature flag ${flagKey} -> ${nextVal ? 'ON' : 'OFF'}`,
      }),
      lang,
    });
    if (!res.ok) {
      onFeedback({ type: 'err', text: res.error ?? 'Erreur mise à jour feature flag.' });
      return;
    }
    onFeedback({ type: 'ok', text: `${flagKey} : ${nextVal ? 'activé' : 'désactivé'}.` });
    await onRefresh();
    if (onPublicConfigSaved) await onPublicConfigSaved();
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIncident(true);
    onFeedback(null);
    const res = await apiRequest('/api/owner/incidents', {
      method: 'POST',
      body: JSON.stringify({
        component: incComponent,
        severity: incSeverity,
        title: incTitle,
        detail: incDetail,
      }),
      lang,
    });
    setSavingIncident(false);
    if (!res.ok) {
      onFeedback({ type: 'err', text: res.error ?? 'Impossible de créer l’incident.' });
      return;
    }
    setIncTitle('');
    setIncDetail('');
    onFeedback({ type: 'ok', text: isFr ? 'Incident technique enregistré.' : 'Incident recorded.' });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview + Period Breakdown */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Clients inscrits' : 'Total Clients'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {adminOverview?.metrics.totalClients ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {adminOverview?.metrics.activeSubscriptions ?? 0} {isFr ? 'abonnements actifs' : 'active subscriptions'}
          </div>
        </div>

        <div className="rounded-lg border border-emerald-500/40 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Revenus 30j / Aujourd’hui' : '30d / Today Revenue'}</div>
          <div className="mt-1 font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatMoney(financial?.periods?.monthFcfa ?? 0, currency, lang)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500">
            {isFr ? '24h :' : '24h:'} {formatMoney(financial?.periods?.todayFcfa ?? 0, currency, lang)}
          </div>
        </div>

        <div className="rounded-lg border border-blue-500/40 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500">{isFr ? '7 jours / Annuel (365j)' : '7d / Annual (365d)'}</div>
          <div className="mt-1 font-mono text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
            {formatMoney(financial?.periods?.yearFcfa ?? 0, currency, lang)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-slate-500">
            {isFr ? '7j :' : '7d:'} {formatMoney(financial?.periods?.weekFcfa ?? 0, currency, lang)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500">{isFr ? 'Agents IA actifs / Incidents' : 'Active Agents / Incidents'}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {adminOverview?.metrics.activeAgentsCount ?? 0}{' '}
            <span className="text-sm font-normal text-amber-500">
              / {incidents.filter((i) => i.status !== 'resolved').length} inc.
            </span>
          </div>
        </div>
      </div>

      {/* Live Activity Global Feed */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="font-display text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
            <Activity className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <span>{isFr ? `Flux d’activité global en direct (${filteredLive.length})` : `Global Live Activity (${filteredLive.length})`}</span>
          </h2>

          <div className="flex flex-wrap gap-2 text-xs">
            <select
              aria-label={isFr ? 'Catégorie activité' : 'Activity category'}
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5"
            >
              <option value="ALL">{isFr ? 'Toutes catégories' : 'All categories'}</option>
              <option value="users">users</option>
              <option value="clients">clients</option>
              <option value="finances">finances</option>
              <option value="ai_agents">ai_agents</option>
              <option value="technical">technical</option>
              <option value="security">security</option>
            </select>

            <select
              aria-label={isFr ? 'Priorité activité' : 'Activity priority'}
              value={prioFilter}
              onChange={(e) => setPrioFilter(e.target.value)}
              className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5"
            >
              <option value="ALL">{isFr ? 'Toutes priorités' : 'All priorities'}</option>
              <option value="critical">critical</option>
              <option value="high">high</option>
              <option value="normal">normal</option>
            </select>

            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isFr ? 'Rechercher user / org / action...' : 'Search user / org...'}
              className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 w-48"
            />
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-2">
          {filteredLive.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isFr ? 'Aucun événement correspondant aux filtres.' : 'No matching live events.'}
            </p>
          ) : (
            filteredLive.map((item) => (
              <div
                key={item.id}
                className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
                  <span>
                    {item.category} · {item.priority} · {item.status} · {item.actorLabel}
                  </span>
                  <span>
                    {formatDateWithLocale(item.createdAt, {
                      language: lang,
                      includeTime: true,
                    })}
                  </span>
                </div>
                <div className="font-semibold text-slate-900 dark:text-white">{item.title}</div>
                <div className="text-slate-600 dark:text-slate-300">{item.detail}</div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Platform Health 12 Real Components + Incidents */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <h2 className="font-display text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
          <Server className="h-4 w-4 text-blue-500" aria-hidden="true" />
          <span>{isFr ? 'Santé technique réelle de la plateforme (12 composants)' : 'Platform Technical Health (12 components)'}</span>
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {healthComponents.map((comp) => (
            <div
              key={comp.key}
              className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">{comp.label}</span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    comp.status === 'operational'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : comp.status === 'not_configured'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {comp.status}
                </span>
              </div>
              <div className="text-slate-600 dark:text-slate-400">{comp.detail}</div>
            </div>
          ))}
        </div>

        {/* Incidents CRUD */}
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={handleCreateIncident} className="lg:col-span-5 space-y-2.5 text-xs">
            <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>{isFr ? 'Déclarer un incident technique' : 'Log Technical Incident'}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={incComponent}
                onChange={(e) => setIncComponent(e.target.value)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-2"
              >
                {healthComponents.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={incSeverity}
                onChange={(e) => setIncSeverity(e.target.value as 'info' | 'warning' | 'critical')}
                className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-2"
              >
                <option value="info">info</option>
                <option value="warning">warning</option>
                <option value="critical">critical</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={incTitle}
              onChange={(e) => setIncTitle(e.target.value)}
              placeholder={isFr ? 'Titre court de l’incident' : 'Short incident title'}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
            />
            <textarea
              rows={2}
              required
              value={incDetail}
              onChange={(e) => setIncDetail(e.target.value)}
              placeholder={isFr ? 'Impact, symptôme, contexte...' : 'Impact & symptoms'}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
            />
            <button
              type="submit"
              disabled={savingIncident}
              className="rounded bg-slate-900 dark:bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              {savingIncident ? '...' : isFr ? 'Enregistrer l’incident' : 'Record Incident'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2 text-xs">
            <div className="font-semibold text-slate-900 dark:text-white">
              {isFr ? `Incidents techniques (${incidents.length})` : `Incidents (${incidents.length})`}
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {incidents.length === 0 ? (
                <p className="text-slate-500">{isFr ? 'Aucun incident signalé.' : 'No incidents recorded.'}</p>
              ) : (
                incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
                      <span>
                        {inc.component} · {inc.severity} · {inc.status}
                      </span>
                      <span>
                        {formatDateWithLocale(inc.createdAt, {
                          language: lang,
                          includeTime: true,
                        })}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">{inc.title}</div>
                    <div className="text-slate-600 dark:text-slate-300">{inc.detail}</div>
                    {inc.status !== 'resolved' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/owner/incidents/${encodeURIComponent(inc.id)}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: 'resolved',
                                resolutionNotes: isFr
                                  ? 'Résolu depuis NEXUS Control Center'
                                  : 'Resolved from NEXUS Control Center',
                              }),
                              lang,
                            });
                            await onRefresh();
                          }}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>{isFr ? 'Marquer résolu' : 'Mark resolved'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic App Config + Feature Flags + Change History */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-5">
        <h2 className="font-display text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
          <Sliders className="h-4 w-4 text-blue-500" aria-hidden="true" />
          <span>{isFr ? 'Configuration dynamique & Feature Flags NEXUS' : 'Dynamic App Config & Feature Flags'}</span>
        </h2>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={handleSaveConfig} className="lg:col-span-6 space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">{isFr ? 'Nom de l’application' : 'App Name'}</label>
              <input
                type="text"
                value={appNameDraft}
                onChange={(e) => setAppNameDraft(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{isFr ? 'Slogan / Tagline' : 'Tagline'}</label>
              <input
                type="text"
                value={taglineDraft}
                onChange={(e) => setTaglineDraft(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{isFr ? 'Description globale' : 'Global Description'}</label>
              <textarea
                rows={2}
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
              />
            </div>
            <label className="flex items-center justify-between rounded border border-amber-500/30 bg-amber-500/5 px-3 py-2">
              <span className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
                <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isFr ? 'Mode maintenance actif (bannière publique)' : 'Maintenance Mode Active'}</span>
              </span>
              <input
                type="checkbox"
                checked={maintModeDraft}
                onChange={(e) => setMaintModeDraft(e.target.checked)}
              />
            </label>
            <input
              type="text"
              value={maintMsgDraft}
              onChange={(e) => setMaintMsgDraft(e.target.value)}
              placeholder={isFr ? 'Message affiché durant la maintenance...' : 'Maintenance notice message...'}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
            />
            <input
              type="text"
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              placeholder={isFr ? 'Motif de modification (journalisé dans l’historique)' : 'Change reason for audit history'}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
            />
            <button
              type="submit"
              disabled={savingConfig}
              className="rounded bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              {savingConfig ? '...' : isFr ? 'Enregistrer la configuration' : 'Save Platform Config'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-4 text-xs">
            <div className="space-y-2">
              <div className="font-semibold text-slate-900 dark:text-white">
                {isFr ? 'Feature Flags fonctionnels' : 'Feature Flags'}
              </div>
              {featureFlags.map((f) => (
                <label
                  key={f.flagKey}
                  className="flex items-center justify-between gap-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3 py-2"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">
                      {isFr ? f.labelFr : f.labelEn}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">{f.flagKey}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={f.enabled}
                    onChange={(e) => void handleToggleFlag(f.flagKey, e.target.checked)}
                  />
                </label>
              ))}
            </div>

            {configHistory.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {isFr ? 'Historique des modifications configuration' : 'Settings Audit History'}
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {configHistory.map((h) => (
                    <div key={h.id} className="text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-mono text-slate-500">
                        {formatDateWithLocale(h.createdAt, { language: lang, includeTime: true })}
                      </span> —{' '}
                      {h.changeSummary}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
