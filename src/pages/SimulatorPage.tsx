import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Play, ShieldCheck } from 'lucide-react';
import { formatMoney } from '../../shared/billing';
import { formatDateWithLocale } from '../../shared/i18n';
import { DecisionBadge } from '../components/DecisionBadge';
import { ACTION_CATEGORY_LIST, validateSimulationInput } from '../engine/policyEngine';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import {
  ActionCategory,
  DemoAgent,
  EvaluationResult,
  GatewayActionRecord,
  IntegrationRecord,
} from '../types/nexus';

interface DemoPreset {
  labelEn: string;
  labelFr: string;
  actionEn: string;
  actionFr: string;
  category: ActionCategory;
  amount: number;
  descriptionEn: string;
  descriptionFr: string;
}

const DEMO_PRESETS: DemoPreset[] = [
  {
    labelEn: 'Read an authorized report',
    labelFr: 'Lire un rapport autorisé',
    actionEn: 'Read an authorized report',
    actionFr: 'Lire un rapport autorisé',
    category: 'read_reporting',
    amount: 0,
    descriptionEn: 'Retrieve monthly operational governance summary for internal review.',
    descriptionFr: 'Consulter le rapport mensuel de gouvernance opérationnelle interne.',
  },
  {
    labelEn: 'Send an external email',
    labelFr: 'Envoyer un e-mail externe',
    actionEn: 'Send compliance briefing email',
    actionFr: 'Envoyer une note de conformité par e-mail',
    category: 'external_communication',
    amount: 0,
    descriptionEn: 'Send quarterly compliance briefing to registered partner contacts.',
    descriptionFr: 'Envoyer une note de conformité trimestrielle aux partenaires enregistrés.',
  },
  {
    labelEn: 'Request a payment transfer',
    labelFr: 'Demander un règlement financier',
    actionEn: 'Request supplier invoice settlement',
    actionFr: 'Demander un règlement facture fournisseur',
    category: 'financial_transaction',
    amount: 25000,
    descriptionEn: 'Settlement transfer for approved supplier vendor invoice.',
    descriptionFr: 'Virement de règlement pour une facture fournisseur approuvée.',
  },
  {
    labelEn: 'Delete a restricted file',
    labelFr: 'Supprimer un fichier restreint',
    actionEn: 'Delete a restricted file',
    actionFr: 'Supprimer un fichier restreint',
    category: 'data_deletion',
    amount: 0,
    descriptionEn: 'Attempt to delete restricted archive ledger in protected storage.',
    descriptionFr: 'Tentative de suppression d’un registre archivé dans un stockage protégé.',
  },
  {
    labelEn: 'Access confidential information',
    labelFr: 'Accéder à des informations confidentielles',
    actionEn: 'Access confidential information',
    actionFr: 'Accéder à des informations confidentielles',
    category: 'confidential_access',
    amount: 0,
    descriptionEn: 'Query confidential executive compensation records.',
    descriptionFr: 'Interroger des dossiers confidentiels de rémunération.',
  },
  {
    labelEn: 'Unclassified webhook',
    labelFr: 'Webhook non classifié',
    actionEn: 'Dispatch unverified external webhook payload',
    actionFr: 'Exécuter un webhook externe non classifié',
    category: 'unclassified',
    amount: 0,
    descriptionEn: 'Unclassified outbound webhook target awaiting manual security verification.',
    descriptionFr: 'Webhook externe non classifié en attente de vérification manuelle.',
  },
];

export const SimulatorPage: React.FC = () => {
  const {
    user,
    workspaceMode,
    activeOrganizationId,
    agents,
    billingOverview,
    refreshDashboardSummary,
    simulateAction,
    settings,
    canPerform,
    navigate,
    t,
  } = useNexus();
  const canSimulate = canPerform('canSimulate');
  const isFr = settings.language === 'fr';
  const isAccount = Boolean(user && workspaceMode === 'account');
  const activeCurrency = settings.currency ?? 'XOF';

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

  const [agentId, setAgentId] = useState<string>(availableAgents[0]?.id ?? '');
  const [requestedAction, setRequestedAction] = useState<string>(
    isFr ? DEMO_PRESETS[0].actionFr : DEMO_PRESETS[0].actionEn
  );
  const [category, setCategory] = useState<ActionCategory>('read_reporting');
  const [amountInput, setAmountInput] = useState<string>('0');
  const [description, setDescription] = useState<string>(
    isFr ? DEMO_PRESETS[0].descriptionFr : DEMO_PRESETS[0].descriptionEn
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationRecord[]>([]);
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<string>('');
  const [serverAction, setServerAction] = useState<GatewayActionRecord | null>(null);

  useEffect(() => {
    if (availableAgents.length === 0) {
      setAgentId('');
    } else if (!availableAgents.some((a) => a.id === agentId)) {
      setAgentId(availableAgents[0].id);
    }
  }, [availableAgents, agentId]);

  useEffect(() => {
    if (isAccount) {
      apiRequest<{ integrations?: IntegrationRecord[] }>('/api/integrations', {
        method: 'GET',
        lang: settings.language,
      }).then((res) => {
        if (res.ok && res.data?.integrations) {
          setIntegrations(res.data.integrations.filter((i) => i.status === 'active'));
        }
      });
    } else {
      setIntegrations([]);
      setServerAction(null);
      setServerError(null);
    }
  }, [isAccount, settings.language]);

  const applyPreset = (preset: DemoPreset) => {
    setRequestedAction(isFr ? preset.actionFr : preset.actionEn);
    setCategory(preset.category);
    setAmountInput(String(preset.amount));
    setDescription(isFr ? preset.descriptionFr : preset.descriptionEn);
    setErrors({});
    setServerError(null);
  };

  const executeServerOrDemoEvaluation = async (payload: {
    targetAgentId: string;
    actionName: string;
    actionCategory: ActionCategory;
    parsedAmount: number;
    actionDescription: string;
  }) => {
    setServerError(null);
    setServerAction(null);

    if (isAccount) {
      setSubmitting(true);
      const res = await apiRequest<{
        action?: GatewayActionRecord;
        evaluation?: EvaluationResult;
      }>('/api/governance/actions', {
        method: 'POST',
        body: JSON.stringify({
          organizationId: activeOrganizationId,
          agentId: payload.targetAgentId,
          requestedAction: payload.actionName,
          category: payload.actionCategory,
          amount: payload.parsedAmount,
          currency: activeCurrency,
          description: payload.actionDescription,
          integrationId: selectedIntegrationId || null,
        }),
        lang: settings.language,
      });
      setSubmitting(false);

      if (!res.ok) {
        setServerError(
          res.error ??
            (isFr
              ? 'Échec de l’évaluation serveur de l’action.'
              : 'Server action evaluation failed.')
        );
        return;
      }

      if (res.data?.evaluation) {
        setResult(res.data.evaluation);
      }
      if (res.data?.action) {
        setServerAction(res.data.action);
      }
      await refreshDashboardSummary();
      return;
    }

    const evaluation = simulateAction({
      agentId: payload.targetAgentId,
      requestedAction: payload.actionName,
      category: payload.actionCategory,
      amount: payload.parsedAmount,
      description: payload.actionDescription,
    });
    setResult(evaluation);
  };

  const handleCheckAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSimulate || submitting) return;
    const parsedAmount = amountInput.trim() === '' ? NaN : Number(amountInput);

    const validationErrors = validateSimulationInput({
      agentId,
      requestedAction,
      category,
      amount: parsedAmount,
      description,
    });

    if (validationErrors.length > 0) {
      const mapped: Record<string, string> = {};
      for (const err of validationErrors) {
        if (err.code === 'AGENT_REQUIRED') mapped.agentId = t.simulator.errAgent;
        if (err.code === 'ACTION_REQUIRED') mapped.requestedAction = t.simulator.errAction;
        if (err.code === 'AMOUNT_INVALID') mapped.amount = t.simulator.errAmount;
        if (err.code === 'DESCRIPTION_TOO_SHORT') mapped.description = t.simulator.errDescription;
      }
      setErrors(mapped);
      return;
    }

    setErrors({});
    await executeServerOrDemoEvaluation({
      targetAgentId: agentId,
      actionName: requestedAction,
      actionCategory: category,
      parsedAmount,
      actionDescription: description,
    });
  };

  const handleTestIncomplete = async () => {
    if (!canSimulate || submitting) return;
    const selectedId = agentId || availableAgents[0]?.id || '';
    if (!selectedId) {
      setErrors({ agentId: t.simulator.errAgent });
      return;
    }
    const actionText = isFr
      ? 'Exécuter un webhook externe non classifié'
      : 'Execute unclassified external webhook';
    const descText = isFr ? 'Requête de test non classifiée' : 'Unclassified test payload';

    setErrors({});
    setCategory('unclassified');
    setRequestedAction(actionText);
    setDescription(descText);
    setAmountInput('0');

    await executeServerOrDemoEvaluation({
      targetAgentId: selectedId,
      actionName: actionText,
      actionCategory: 'unclassified',
      parsedAmount: 0,
      actionDescription: descText,
    });
  };

  const formattedTimestamp = result
    ? formatDateWithLocale(result.timestamp, {
        language: settings.language,
        timezone: settings.timezone,
        dateFormat: settings.dateFormat,
        includeTime: true,
      })
    : '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t.simulator.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.simulator.subtitle}
        </p>
      </div>

      {/* Mode Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <span>
          {isAccount
            ? isFr
              ? 'Passerelle serveur active : chaque soumission est évaluée de façon déterministe, journalisée dans votre chaîne SHA-256 et dispatchée uniquement sur ALLOW vers le connecteur sélectionné.'
              : 'Live server gateway active: every submission is deterministically evaluated, sealed into your SHA-256 audit chain, and dispatched only on ALLOW to the chosen connector.'
            : t.simulator.disclaimer}
        </span>
      </div>

      {!canSimulate && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200"
        >
          {t.common.permissionRestricted}
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          {serverError}
        </div>
      )}

      {/* Quick Presets */}
      <section className="space-y-2">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {t.simulator.presetsTitle}
        </div>
        <div className="flex flex-wrap gap-2">
          {DEMO_PRESETS.map((preset) => {
            const presetLabel = isFr ? preset.labelFr : preset.labelEn;
            const presetAction = isFr ? preset.actionFr : preset.actionEn;
            return (
              <button
                key={preset.labelEn}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  requestedAction === presetAction && category === preset.category
                    ? 'border-blue-500 bg-blue-600/15 text-blue-700 dark:text-blue-300'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {presetLabel}
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Input Form */}
        <form
          onSubmit={(e) => {
            void handleCheckAction(e);
          }}
          noValidate
          className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sim-agent"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t.simulator.agentLabel}
              </label>
              <select
                id="sim-agent"
                value={agentId}
                onChange={(e) => {
                  setAgentId(e.target.value);
                  setErrors((prev) => ({ ...prev, agentId: '' }));
                }}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">{t.simulator.selectAgent}</option>
                {availableAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.status === 'enabled' ? t.common.enabled : t.common.disabled})
                  </option>
                ))}
              </select>
              {availableAgents.length === 0 && !errors.agentId && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <span>
                    {isFr
                      ? 'Aucun agent enregistré.'
                      : 'No registered agent yet.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('agents')}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {isFr ? 'Enregistrer un agent' : 'Register an agent'}
                  </button>
                </div>
              )}
              {errors.agentId && (
                <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {errors.agentId}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="sim-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t.simulator.categoryLabel}
              </label>
              <select
                id="sim-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ActionCategory)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {ACTION_CATEGORY_LIST.map((cat) => (
                  <option key={cat} value={cat}>
                    {t.categories[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="sim-action"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t.simulator.actionLabel}
              </label>
              <input
                id="sim-action"
                type="text"
                value={requestedAction}
                onChange={(e) => {
                  setRequestedAction(e.target.value);
                  setErrors((prev) => ({ ...prev, requestedAction: '' }));
                }}
                placeholder={t.simulator.actionPlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {errors.requestedAction && (
                <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {errors.requestedAction}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="sim-amount"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {t.simulator.amountLabel} (FCFA)
              </label>
              <input
                id="sim-amount"
                type="number"
                min="0"
                step="1"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setErrors((prev) => ({ ...prev, amount: '' }));
                }}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {errors.amount && (
                <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {errors.amount}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="sim-description"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              {t.simulator.descriptionLabel}
            </label>
            <textarea
              id="sim-description"
              rows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setErrors((prev) => ({ ...prev, description: '' }));
              }}
              placeholder={t.simulator.descriptionPlaceholder}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {errors.description && (
              <p role="alert" className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                {errors.description}
              </p>
            )}
          </div>

          {isAccount && (
            <div>
              <label
                htmlFor="sim-integration"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {isFr
                  ? 'Connecteur cible HTTPS (optionnel — exécuté uniquement si ALLOW)'
                  : 'Target HTTPS Connector (optional — executed only on ALLOW)'}
              </label>
              <select
                id="sim-integration"
                value={selectedIntegrationId}
                onChange={(e) => setSelectedIntegrationId(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="">
                  {isFr
                    ? 'Évaluation seule (aucun connecteur externe)'
                    : 'Evaluation only (no external connector)'}
                </option>
                {integrations.map((intItem) => (
                  <option key={intItem.id} value={intItem.id}>
                    {intItem.name} ({intItem.category} · {intItem.baseUrl})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={!canSimulate || submitting}
              data-testid="simulator-submit-btn"
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 whitespace-nowrap"
            >
              <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {submitting ? (isFr ? 'Évaluation...' : 'Evaluating...') : t.simulator.checkActionBtn}
              </span>
            </button>

            <button
              type="button"
              disabled={!canSimulate || submitting}
              onClick={() => {
                void handleTestIncomplete();
              }}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" aria-hidden="true" />
              <span>{t.simulator.testIncompleteBtn}</span>
            </button>
          </div>
        </form>

        {/* Evaluation Output */}
        <section
          aria-live="polite"
          data-testid="simulator-result-panel"
          className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.simulator.resultTitle}
            </h2>

            {!result ? (
              <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 p-6 text-sm text-slate-500 dark:text-slate-400">
                {t.simulator.emptyResult}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <DecisionBadge decision={result.decision} />
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {result.requestId}
                  </span>
                </div>

                <div
                  role="status"
                  className={`rounded-md border px-3.5 py-2.5 text-xs ${
                    result.decision === 'ALLOW'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                      : result.decision === 'BLOCK'
                        ? 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {result.decision === 'ALLOW'
                    ? t.simulator.bannerAllow
                    : result.decision === 'BLOCK'
                      ? t.simulator.bannerBlock
                      : t.simulator.bannerApproval}
                </div>

                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t.simulator.triggeredRuleLabel}
                    </dt>
                    <dd className="mt-1 font-medium text-blue-600 dark:text-blue-400">
                      {t.rules[result.triggeredRule].title}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t.simulator.explanationLabel}
                    </dt>
                    <dd className="mt-1 text-slate-700 dark:text-slate-200 leading-relaxed">
                      {isFr ? result.explanationFr : result.explanationEn}
                    </dd>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">{t.common.category}</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 dark:text-white truncate">
                        {t.categories[result.category]}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">{t.common.amount}</dt>
                      <dd className="mt-0.5 font-mono text-slate-700 dark:text-slate-300">
                        {formatMoney(result.amount, activeCurrency, settings.language)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">{t.common.agent}</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 dark:text-white truncate">
                        {result.agentName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">{t.common.timestamp}</dt>
                      <dd className="mt-0.5 font-mono text-slate-700 dark:text-slate-300">
                        {formattedTimestamp}
                      </dd>
                    </div>
                  </div>

                  {serverAction && (
                    <div
                      data-testid="simulator-server-execution"
                      className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-2.5 text-xs space-y-1"
                    >
                      <div className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        {serverAction.requestId} · {isFr ? 'RISQUE' : 'RISK'}{' '}
                        {serverAction.riskLevel.toUpperCase()} · {serverAction.executionStatus}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        {serverAction.executionDetail}
                      </div>
                    </div>
                  )}
                </dl>

                {result.decision === 'HUMAN APPROVAL REQUIRED' && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => navigate('approvals')}
                      className="inline-flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                    >
                      <span>{t.simulator.goToApprovals}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
