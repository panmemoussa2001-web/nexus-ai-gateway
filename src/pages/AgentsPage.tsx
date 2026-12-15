import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Pencil,
  Plus,
  Power,
  Trash2,
  X,
} from 'lucide-react';
import {
  calculateExtraAgentQuote,
  formatFcfa,
  formatMoney,
  type ExtraAgentQuote,
} from '../../shared/billing';
import { isTrustedProviderCheckoutUrl } from '../../shared/paymentProviders';
import { formatDateWithLocale } from '../../shared/i18n';
import { apiRequest } from '../lib/apiClient';
import { DecisionBadge } from '../components/DecisionBadge';
import {
  formatPaymentMethodLabel,
  formatProviderLabel,
  getDefaultSelectedMethod,
  PaymentMethodSelector,
} from '../components/PaymentMethodSelector';
import { WaveConfigBanner } from '../components/WaveConfigBanner';
import { useNexus } from '../state/NexusContext';
import {
  AgentCategory,
  AgentPermissionOverride,
  ApiKeyRecord,
  DemoAgent,
  PaymentMethodCode,
  SaasClientAgent,
} from '../types/nexus';

const AGENT_CATEGORIES: AgentCategory[] = [
  'Finance',
  'Operations',
  'Customer Support',
  'Security & Compliance',
  'Analytics',
];

export const AgentsPage: React.FC = () => {
  const {
    user,
    workspaceMode,
    activeOrganizationId,
    billingOverview,
    publicMultiProviderReadiness,
    agents,
    auditLogs,
    settings,
    registerAgent,
    toggleAgentStatus,
    createSaasAgent,
    updateSaasAgent,
    deleteSaasAgent,
    startWaveCheckout,
    canPerform,
    navigate,
    t,
  } = useNexus();

  const isFr = settings.language === 'fr';
  const activeCurrency = settings.currency ?? 'XOF';
  const formatPrice = (fcfa: number) => formatMoney(fcfa, activeCurrency, settings.language);
  const formatCanonicalRef = (fcfa: number) =>
    activeCurrency !== 'XOF' ? ` (${formatFcfa(fcfa, settings.language)})` : '';
  const isAccountMode = workspaceMode === 'account' && Boolean(user);
  const canManageAgents = canPerform('canManageAgents');
  const multiReadiness = billingOverview?.multiProviderReadiness ?? publicMultiProviderReadiness;

  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodCode>(() =>
    getDefaultSelectedMethod(multiReadiness)
  );
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [category, setCategory] = useState<AgentCategory>('Operations');
  const [ruleOverride, setRuleOverride] = useState<AgentPermissionOverride>('inherit');
  const [ruleNote, setRuleNote] = useState('');
  const [errors, setErrors] = useState<{ name?: string; purpose?: string }>({});

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverErrorCode, setServerErrorCode] = useState<string | null>(null);
  const [pendingQuote, setPendingQuote] = useState<{
    quote: ExtraAgentQuote;
    draft: {
      name: string;
      description: string;
      category: AgentCategory;
      rules: { override: AgentPermissionOverride; note: string };
    };
  } | null>(null);
  const [checkoutInfo, setCheckoutInfo] = useState<{
    message: string;
    checkoutUrl?: string | null;
    orderReference?: string;
    waveConfigured: boolean;
  } | null>(null);

  const selectedMethodInfo = multiReadiness?.methods.find((m) => m.method === selectedMethod);
  const isSelectedMethodEnabled = Boolean(selectedMethodInfo?.enabled);

  useEffect(() => {
    if (multiReadiness && !isSelectedMethodEnabled && multiReadiness.anyConfigured) {
      setSelectedMethod(getDefaultSelectedMethod(multiReadiness));
    }
  }, [multiReadiness, isSelectedMethodEnabled]);

  const [editingAgent, setEditingAgent] = useState<SaasClientAgent | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState<AgentCategory>('Operations');
  const [editRuleOverride, setEditRuleOverride] = useState<AgentPermissionOverride>('inherit');
  const [editRuleNote, setEditRuleNote] = useState('');

  const [selectedAgent, setSelectedAgent] = useState<{ id: string; name: string } | null>(null);
  const [confirmDeleteAgentId, setConfirmDeleteAgentId] = useState<string | null>(null);
  const [keyPanelAgentId, setKeyPanelAgentId] = useState<string | null>(null);
  const [agentApiKeys, setAgentApiKeys] = useState<ApiKeyRecord[]>([]);
  const [agentKeysLoading, setAgentKeysLoading] = useState(false);
  const [newAgentKeyName, setNewAgentKeyName] = useState('');
  const [newAgentPlaintextKey, setNewAgentPlaintextKey] = useState<string | null>(null);
  const [agentKeyFeedback, setAgentKeyFeedback] = useState<string | null>(null);

  const loadAgentKeys = useCallback(
    async (agentId: string) => {
      setAgentKeysLoading(true);
      const res = await apiRequest<{ apiKeys?: ApiKeyRecord[] }>(
        `/api/api-keys?agentId=${encodeURIComponent(agentId)}`,
        { method: 'GET', lang: settings.language }
      );
      setAgentKeysLoading(false);
      if (res.ok && res.data?.apiKeys) {
        setAgentApiKeys(res.data.apiKeys);
      }
    },
    [settings.language]
  );

  const handleToggleKeyPanel = (agent: SaasClientAgent) => {
    if (keyPanelAgentId === agent.id) {
      setKeyPanelAgentId(null);
      setNewAgentPlaintextKey(null);
      setAgentKeyFeedback(null);
      return;
    }
    setKeyPanelAgentId(agent.id);
    setNewAgentKeyName(`${agent.name} — API`);
    setNewAgentPlaintextKey(null);
    setAgentKeyFeedback(null);
    void loadAgentKeys(agent.id);
  };

  const handleCreateAgentKey = async (agent: SaasClientAgent) => {
    setAgentKeyFeedback(null);
    setNewAgentPlaintextKey(null);
    const res = await apiRequest<{ apiKey?: ApiKeyRecord; plaintextKey?: string }>('/api/api-keys', {
      method: 'POST',
      body: JSON.stringify({
        organizationId: activeOrganizationId,
        agentId: agent.id,
        name: newAgentKeyName.trim() || `${agent.name} — API`,
        scopes: ['agents:read', 'actions:execute', 'approvals:read', 'audit:read'],
        rateLimitPerMin: 120,
        expiresInDays: 90,
      }),
      lang: settings.language,
    });
    if (!res.ok) {
      setAgentKeyFeedback(res.error ?? (isFr ? 'Création impossible.' : 'Failed to create key.'));
      return;
    }
    setNewAgentPlaintextKey(res.data?.plaintextKey ?? null);
    await loadAgentKeys(agent.id);
  };

  const handleRevokeAgentKey = async (agentId: string, keyId: string) => {
    setAgentKeyFeedback(null);
    const res = await apiRequest(`/api/api-keys/${encodeURIComponent(keyId)}`, {
      method: 'DELETE',
      lang: settings.language,
    });
    if (!res.ok) {
      setAgentKeyFeedback(res.error ?? (isFr ? 'Révocation impossible.' : 'Failed to revoke key.'));
      return;
    }
    await loadAgentKeys(agentId);
  };

  const saasAgents = billingOverview?.agents ?? [];
  const activeSubscription =
    billingOverview?.subscription?.status === 'active' ? billingOverview.subscription : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAgents) return;
    setServerError(null);
    setServerErrorCode(null);
    setCheckoutInfo(null);

    const nextErrors: { name?: string; purpose?: string } = {};
    if (name.trim().length < 3) {
      nextErrors.name = t.agents.errName;
    }
    if (purpose.trim().length < 10) {
      nextErrors.purpose = t.agents.errPurpose;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!isAccountMode) {
      registerAgent({ name, purpose, category });
      setName('');
      setPurpose('');
      setErrors({});
      return;
    }

    setSubmitting(true);
    const res = await createSaasAgent({
      name,
      description: purpose,
      category,
      rules: { override: ruleOverride, note: ruleNote },
    });
    setSubmitting(false);

    if (!res.ok) {
      if (res.code === 'AGENT_LIMIT_REACHED') {
        const planForQuote = billingOverview?.plan ?? 'STARTER';
        const fallbackQuote = calculateExtraAgentQuote(
          planForQuote,
          activeSubscription?.extraAgentsQuota ?? 0,
          1
        );
        setPendingQuote({
          quote: res.quote ?? fallbackQuote,
          draft: {
            name: name.trim(),
            description: purpose.trim(),
            category,
            rules: { override: ruleOverride, note: ruleNote },
          },
        });
      }
      setServerErrorCode(res.code ?? null);
      setServerError(res.error ?? 'Impossible de créer cet agent.');
      return;
    }

    setPendingQuote(null);
    setName('');
    setPurpose('');
    setRuleOverride('inherit');
    setRuleNote('');
    setErrors({});
  };

  const handleConfirmExtraAgentCheckout = async () => {
    if (!pendingQuote) return;
    setSubmitting(true);
    setServerError(null);
    const res = await startWaveCheckout({
      kind: 'extra_agent',
      planCode: pendingQuote.quote.planCode,
      paymentMethod: selectedMethod,
      extraAgentsCount: 1,
      agentDraft: pendingQuote.draft,
    });
    setSubmitting(false);

    if (!res.ok || !res.payment) {
      setServerError(res.error ?? 'Impossible de créer la commande de paiement.');
      return;
    }

    setPendingQuote(null);
    setName('');
    setPurpose('');
    setRuleOverride('inherit');
    setRuleNote('');

    const hasCheckoutLink = Boolean(
      res.payment.checkoutUrl && isTrustedProviderCheckoutUrl(res.payment.checkoutUrl)
    );
    setCheckoutInfo({
      waveConfigured: hasCheckoutLink,
      checkoutUrl: res.payment.checkoutUrl,
      orderReference: res.payment.orderReference,
      message: hasCheckoutLink
        ? isFr
          ? `Commande ${formatPaymentMethodLabel(res.payment.paymentMethod)} via ${formatProviderLabel(res.payment.provider)} créée (${res.payment.orderReference}) pour +${formatPrice(res.payment.amountFcfa)}${formatCanonicalRef(res.payment.amountFcfa)}. L’agent s’activera automatiquement après confirmation vérifiée.`
          : `${formatPaymentMethodLabel(res.payment.paymentMethod)} order via ${formatProviderLabel(res.payment.provider)} created (${res.payment.orderReference}) for +${formatPrice(res.payment.amountFcfa)}${formatCanonicalRef(res.payment.amountFcfa)}. Agent activates upon verified confirmation.`
        : res.configMessage || t.saas.waveConfigNeededBody,
    });
  };

  const openEditModal = (agent: SaasClientAgent) => {
    setEditingAgent(agent);
    setEditName(agent.name);
    setEditDesc(agent.description);
    setEditCategory(agent.category);
    setEditRuleOverride(agent.rules.override);
    setEditRuleNote(agent.rules.note || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgent) return;
    setSubmitting(true);
    const res = await updateSaasAgent(editingAgent.id, {
      name: editName,
      description: editDesc,
      category: editCategory,
      rules: { override: editRuleOverride, note: editRuleNote },
    });
    setSubmitting(false);
    if (!res.ok) {
      setServerError(res.error ?? 'Impossible de modifier l’agent.');
      return;
    }
    setEditingAgent(null);
  };

  const agentLogs = selectedAgent
    ? auditLogs.filter((log) => log.agentId === selectedAgent.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.agents.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.agents.subtitle}
          </p>
        </div>

        {isAccountMode && billingOverview && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-mono text-slate-600 dark:text-slate-300">
              {billingOverview.subscription
                ? `${billingOverview.subscription.planCode} · ${billingOverview.activeAgentsCount}/${billingOverview.totalAllowedAgents} ${t.nav.agents}`
                : t.saas.noSubscriptionTitle}
            </span>
            <button
              type="button"
              onClick={() => navigate('subscriptions')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.nav.subscriptions}
            </button>
          </div>
        )}
      </div>

      {!canManageAgents && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200"
        >
          {t.common.permissionRestricted}
        </div>
      )}

      {isAccountMode && !activeSubscription && (
        <div
          role="status"
          className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {billingOverview?.subscription?.status === 'expired'
                ? t.saas.expiredSuspendedWarning
                : t.saas.noSubscriptionTitle}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {t.saas.noSubscriptionBody}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('subscriptions')}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.nav.subscriptions}</span>
          </button>
        </div>
      )}

      {checkoutInfo && (
        <div className="space-y-3">
          {!checkoutInfo.waveConfigured && (
            <WaveConfigBanner
              readiness={billingOverview?.waveReadiness}
              multiReadiness={multiReadiness}
              compact
            />
          )}
          <div className="rounded-lg border border-blue-500/40 bg-white dark:bg-[#0E1729] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm">
            <span className="text-slate-700 dark:text-slate-200">{checkoutInfo.message}</span>
            {checkoutInfo.waveConfigured &&
              checkoutInfo.checkoutUrl &&
              isTrustedProviderCheckoutUrl(checkoutInfo.checkoutUrl) && (
                <a
                  href={checkoutInfo.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  <span>{t.saas.wavePayBtn}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
          </div>
        </div>
      )}

      {pendingQuote && (
        <section
          aria-label={t.saas.quotaLimitTitle}
          data-testid="extra-agent-confirmation-card"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-5 space-y-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.saas.quotaLimitTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                {serverError}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-md border border-amber-500/30 bg-white/80 dark:bg-[#070D1A]/80 p-3.5 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Tarif actuel' : 'Current monthly rate'}
              </div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatPrice(pendingQuote.quote.currentMonthlyFcfa)}
                {activeCurrency !== 'XOF' && (
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    {formatFcfa(pendingQuote.quote.currentMonthlyFcfa, settings.language)}
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Supplément agent IA' : 'Extra AI agent charge'}
              </div>
              <div className="mt-0.5 font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                +{formatPrice(pendingQuote.quote.immediateChargeFcfa)}
                {activeCurrency !== 'XOF' && (
                  <span className="block text-[10px] font-normal text-amber-600/80 dark:text-amber-300/80">
                    +{formatFcfa(pendingQuote.quote.immediateChargeFcfa, settings.language)}
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Nouveau tarif mensuel' : 'New monthly total'}
              </div>
              <div className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                {formatPrice(pendingQuote.quote.nextMonthlyFcfa)}
                {activeCurrency !== 'XOF' && (
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    {formatFcfa(pendingQuote.quote.nextMonthlyFcfa, settings.language)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <PaymentMethodSelector
            compact
            readiness={multiReadiness}
            selectedMethod={selectedMethod}
            onSelectMethod={setSelectedMethod}
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={submitting || !isSelectedMethodEnabled}
              onClick={() => {
                void handleConfirmExtraAgentCheckout();
              }}
              data-testid="confirm-extra-agent-wave-btn"
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSelectedMethodEnabled
                ? `${t.saas.confirmExtraAgentBtn} · ${formatPaymentMethodLabel(selectedMethod)} (+${formatPrice(pendingQuote.quote.immediateChargeFcfa)}${formatCanonicalRef(pendingQuote.quote.immediateChargeFcfa)})`
                : isFr
                  ? 'Moyen de paiement non activé'
                  : 'Payment method disabled'}
            </button>
            <button
              type="button"
              onClick={() => setPendingQuote(null)}
              className="rounded-md border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.common.cancel}
            </button>
          </div>
        </section>
      )}

      {serverError && !pendingQuote && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          <span>{serverError}</span>
          {(serverErrorCode === 'SUBSCRIPTION_REQUIRED' || serverErrorCode === 'SUBSCRIPTION_EXPIRED') && (
            <button
              type="button"
              onClick={() => navigate('subscriptions')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap self-start sm:self-auto"
            >
              {t.nav.subscriptions}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Registration Form */}
        <section className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 self-start">
          <div className="flex items-center gap-2 mb-4">
            <Bot className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.agents.registerTitle}
            </h2>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="agent-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t.agents.nameLabel}
              </label>
              <input
                id="agent-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder={t.agents.namePlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {errors.name && (
                <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {errors.name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="agent-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t.agents.categoryLabel}
              </label>
              <select
                id="agent-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AgentCategory)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {AGENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="agent-purpose"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t.agents.purposeLabel}
              </label>
              <textarea
                id="agent-purpose"
                rows={3}
                value={purpose}
                onChange={(e) => {
                  setPurpose(e.target.value);
                  if (errors.purpose) setErrors((prev) => ({ ...prev, purpose: undefined }));
                }}
                placeholder={t.agents.purposePlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {errors.purpose && (
                <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {errors.purpose}
                </p>
              )}
            </div>

            {isAccountMode && (
              <>
                <div>
                  <label
                    htmlFor="agent-rule-override"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {isFr ? 'Règle de contrôle par défaut' : 'Default Policy Override'}
                  </label>
                  <select
                    id="agent-rule-override"
                    value={ruleOverride}
                    onChange={(e) => setRuleOverride(e.target.value as AgentPermissionOverride)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="inherit">{t.policies.overrideInherit}</option>
                    <option value="require_approval">{t.policies.overrideApproval}</option>
                    <option value="read_only">{t.policies.overrideReadOnly}</option>
                    <option value="blocked">{t.policies.overrideBlocked}</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="agent-rule-note"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {isFr ? 'Consigne interne (optionnel)' : 'Rule Note (optional)'}
                  </label>
                  <input
                    id="agent-rule-note"
                    type="text"
                    value={ruleNote}
                    onChange={(e) => setRuleNote(e.target.value)}
                    placeholder={isFr ? 'ex. Validation humaine > 500 000 FCFA' : 'e.g., Require human sign-off'}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={!canManageAgents || submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.agents.registerBtn}</span>
            </button>
          </form>
        </section>

        {/* Registered Agents Registry */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.agents.registryTitle} ({isAccountMode ? saasAgents.length : agents.length})
            </h2>
          </div>

          {isAccountMode && saasAgents.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 text-sm text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Aucun agent IA commercial enregistré sur votre compte pour le moment.'
                : 'No SaaS AI agents registered on your account yet.'}
            </div>
          ) : isAccountMode ? (
            <div className="space-y-3">
              {saasAgents.map((agent) => {
                const isActive = agent.status === 'active';
                const isPendingPay = agent.status === 'pending_payment';
                const actionCount = auditLogs.filter(
                  (l) => l.agentId === agent.id && l.eventType === 'simulation'
                ).length;

                return (
                  <div
                    key={agent.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-medium text-blue-600 dark:text-blue-400">
                            {agent.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{agent.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {agent.billingState === 'included'
                              ? t.saas.includedTag
                              : agent.billingState === 'paid_extra'
                                ? t.saas.extraTag
                                : agent.billingState === 'pending_payment'
                                  ? t.saas.pendingPaymentTag
                                  : t.saas.suspendedUnpaidTag}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              isActive
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : isPendingPay
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isActive
                              ? t.common.enabled
                              : isPendingPay
                                ? t.common.pending
                                : t.common.disabled}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                          {agent.name}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {agent.description}
                        </p>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {isFr ? 'Règle' : 'Rule'}: <span className="font-mono">{agent.rules.override}</span>
                          {agent.rules.note ? ` · ${agent.rules.note}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!isPendingPay && (
                          <button
                            type="button"
                            disabled={!canManageAgents}
                            onClick={() => {
                              void updateSaasAgent(agent.id, {
                                status: isActive ? 'suspended' : 'active',
                              }).then((res) => {
                                if (!res.ok) setServerError(res.error ?? null);
                              });
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Power className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{isActive ? t.agents.toggleDisable : t.agents.toggleEnable}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canManageAgents}
                          onClick={() => openEditModal(agent)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{t.saas.editAgentBtn}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleKeyPanel(agent)}
                          aria-label={`${isFr ? 'Clé API' : 'API Key'} ${agent.name}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-500/20"
                        >
                          <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{isFr ? 'Clé API' : 'API Key'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedAgent({ id: agent.id, name: agent.name })}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Activity className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
                          <span>
                            {t.agents.viewActivity} ({actionCount})
                          </span>
                        </button>
                        {confirmDeleteAgentId === agent.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!canManageAgents}
                              onClick={() => {
                                setConfirmDeleteAgentId(null);
                                void deleteSaasAgent(agent.id).then((res) => {
                                  if (!res.ok) setServerError(res.error ?? null);
                                });
                              }}
                              className="rounded-md bg-rose-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                            >
                              {isFr ? 'Confirmer' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAgentId(null)}
                              className="rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              {t.common.cancel}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canManageAgents}
                            onClick={() => setConfirmDeleteAgentId(agent.id)}
                            aria-label={`${t.saas.deleteAgentBtn} ${agent.name}`}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 px-2.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {keyPanelAgentId === agent.id && (
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3 text-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            <KeyRound className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
                            <span>
                              {isFr
                                ? `Clés API dédiées à ${agent.name}`
                                : `API Keys scoped to ${agent.name}`}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate('api')}
                            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline self-start sm:self-auto"
                          >
                            {isFr ? 'Console API avancée' : 'Advanced API Console'}
                          </button>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={newAgentKeyName}
                            onChange={(e) => setNewAgentKeyName(e.target.value)}
                            placeholder={isFr ? 'Libellé de la clé API' : 'API key label'}
                            aria-label={isFr ? 'Libellé de la clé API' : 'API key label'}
                            className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={agentKeysLoading}
                            onClick={() => void handleCreateAgentKey(agent)}
                            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
                          >
                            {isFr ? 'Générer une clé pour cet agent' : 'Issue Key for Agent'}
                          </button>
                        </div>

                        {agentKeyFeedback && (
                          <p role="alert" className="text-rose-600 dark:text-rose-400">
                            {agentKeyFeedback}
                          </p>
                        )}

                        {newAgentPlaintextKey && (
                          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5 text-amber-900 dark:text-amber-200">
                            <div className="font-semibold">
                              {isFr
                                ? 'Clé générée (copiez-la maintenant — affichage unique) :'
                                : 'Generated Key (copy now — shown once):'}
                            </div>
                            <div className="flex items-center gap-2">
                              <code className="flex-1 font-mono bg-white/80 dark:bg-[#070D1A] px-2.5 py-1.5 rounded border border-amber-500/30 select-all">
                                {newAgentPlaintextKey}
                              </code>
                              <button
                                type="button"
                                onClick={() => void navigator.clipboard?.writeText(newAgentPlaintextKey)}
                                className="rounded border border-amber-500/40 px-2 py-1.5 hover:bg-amber-500/20"
                                aria-label="Copy key"
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )}

                        {agentKeysLoading ? (
                          <p className="text-slate-500 dark:text-slate-400">...</p>
                        ) : agentApiKeys.length === 0 ? (
                          <p className="text-slate-500 dark:text-slate-400">
                            {isFr
                              ? 'Aucune clé API encore liée à cet agent.'
                              : 'No API keys linked to this agent yet.'}
                          </p>
                        ) : (
                          <div className="divide-y divide-slate-200 dark:divide-slate-800">
                            {agentApiKeys.map((k) => (
                              <div key={k.id} className="py-2 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-medium text-slate-900 dark:text-white">{k.name}</span>
                                  <span className="ms-2 font-mono text-blue-600 dark:text-blue-400">
                                    {k.keyPrefix}••••
                                  </span>
                                  <span className="ms-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {k.status}
                                  </span>
                                </div>
                                {k.status === 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleRevokeAgentKey(agent.id, k.id)}
                                    className="rounded border border-rose-500/40 px-2 py-1 text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 whitespace-nowrap"
                                  >
                                    {isFr ? 'Révoquer' : 'Revoke'}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {editingAgent?.id === agent.id && (
                      <form
                        onSubmit={handleSaveEdit}
                        className="border-t border-slate-200 dark:border-slate-800 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3"
                      >
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          aria-label={t.agents.nameLabel}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as AgentCategory)}
                          aria-label={t.agents.categoryLabel}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          {AGENT_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          aria-label={t.agents.purposeLabel}
                          className="sm:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <select
                          value={editRuleOverride}
                          onChange={(e) => setEditRuleOverride(e.target.value as AgentPermissionOverride)}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="inherit">{t.policies.overrideInherit}</option>
                          <option value="require_approval">{t.policies.overrideApproval}</option>
                          <option value="read_only">{t.policies.overrideReadOnly}</option>
                          <option value="blocked">{t.policies.overrideBlocked}</option>
                        </select>
                        <input
                          type="text"
                          value={editRuleNote}
                          onChange={(e) => setEditRuleNote(e.target.value)}
                          placeholder={isFr ? 'Note de règle' : 'Rule note'}
                          className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <div className="sm:col-span-2 flex gap-2">
                          <button
                            type="submit"
                            disabled={submitting}
                            className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                          >
                            {t.common.save}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAgent(null)}
                            className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300"
                          >
                            {t.common.cancel}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          ) : agents.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 text-sm text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Aucun agent IA créé pour le moment. Utilisez le formulaire à gauche pour enregistrer votre premier agent.'
                : 'No AI agents created yet. Use the registration form on the left to create your first agent.'}
            </div>
          ) : (
            <div className="space-y-3">
              {agents.map((agent: DemoAgent) => {
                const isEnabled = agent.status === 'enabled';
                const actionCount = auditLogs.filter(
                  (l) => l.agentId === agent.id && l.eventType === 'simulation'
                ).length;

                return (
                  <div
                    key={agent.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-medium text-blue-600 dark:text-blue-400">
                            {agent.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{agent.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t.agents.created}:{' '}
                            {formatDateWithLocale(agent.createdAt, {
                              language: settings.language,
                              timezone: settings.timezone,
                              dateFormat: settings.dateFormat,
                              includeTime: false,
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              isEnabled
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isEnabled ? t.common.enabled : t.common.disabled}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                          {agent.name}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {agent.purpose}
                        </p>
                      </div>

                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={!canManageAgents}
                          onClick={() => toggleAgentStatus(agent.id)}
                          aria-label={`${isEnabled ? t.agents.toggleDisable : t.agents.toggleEnable} ${agent.name}`}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap min-h-[38px] disabled:opacity-50 disabled:cursor-not-allowed ${
                            isEnabled
                              ? 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                          }`}
                        >
                          <Power className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{isEnabled ? t.agents.toggleDisable : t.agents.toggleEnable}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedAgent({ id: agent.id, name: agent.name })}
                          aria-label={`${t.agents.viewActivity} ${agent.name}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[38px]"
                        >
                          <Activity className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
                          <span>
                            {t.agents.viewActivity} ({actionCount})
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Agent Activity Drawer / Panel */}
      {selectedAgent && (
        <section
          aria-label={`${t.agents.activityFor} ${selectedAgent.name}`}
          className="rounded-lg border border-blue-500/40 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
                {selectedAgent.id}
              </div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.agents.activityFor} {selectedAgent.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedAgent(null)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.agents.closePanel}</span>
            </button>
          </div>

          {agentLogs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.agents.noActivityForAgent}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pe-4">{t.common.requestId}</th>
                    <th className="py-2 pe-4">{t.common.action}</th>
                    <th className="py-2 pe-4">{t.common.decision}</th>
                    <th className="py-2 pe-4">{t.common.rule}</th>
                    <th className="py-2 text-end">{t.common.timestamp}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {agentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pe-4 font-mono text-xs whitespace-nowrap">
                        {log.requestId}
                      </td>
                      <td className="py-2.5 pe-4">{log.requestedAction}</td>
                      <td className="py-2.5 pe-4 whitespace-nowrap">
                        <DecisionBadge decision={log.decision} compact />
                      </td>
                      <td className="py-2.5 pe-4 text-xs text-slate-500 dark:text-slate-400">
                        {log.ruleLabel}
                      </td>
                      <td className="py-2.5 text-end font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateWithLocale(log.timestamp, {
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
      )}
    </div>
  );
};
