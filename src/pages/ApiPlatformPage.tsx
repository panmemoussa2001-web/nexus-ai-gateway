import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Plus, RefreshCw, ShieldAlert, Terminal, Trash2 } from 'lucide-react';
import { formatDateWithLocale } from '../../shared/i18n';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type { ApiKeyRecord, ApiKeyScope } from '../types/nexus';

const ALL_SCOPES: Array<{ id: ApiKeyScope; fr: string; en: string }> = [
  { id: 'agents:read', fr: 'Lire les agents (agents:read)', en: 'Read agents (agents:read)' },
  { id: 'actions:execute', fr: 'Soumettre actions IA (actions:execute)', en: 'Submit gateway actions (actions:execute)' },
  { id: 'approvals:read', fr: 'Lire validations (approvals:read)', en: 'Read approvals (approvals:read)' },
  { id: 'approvals:write', fr: 'Valider/Rejeter (approvals:write)', en: 'Approve/Reject requests (approvals:write)' },
  { id: 'audit:read', fr: 'Lire audit immuable (audit:read)', en: 'Read audit chain (audit:read)' },
  { id: 'integrations:read', fr: 'Lire connecteurs (integrations:read)', en: 'Read connectors (integrations:read)' },
];

export const ApiPlatformPage: React.FC = () => {
  const { user, workspaceMode, activeOrganizationId, billingOverview, agents, settings, navigate } = useNexus();
  const isFr = settings.language === 'fr';

  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [filterAgentId, setFilterAgentId] = useState('ALL');
  const [selectedScopes, setSelectedScopes] = useState<ApiKeyScope[]>([
    'agents:read',
    'actions:execute',
    'approvals:read',
    'audit:read',
  ]);
  const [rateLimit, setRateLimit] = useState('120');
  const [expiresInDays, setExpiresInDays] = useState('90');
  const [plaintextKey, setPlaintextKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const availableAgents =
    billingOverview?.agents && billingOverview.agents.length > 0
      ? billingOverview.agents.map((a) => ({ id: a.id, name: a.name }))
      : agents.map((a) => ({ id: a.id, name: a.name }));

  const loadKeys = useCallback(async () => {
    setLoading(true);
    const query =
      filterAgentId && filterAgentId !== 'ALL'
        ? `/api/api-keys?agentId=${encodeURIComponent(filterAgentId)}`
        : '/api/api-keys';
    const res = await apiRequest<{ apiKeys?: ApiKeyRecord[] }>(query, {
      method: 'GET',
      lang: settings.language,
    });
    setLoading(false);
    if (res.ok && res.data?.apiKeys) {
      setApiKeys(res.data.apiKeys);
    }
  }, [settings.language, filterAgentId]);

  useEffect(() => {
    if (user && workspaceMode === 'account') {
      void loadKeys();
    }
  }, [user, workspaceMode, loadKeys]);

  const toggleScope = (scope: ApiKeyScope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setPlaintextKey(null);
    const res = await apiRequest<{ apiKey?: ApiKeyRecord; plaintextKey?: string }>('/api/api-keys', {
      method: 'POST',
      body: JSON.stringify({
        organizationId: activeOrganizationId,
        agentId: selectedAgentId || null,
        name,
        scopes: selectedScopes,
        rateLimitPerMin: Number(rateLimit) || 120,
        expiresInDays: expiresInDays ? Number(expiresInDays) : undefined,
      }),
      lang: settings.language,
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Création de clé API impossible.' });
      return;
    }
    setName('');
    setPlaintextKey(res.data?.plaintextKey ?? null);
    await loadKeys();
    setFeedback({
      type: 'ok',
      text: isFr ? 'Clé API générée. Copiez-la immédiatement.' : 'API key created. Copy it now.',
    });
  };

  const handleRevoke = async (keyId: string) => {
    setFeedback(null);
    const res = await apiRequest(`/api/api-keys/${encodeURIComponent(keyId)}`, {
      method: 'DELETE',
      lang: settings.language,
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Révocation impossible.' });
      return;
    }
    await loadKeys();
    setFeedback({ type: 'ok', text: isFr ? 'Clé API révoquée.' : 'API key revoked.' });
  };

  const originHint = typeof window !== 'undefined' ? window.location.origin : 'https://votre-domaine.workers.dev';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isFr ? 'Plateforme API v1 & Clés d’accès' : 'Public API v1 & Scoped Access Keys'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isFr
              ? 'Intégrez vos propres agents IA et workflows SaaS via les endpoints REST `/api/v1/*` authentifiés par clé SHA-256 à scopes stricts.'
              : 'Connect external AI agents and SaaS backends via `/api/v1/*` endpoints authenticated by scoped SHA-256 API keys.'}
          </p>
        </div>

        {user && workspaceMode === 'account' && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadKeys()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
          </button>
        )}
      </div>

      {(!user || workspaceMode !== 'account') && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {isFr
                ? 'Connectez-vous à votre compte personnel pour créer et révoquer vos clés API v1.'
                : 'Sign in to your personal account to issue and revoke API v1 keys.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('account')}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap self-start"
          >
            {isFr ? 'Connexion / Compte' : 'Sign In / Account'}
          </button>
        </div>
      )}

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

      {plaintextKey && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 space-y-2 text-xs text-amber-900 dark:text-amber-200">
          <div className="font-semibold">
            {isFr
              ? 'Clé API en clair (affichée une seule fois — seul son hachage SHA-256 est conservé côté serveur) :'
              : 'Plaintext API Key (shown once — only its SHA-256 hash is stored server-side):'}
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 font-mono bg-white/80 dark:bg-[#070D1A] px-3 py-2 rounded border border-amber-500/30 select-all">
              {plaintextKey}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(plaintextKey);
              }}
              className="rounded border border-amber-500/40 px-2.5 py-2 hover:bg-amber-500/20"
              aria-label="Copy API key"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {user && workspaceMode === 'account' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateKey}
            className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4 self-start"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <span>{isFr ? 'Générer une clé API v1' : 'Generate API v1 Key'}</span>
            </h2>

            <div>
              <label
                htmlFor="apikey-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {isFr ? 'Nom de l’application / agent' : 'Application / Key Name'}
              </label>
              <input
                id="apikey-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex. Backend Trésorerie Production"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="apikey-agent-bind"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                {isFr ? 'Lier à un agent IA (optionnel)' : 'Link to AI Agent (optional)'}
              </label>
              <select
                id="apikey-agent-bind"
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="">
                  {isFr ? 'Clé générale (tous les agents de l’espace)' : 'Workspace-wide key (all agents)'}
                </option>
                {availableAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {isFr ? 'Permissions (Scopes)' : 'Permissions (Scopes)'}
              </div>
              {ALL_SCOPES.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={selectedScopes.includes(s.id)}
                    onChange={() => toggleScope(s.id)}
                    className="rounded border-slate-400"
                  />
                  <span>{isFr ? s.fr : s.en}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Limite req / min' : 'Rate Limit / min'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={rateLimit}
                  onChange={(e) => setRateLimit(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Expiration (jours)' : 'Expires (days)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={selectedScopes.length === 0}
              className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {isFr ? 'Créer la clé API' : 'Create API Key'}
            </button>
          </form>

          <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-blue-500" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {isFr ? `Clés actives et révoquées (${apiKeys.length})` : `Issued API Keys (${apiKeys.length})`}
                </h2>
              </div>

              <select
                aria-label={isFr ? 'Filtrer par agent' : 'Filter by agent'}
                value={filterAgentId}
                onChange={(e) => setFilterAgentId(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">{isFr ? 'Tous les agents' : 'All agents'}</option>
                {availableAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            {apiKeys.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucune clé API générée.' : 'No API keys issued yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {apiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">{k.name}</span>
                        <span className="ms-2 font-mono text-xs text-blue-600 dark:text-blue-400">
                          {k.keyPrefix}••••••••
                        </span>
                      </div>
                      <span
                        className={`font-mono text-xs font-semibold ${
                          k.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {k.status}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Scopes: {k.scopes.join(', ')} · {k.rateLimitPerMin}/min
                      {(k.agentName || k.agentId) ? ` · Agent: ${k.agentName || k.agentId}` : ''}
                      {k.lastUsedAt
                        ? ` · ${isFr ? 'Utilisée' : 'Used'}: ${formatDateWithLocale(k.lastUsedAt, {
                            language: settings.language,
                            timezone: settings.timezone,
                            dateFormat: settings.dateFormat,
                            includeTime: true,
                          })}`
                        : ''}
                    </div>
                    {k.status === 'active' && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => void handleRevoke(k.id)}
                          className="inline-flex items-center gap-1 rounded border border-rose-500/40 px-2.5 py-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isFr ? 'Révoquer immédiatement' : 'Revoke Immediately'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* API v1 Reference */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-blue-500" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {isFr ? 'Référence rapide API v1 (/api/v1/*)' : 'API v1 Quick Reference (/api/v1/*)'}
          </h2>
        </div>

        <pre className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-100 leading-relaxed">
{`# 1. Vérifier votre clé API et organisation
curl -s ${originHint}/api/v1/health \\
  -H "X-Nexus-Api-Key: nxk_live_VOTRE_CLE"

# 2. Soumettre une intention d'action IA à travers les 9 étapes de gouvernance
curl -s -X POST ${originHint}/api/v1/actions \\
  -H "Content-Type: application/json" \\
  -H "X-Nexus-Api-Key: nxk_live_VOTRE_CLE" \\
  -d '{
    "agentId": "AGT-01",
    "requestedAction": "Exporter rapport conformité",
    "category": "read_reporting",
    "amount": 0,
    "description": "Audit mensuel automatisé"
  }'

# Autres endpoints :
# GET  /api/v1/agents
# GET  /api/v1/approvals
# POST /api/v1/approvals/:requestId/decision   {"decision":"approved","comment":"OK"}
# GET  /api/v1/audit-events
# GET  /api/v1/integrations`}
        </pre>
      </section>
    </div>
  );
};
