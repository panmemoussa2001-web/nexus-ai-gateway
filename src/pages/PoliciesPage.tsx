import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Check, History, Play, RotateCcw, Shield } from 'lucide-react';
import { formatMoney } from '../../shared/billing';
import {
  applySectorTemplateToPolicy,
  getSectorTemplate,
  SECTOR_GOVERNANCE_TEMPLATES,
  type SectorGovernanceTemplate,
} from '../../shared/sectorTemplates';
import { DEFAULT_POLICY } from '../data/seedData';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import {
  ActionCategory,
  AgentPermissionOverride,
  DemoAgent,
  PolicyConfig,
  PolicyVersionRecord,
  RuleId,
} from '../types/nexus';

const CONFIGURABLE_CATEGORIES: ActionCategory[] = [
  'read_reporting',
  'system_monitoring',
  'external_communication',
  'financial_transaction',
  'data_deletion',
  'confidential_access',
];

type CategoryMode = 'allow' | 'approval' | 'block' | 'unmapped';

function getCategoryMode(policy: PolicyConfig, cat: ActionCategory): CategoryMode {
  if (policy.prohibitedCategories.includes(cat)) return 'block';
  if (policy.approvalRequiredCategories.includes(cat)) return 'approval';
  if (policy.allowedCategories.includes(cat)) return 'allow';
  return 'unmapped';
}

export const PoliciesPage: React.FC = () => {
  const {
    user,
    agents,
    billingOverview,
    organizations,
    policy,
    workspaceMode,
    activeOrganizationId,
    settings,
    updatePolicy,
    resetDefaultPolicy,
    canPerform,
    t,
  } = useNexus();
  const isFr = settings.language === 'fr';
  const activeCurrency = settings.currency ?? 'XOF';
  const isAccount = Boolean(user && workspaceMode === 'account');
  const canEditPolicies = canPerform('canEditPolicies');
  const [draft, setDraft] = useState<PolicyConfig>(policy);
  const [amountInput, setAmountInput] = useState<string>(String(policy.maxTransactionAmount));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  const [selectedSectorId, setSelectedSectorId] = useState<string>('technology');
  const [appliedTemplateBanner, setAppliedTemplateBanner] = useState<string | null>(null);
  const [versions, setVersions] = useState<PolicyVersionRecord[]>([]);
  const [versionName, setVersionName] = useState('');
  const [versionFeedback, setVersionFeedback] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<string | null>(null);

  const availableAgents = useMemo<DemoAgent[]>(() => {
    const byId = new Map<string, DemoAgent>();
    for (const a of agents) {
      byId.set(a.id, a);
    }
    if (isAccount) {
      for (const s of billingOverview?.agents ?? []) {
        if (s.status === 'deleted' || s.status === 'pending_payment') continue;
        byId.set(s.id, {
          id: s.id,
          name: s.name,
          purpose: s.description,
          category: s.category,
          status: s.status === 'active' ? 'enabled' : 'disabled',
          createdAt: s.createdAt,
        });
      }
    }
    return Array.from(byId.values());
  }, [agents, billingOverview, isAccount]);

  const activeOrg = useMemo(
    () => organizations.find((o) => o.id === activeOrganizationId) ?? null,
    [organizations, activeOrganizationId]
  );

  useEffect(() => {
    if (activeOrg?.sector) {
      const matched = getSectorTemplate(activeOrg.sector);
      if (matched) setSelectedSectorId(matched.id);
    }
  }, [activeOrg?.sector]);

  const selectedTemplate = useMemo(
    () => getSectorTemplate(selectedSectorId) ?? SECTOR_GOVERNANCE_TEMPLATES[0],
    [selectedSectorId]
  );

  const loadVersions = useCallback(async () => {
    if (!isAccount) {
      setVersions([]);
      return;
    }
    const q = activeOrganizationId ? `?organizationId=${encodeURIComponent(activeOrganizationId)}` : '';
    const res = await apiRequest<{ versions?: PolicyVersionRecord[] }>(`/api/governance/policies${q}`, {
      method: 'GET',
      lang: settings.language,
    });
    if (res.ok && res.data?.versions) {
      setVersions(res.data.versions);
    }
  }, [isAccount, activeOrganizationId, settings.language]);

  useEffect(() => {
    setDraft(policy);
    setAmountInput(String(policy.maxTransactionAmount));
    setAmountError(null);
    void loadVersions();
  }, [policy, workspaceMode, loadVersions]);

  const handleApplySectorTemplate = (tpl: SectorGovernanceTemplate) => {
    if (!canEditPolicies) return;
    const nextDraft = applySectorTemplateToPolicy(draft, tpl);
    setDraft(nextDraft);
    setAmountInput(String(tpl.maxTransactionAmount));
    setAmountError(null);
    setSavedBanner(false);
    setVersionName(isFr ? tpl.recommendedVersionNameFr : tpl.recommendedVersionNameEn);
    setAppliedTemplateBanner(
      isFr
        ? `Modèle sectoriel « ${tpl.labelFr} » appliqué au brouillon (plafond ${formatMoney(tpl.maxTransactionAmount, activeCurrency, settings.language)}). Enregistrez ou publiez la version pour l’activer.`
        : `Sector blueprint "${tpl.labelEn}" loaded into draft (ceiling ${formatMoney(tpl.maxTransactionAmount, activeCurrency, settings.language)}). Save or publish version to activate.`
    );
  };

  const handleCategoryModeChange = (cat: ActionCategory, mode: CategoryMode) => {
    setSavedBanner(false);
    setDraft((prev) => {
      const nextProhibited = prev.prohibitedCategories.filter((c) => c !== cat);
      const nextApproval = prev.approvalRequiredCategories.filter((c) => c !== cat);
      const nextAllowed = prev.allowedCategories.filter((c) => c !== cat);

      if (mode === 'block') nextProhibited.push(cat);
      else if (mode === 'approval') nextApproval.push(cat);
      else if (mode === 'allow') nextAllowed.push(cat);

      return {
        ...prev,
        prohibitedCategories: nextProhibited,
        approvalRequiredCategories: nextApproval,
        allowedCategories: nextAllowed,
      };
    });
  };

  const handleAgentOverrideChange = (agentId: string, override: AgentPermissionOverride) => {
    setSavedBanner(false);
    setDraft((prev) => ({
      ...prev,
      agentPermissions: {
        ...prev.agentPermissions,
        [agentId]: override,
      },
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditPolicies) return;
    const parsed = Number(amountInput);
    if (amountInput.trim() === '' || Number.isNaN(parsed) || parsed < 0) {
      setAmountError(t.policies.errAmount);
      return;
    }
    setAmountError(null);
    const updated: PolicyConfig = { ...draft, maxTransactionAmount: parsed };
    setDraft(updated);
    updatePolicy(updated);
    setSavedBanner(true);
  };

  const handleReset = () => {
    if (!canEditPolicies) return;
    resetDefaultPolicy();
    setDraft({
      ...DEFAULT_POLICY,
      prohibitedCategories: [...DEFAULT_POLICY.prohibitedCategories],
      approvalRequiredCategories: [...DEFAULT_POLICY.approvalRequiredCategories],
      allowedCategories: [...DEFAULT_POLICY.allowedCategories],
      agentPermissions: { ...DEFAULT_POLICY.agentPermissions },
    });
    setAmountInput(String(DEFAULT_POLICY.maxTransactionAmount));
    setAmountError(null);
    setAppliedTemplateBanner(null);
    setSavedBanner(true);
  };

  const ruleOrder: RuleId[] = ['RULE_1', 'RULE_2', 'RULE_3', 'RULE_4', 'RULE_5'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.policies.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.policies.subtitle}
          </p>
        </div>
        <button
          type="button"
          disabled={!canEditPolicies}
          onClick={handleReset}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.policies.resetPolicy}</span>
        </button>
      </div>

      {!canEditPolicies && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200"
        >
          {t.common.permissionRestricted}
        </div>
      )}

      {/* Multi-Sector Governance Blueprints */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-violet-500" aria-hidden="true" />
              <span>
                {isFr
                  ? 'Modèles de gouvernance multi-secteurs'
                  : 'Multi-Sector Governance Blueprints'}
              </span>
              {activeOrg && (
                <span className="rounded border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-blue-600 dark:text-blue-400">
                  {activeOrg.name}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Chargez un socle de règles adapté à votre secteur (Banque, Santé, Commerce, Industrie, Éducation, Transport, Tech, Services, Organisations).'
                : 'Load a domain-calibrated baseline policy tailored to your industry sector before customizing.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={isFr ? 'Secteur d’activité' : 'Industry sector'}
              data-testid="sector-template-select"
              value={selectedSectorId}
              onChange={(e) => setSelectedSectorId(e.target.value)}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
            >
              {SECTOR_GOVERNANCE_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {isFr ? tpl.labelFr : tpl.labelEn}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!canEditPolicies}
              data-testid="apply-sector-template-btn"
              onClick={() => handleApplySectorTemplate(selectedTemplate)}
              className="rounded-md bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isFr ? 'Appliquer au brouillon' : 'Apply to Draft'}
            </button>
          </div>
        </div>

        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <span className="font-semibold text-slate-900 dark:text-white">
              {selectedTemplate.complianceFocus} :
            </span>{' '}
            {isFr ? selectedTemplate.summaryFr : selectedTemplate.summaryEn}
          </div>
          <div className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
            {isFr ? 'Plafond' : 'Ceiling'}:{' '}
            {formatMoney(selectedTemplate.maxTransactionAmount, activeCurrency, settings.language)}
          </div>
        </div>

        {appliedTemplateBanner && (
          <div
            role="status"
            data-testid="sector-template-banner"
            className="rounded-md border border-violet-500/40 bg-violet-500/10 px-3.5 py-2 text-xs text-violet-800 dark:text-violet-200"
          >
            {appliedTemplateBanner}
          </div>
        )}
      </section>

      <form onSubmit={handleSave} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-6">
          {/* Max Simulated Amount */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-3">
            <label
              htmlFor="max-transaction-amount"
              className="block font-display text-base font-semibold text-slate-900 dark:text-white"
            >
              {t.policies.maxAmountLabel} (FCFA)
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.policies.maxAmountHelp}
            </p>
            <div className="max-w-xs space-y-1.5">
              <input
                id="max-transaction-amount"
                type="number"
                min="0"
                step="100"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setAmountError(null);
                  setSavedBanner(false);
                }}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {!amountError && Number.isFinite(Number(amountInput)) && amountInput.trim() !== '' && (
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {formatMoney(Number(amountInput), activeCurrency, settings.language)}
                </div>
              )}
              {amountError && (
                <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                  {amountError}
                </p>
              )}
            </div>
          </section>

          {/* Category Matrix */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.policies.categoryMatrixTitle}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t.policies.categoryMatrixHelp}
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {CONFIGURABLE_CATEGORIES.map((cat) => {
                const mode = getCategoryMode(draft, cat);
                return (
                  <div
                    key={cat}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {t.categories[cat]}
                      </div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {cat}
                      </div>
                    </div>

                    <select
                      aria-label={`Policy for ${t.categories[cat]}`}
                      disabled={!canEditPolicies}
                      value={mode}
                      onChange={(e) => handleCategoryModeChange(cat, e.target.value as CategoryMode)}
                      className="w-full sm:w-auto rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                    >
                      <option value="allow">{t.policies.modeAllow}</option>
                      <option value="approval">{t.policies.modeApproval}</option>
                      <option value="block">{t.policies.modeBlock}</option>
                      <option value="unmapped">{t.policies.modeUnmapped}</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Agent-Specific Permissions */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.policies.agentOverridesTitle}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t.policies.agentOverridesHelp}
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {availableAgents.map((agent) => {
                const currentOverride = draft.agentPermissions[agent.id] ?? 'inherit';
                return (
                  <div
                    key={agent.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {agent.name}
                      </div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {agent.id} · {agent.category}
                      </div>
                    </div>

                    <select
                      aria-label={`Override for ${agent.name}`}
                      disabled={!canEditPolicies}
                      value={currentOverride}
                      onChange={(e) =>
                        handleAgentOverrideChange(
                          agent.id,
                          e.target.value as AgentPermissionOverride
                        )
                      }
                      className="w-full sm:w-auto rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                    >
                      <option value="inherit">{t.policies.overrideInherit}</option>
                      <option value="require_approval">{t.policies.overrideApproval}</option>
                      <option value="read_only">{t.policies.overrideReadOnly}</option>
                      <option value="blocked">{t.policies.overrideBlocked}</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={!canEditPolicies}
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.policies.savePolicy}</span>
            </button>
            {savedBanner && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{t.common.saved}</span>
              </span>
            )}
          </div>
        </div>

        {/* Fixed Evaluation Order Reference */}
        <aside className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 self-start space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.policies.evalOrderTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.policies.orderNotice}
            </p>
          </div>

          <div className="space-y-3">
            {ruleOrder.map((ruleId) => {
              const info = t.rules[ruleId];
              return (
                <div
                  key={ruleId}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3.5 space-y-1"
                >
                  <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    {info.title}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {info.summary}
                  </p>
                </div>
              );
            })}
          </div>
        </aside>
      </form>

      {/* Enterprise Policy Versioning & Dry-Run (Account Mode) */}
      {isAccount && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isFr
                  ? `Versions de politiques serveur & Test Dry-Run (${versions.length})`
                  : `Server Policy Versions & Dry-Run (${versions.length})`}
              </h2>
            </div>

            <button
              type="button"
              onClick={async () => {
                setDryRunResult(null);
                const parsed = Number(amountInput) || draft.maxTransactionAmount;
                const probeAmount = Math.max(parsed + 500, 2500);
                const res = await apiRequest<{
                  evaluation?: { decision: string; riskLevel: string; triggeredRule: string };
                }>('/api/governance/policies/dry-run', {
                  method: 'POST',
                  body: JSON.stringify({
                    agentId: availableAgents[0]?.id ?? 'AGT-DRYRUN',
                    requestedAction: 'Virement fournisseur test (dry-run)',
                    category: 'financial_transaction',
                    amount: probeAmount,
                    description: 'Test dry-run de dépassement de plafond avant activation.',
                    draftPolicy: { ...draft, maxTransactionAmount: parsed },
                  }),
                  lang: settings.language,
                });
                if (res.ok && res.data?.evaluation) {
                  setDryRunResult(
                    `Dry-Run (${formatMoney(probeAmount, activeCurrency, settings.language)}) -> ${res.data.evaluation.decision} (${res.data.evaluation.triggeredRule}, ${isFr ? 'risque' : 'risk'} ${res.data.evaluation.riskLevel})`
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isFr ? 'Tester brouillon (Dry-Run)' : 'Dry-Run Draft Policy'}</span>
            </button>
          </div>

          {dryRunResult && (
            <div className="rounded border border-blue-500/30 bg-blue-500/10 px-3 py-2 font-mono text-xs text-blue-800 dark:text-blue-200">
              {dryRunResult}
            </div>
          )}

          {versionFeedback && (
            <div className="rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {versionFeedback}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              placeholder={
                isFr ? 'Nom de version (ex. Politique Q4 Stricte)' : 'Version label (e.g. Strict Q4 Policy)'
              }
              className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={!canEditPolicies}
              onClick={async () => {
                setVersionFeedback(null);
                const parsed = Number(amountInput) || draft.maxTransactionAmount;
                const res = await apiRequest<{ version?: PolicyVersionRecord }>('/api/governance/policies', {
                  method: 'POST',
                  body: JSON.stringify({
                    organizationId: activeOrganizationId,
                    name: versionName || `Version ${new Date().toISOString().slice(0, 10)}`,
                    policy: { ...draft, maxTransactionAmount: parsed },
                    activate: true,
                  }),
                  lang: settings.language,
                });
                if (res.ok && res.data?.version) {
                  setVersionName('');
                  setVersionFeedback(
                    isFr
                      ? `Version v${res.data.version.versionNumber} créée et activée.`
                      : `Version v${res.data.version.versionNumber} created and activated.`
                  );
                  await loadVersions();
                }
              }}
              className="rounded-md bg-slate-900 dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {isFr ? 'Publier nouvelle version active' : 'Publish Active Version'}
            </button>
          </div>

          {versions.length > 0 && (
            <div className="space-y-2">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      v{v.versionNumber}
                    </span>{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">{v.name}</span>
                    <span className="ms-2 font-mono text-slate-500">
                      ({isFr ? 'plafond' : 'max'}{' '}
                      {formatMoney(v.maxTransactionAmount, activeCurrency, settings.language)} · {v.status})
                    </span>
                  </div>
                  {v.status !== 'active' && (
                    <button
                      type="button"
                      disabled={!canEditPolicies}
                      onClick={async () => {
                        await apiRequest(`/api/governance/policies/${encodeURIComponent(v.id)}/activate`, {
                          method: 'POST',
                          lang: settings.language,
                        });
                        await loadVersions();
                      }}
                      className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {isFr ? 'Restaurer' : 'Rollback / Activate'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
