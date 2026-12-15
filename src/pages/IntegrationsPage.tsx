import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Lock,
  Plug,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatDateWithLocale } from '../../shared/i18n';
import { apiRequest } from '../lib/apiClient';
import { PasswordInput } from '../components/PasswordInput';
import { useNexus } from '../state/NexusContext';
import type {
  IntegrationCategory,
  IntegrationLogRecord,
  IntegrationRecord,
} from '../types/nexus';

const INTEGRATION_CATEGORIES: Array<{ id: IntegrationCategory; fr: string; en: string }> = [
  { id: 'crm', fr: 'CRM Clients', en: 'CRM' },
  { id: 'email', fr: 'Messagerie / SMTP / E-mail', en: 'Email / Messaging' },
  { id: 'ecommerce', fr: 'Boutique E-commerce', en: 'E-commerce Store' },
  { id: 'accounting', fr: 'Comptabilité & ERP', en: 'Accounting & ERP' },
  { id: 'orders', fr: 'Commandes & Stocks', en: 'Orders & Inventory' },
  { id: 'payments', fr: 'Systèmes de paiement', en: 'Payment Systems' },
  { id: 'productivity', fr: 'Outils de productivité', en: 'Productivity Tools' },
  { id: 'internal_app', fr: 'Application interne', en: 'Internal Application' },
  { id: 'custom_api', fr: 'API métier personnalisée', en: 'Custom Business API' },
];

export const IntegrationsPage: React.FC = () => {
  const { user, workspaceMode, activeOrganizationId, settings, navigate } = useNexus();
  const isFr = settings.language === 'fr';

  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [logs, setLogs] = useState<IntegrationLogRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<IntegrationCategory>('crm');
  const [providerLabel, setProviderLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://');
  const [authType, setAuthType] = useState<'bearer' | 'api_key_header' | 'hmac_webhook' | 'none'>('bearer');
  const [apiSecret, setApiSecret] = useState('');
  const [rateLimit, setRateLimit] = useState('60');

  const [createdSigningSecret, setCreatedSigningSecret] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const query = activeOrganizationId ? `?organizationId=${encodeURIComponent(activeOrganizationId)}` : '';
    const [intRes, logRes] = await Promise.all([
      apiRequest<{ integrations?: IntegrationRecord[] }>(`/api/integrations${query}`, {
        method: 'GET',
        lang: settings.language,
      }),
      apiRequest<{ logs?: IntegrationLogRecord[] }>('/api/integrations/logs', {
        method: 'GET',
        lang: settings.language,
      }),
    ]);
    setLoading(false);
    if (intRes.ok && intRes.data?.integrations) setIntegrations(intRes.data.integrations);
    if (logRes.ok && logRes.data?.logs) setLogs(logRes.data.logs);
  }, [activeOrganizationId, settings.language]);

  useEffect(() => {
    if (user && workspaceMode === 'account') {
      void loadData();
    }
  }, [user, workspaceMode, loadData]);

  if (!user || workspaceMode !== 'account') {
    return (
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isFr ? 'Connecteurs & Outils Professionnels' : 'Enterprise Connectors & Apps'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isFr
              ? 'Connectez vos API métier HTTPS chiffrées (CRM, ERP, commandes, paiements, messagerie) sous le contrôle strict de NEXUS.'
              : 'Connect encrypted HTTPS business APIs (CRM, ERP, orders, payments, messaging) under strict NEXUS gateway governance.'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {isFr
              ? 'Connectez-vous à votre compte personnel pour configurer et tester vos intégrations HTTPS sécurisées.'
              : 'Sign in to your personal account to configure and test secure HTTPS integrations.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('account')}
            className="rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
          >
            {isFr ? 'Connexion / Créer un compte' : 'Sign In / Create Account'}
          </button>
        </div>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreatedSigningSecret(null);
    const res = await apiRequest<{
      integration?: IntegrationRecord;
      webhookSigningSecret?: string;
    }>('/api/integrations', {
      method: 'POST',
      body: JSON.stringify({
        organizationId: activeOrganizationId,
        name,
        category,
        providerLabel: providerLabel || category,
        baseUrl,
        authType,
        apiSecret,
        rateLimitPerMin: Number(rateLimit) || 60,
      }),
      lang: settings.language,
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Création du connecteur refusée.' });
      return;
    }
    setName('');
    setProviderLabel('');
    setBaseUrl('https://');
    setApiSecret('');
    if (res.data?.webhookSigningSecret) {
      setCreatedSigningSecret(res.data.webhookSigningSecret);
    }
    await loadData();
    setFeedback({
      type: 'ok',
      text: isFr ? 'Connecteur HTTPS enregistré avec secrets chiffrés.' : 'HTTPS connector saved securely.',
    });
  };

  const handleTest = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    const res = await apiRequest<{ reachable?: boolean; httpStatus?: number | null; detail?: string }>(
      `/api/integrations/${encodeURIComponent(id)}/test`,
      { method: 'POST', lang: settings.language }
    );
    setBusyId(null);
    await loadData();
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Test impossible.' });
      return;
    }
    setFeedback({
      type: res.data?.reachable ? 'ok' : 'err',
      text: res.data?.detail ?? 'Test terminé.',
    });
  };

  const handleRotateSigning = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    setCreatedSigningSecret(null);
    const res = await apiRequest<{ webhookSigningSecret?: string }>(
      `/api/integrations/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ rotateWebhookSecret: true }),
        lang: settings.language,
      }
    );
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Rotation impossible.' });
      return;
    }
    if (res.data?.webhookSigningSecret) {
      setCreatedSigningSecret(res.data.webhookSigningSecret);
    }
    await loadData();
  };

  const handleToggleStatus = async (item: IntegrationRecord) => {
    setBusyId(item.id);
    await apiRequest(`/api/integrations/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: item.status === 'active' ? 'disabled' : 'active' }),
      lang: settings.language,
    });
    setBusyId(null);
    await loadData();
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    await apiRequest(`/api/integrations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      lang: settings.language,
    });
    setBusyId(null);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isFr ? 'Connecteurs & Applications Connectées' : 'Business Connectors & Integrations'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isFr
              ? '9 catégories métier · Chiffrement AES-256-GCM des jetons · Signatures HMAC-SHA256 · Protection anti-SSRF stricte (HTTPS public uniquement).'
              : '9 business categories · AES-256-GCM encrypted secrets · HMAC-SHA256 signed dispatch · Strict SSRF protection (public HTTPS only).'}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
        </button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
        <span>
          {isFr
            ? 'Sécurité réseau active : les URL locales, privées (127.0.0.1, 10.x, 192.168.x, 169.254.169.254) ou HTTP non chiffrées sont bloquées côté serveur.'
            : 'Network guard enabled: localhost, private/link-local IPs (127.0.0.1, 10.x, 169.254.169.254), and unencrypted HTTP URLs are rejected server-side.'}
        </span>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs sm:text-sm ${
            feedback.type === 'err'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {createdSigningSecret && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <div className="font-semibold">
            {isFr
              ? 'Secret de signature Webhook HMAC-SHA256 (affiché une seule fois) :'
              : 'Webhook HMAC-SHA256 Signing Secret (shown once):'}
          </div>
          <code className="block font-mono bg-white/80 dark:bg-[#070D1A] px-2.5 py-1.5 rounded border border-amber-500/30 select-all">
            {createdSigningSecret}
          </code>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Create connector form */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3.5 self-start"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Plus className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <span>{isFr ? 'Nouveau connecteur HTTPS' : 'New HTTPS Connector'}</span>
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {isFr ? 'Nom du connecteur' : 'Connector Name'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ex. ERP Facturation Production"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Catégorie métier' : 'Category'}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IntegrationCategory)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                {INTEGRATION_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isFr ? c.fr : c.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Fournisseur / Outil' : 'Provider Label'}
              </label>
              <input
                type="text"
                value={providerLabel}
                onChange={(e) => setProviderLabel(e.target.value)}
                placeholder="ex. Odoo, HubSpot, Stripe"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {isFr ? 'URL Webhook / API HTTPS' : 'HTTPS Endpoint URL'}
            </label>
            <input
              type="url"
              required
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.entreprise.com/v1/nexus-hook"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Authentification sortante' : 'Outbound Auth'}
              </label>
              <select
                value={authType}
                onChange={(e) => setAuthType(e.target.value as never)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="bearer">Bearer Token</option>
                <option value="api_key_header">X-Api-Key Header</option>
                <option value="hmac_webhook">HMAC Signature Only</option>
                <option value="none">None</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Limite req / min' : 'Rate Limit / min'}
              </label>
              <input
                type="number"
                min={1}
                max={600}
                value={rateLimit}
                onChange={(e) => setRateLimit(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {authType !== 'none' && authType !== 'hmac_webhook' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Clé secrète / Token (chiffré AES-256-GCM)' : 'API Secret / Token (AES-256-GCM encrypted)'}
              </label>
              <PasswordInput
                value={apiSecret}
                onChange={setApiSecret}
                placeholder="••••••••••••"
                language={settings.language}
                className="font-mono text-xs"
              />
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
          >
            {isFr ? 'Ajouter le connecteur' : 'Add Connector'}
          </button>
        </form>

        {/* Active Connectors List & Logs */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Plug className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isFr ? `Connecteurs configurés (${integrations.length})` : `Configured Connectors (${integrations.length})`}
              </h2>
            </div>

            {integrations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? 'Aucun connecteur configuré. Ajoutez une API HTTPS pour exécuter réellement les actions IA approuvées.'
                  : 'No connectors configured yet. Add a public HTTPS endpoint to execute approved AI actions.'}
              </p>
            ) : (
              <div className="space-y-3">
                {integrations.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900 dark:text-white">
                            {item.name}
                          </span>
                          <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                            {item.category} · {item.providerLabel}
                          </span>
                        </div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400 break-all mt-0.5">
                          {item.baseUrl}
                        </div>
                      </div>
                      <span
                        className={`font-mono text-xs font-semibold ${
                          item.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono">
                        Auth: {item.authType} ({item.maskedSecret}) · {item.rateLimitPerMin}/min
                      </span>
                      {item.lastTestStatus && (
                        <span>
                          {isFr ? 'Dernier test:' : 'Last test:'} {item.lastTestStatus} — {item.lastTestDetail}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleTest(item.id)}
                        className="inline-flex items-center gap-1 rounded border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isFr ? 'Tester HTTPS' : 'Test HTTPS'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleRotateSigning(item.id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isFr ? 'Rotation HMAC' : 'Rotate HMAC'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleToggleStatus(item)}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {item.status === 'active'
                          ? isFr ? 'Désactiver' : 'Disable'
                          : isFr ? 'Activer' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDelete(item.id)}
                        aria-label={`Delete ${item.name}`}
                        className="inline-flex items-center gap-1 rounded border border-rose-500/40 px-2.5 py-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 ms-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {isFr ? `Journaux d’appels connecteurs (${logs.length})` : `Connector Dispatch Logs (${logs.length})`}
              </h2>
            </div>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucun appel sortant enregistré.' : 'No outbound dispatch logs recorded.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pe-3">{isFr ? 'Type' : 'Type'}</th>
                      <th className="py-2 pe-3">HTTP</th>
                      <th className="py-2 pe-3">{isFr ? 'Détail' : 'Detail'}</th>
                      <th className="py-2 text-end">{isFr ? 'Date' : 'Date'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {logs.slice(0, 15).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pe-3 font-mono">{log.direction}</td>
                        <td
                          className={`py-2 pe-3 font-mono font-semibold ${
                            log.success ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {log.httpStatus ?? 'ERR'} ({log.latencyMs}ms)
                        </td>
                        <td className="py-2 pe-3 text-slate-600 dark:text-slate-300 max-w-[240px] truncate">
                          {log.detail}
                        </td>
                        <td className="py-2 text-end font-mono text-slate-500">
                          {formatDateWithLocale(log.createdAt, {
                            language: settings.language,
                            timezone: settings.timezone,
                            dateFormat: settings.dateFormat,
                            includeTime: true,
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
