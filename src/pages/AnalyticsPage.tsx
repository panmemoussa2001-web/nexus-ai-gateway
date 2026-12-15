import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Info, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  DailyActivityChart,
  DecisionDistributionChart,
  RuleFrequencyChart,
} from '../components/Charts';
import {
  computeDailyActivity,
  computeDashboardMetrics,
  computeRuleTriggerStats,
  computeServerGovernanceAnalytics,
} from '../engine/analytics';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type { GatewayActionRecord, GovernanceApprovalRecord } from '../types/nexus';

export const AnalyticsPage: React.FC = () => {
  const {
    user,
    workspaceMode,
    activeOrganizationId,
    organizations,
    agents,
    approvals,
    auditLogs,
    billingOverview,
    dashboardSummary,
    refreshDashboardSummary,
    settings,
    t,
  } = useNexus();

  const isAccount = workspaceMode === 'account' && Boolean(user);
  const isFr = settings.language === 'fr';

  const [serverActions, setServerActions] = useState<GatewayActionRecord[]>([]);
  const [serverApprovals, setServerApprovals] = useState<GovernanceApprovalRecord[]>([]);
  const [scopeActiveOrgOnly, setScopeActiveOrgOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!isAccount) {
      setServerActions([]);
      setServerApprovals([]);
      setLoadError(null);
      return;
    }
    setLoading(true);
    setLoadError(null);
    const [actionsRes, approvalsRes] = await Promise.all([
      apiRequest<{ actions?: GatewayActionRecord[] }>('/api/governance/actions', {
        method: 'GET',
        lang: settings.language,
      }),
      apiRequest<{ approvals?: GovernanceApprovalRecord[] }>('/api/governance/approvals', {
        method: 'GET',
        lang: settings.language,
      }),
      refreshDashboardSummary(),
    ]);
    setLoading(false);
    if (!actionsRes.ok || !approvalsRes.ok) {
      setLoadError(
        actionsRes.error ??
          approvalsRes.error ??
          (isFr
            ? 'Impossible de charger les métriques analytiques depuis le serveur.'
            : 'Unable to load analytics metrics from the server.')
      );
      return;
    }
    setServerActions(actionsRes.data?.actions ?? []);
    setServerApprovals(approvalsRes.data?.approvals ?? []);
  }, [isAccount, settings.language, isFr, refreshDashboardSummary]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const activeOrg = useMemo(
    () => organizations.find((o) => o.id === activeOrganizationId) ?? null,
    [organizations, activeOrganizationId]
  );

  const scopedActions = useMemo(() => {
    if (!isAccount) return [];
    if (scopeActiveOrgOnly && activeOrganizationId) {
      return serverActions.filter((a) => a.organizationId === activeOrganizationId);
    }
    return serverActions;
  }, [isAccount, scopeActiveOrgOnly, activeOrganizationId, serverActions]);

  const scopedApprovals = useMemo(() => {
    if (!isAccount) return [];
    if (scopeActiveOrgOnly && activeOrganizationId) {
      return serverApprovals.filter((a) => a.organizationId === activeOrganizationId);
    }
    return serverApprovals;
  }, [isAccount, scopeActiveOrgOnly, activeOrganizationId, serverApprovals]);

  const registeredAgentsCount = useMemo(() => {
    if (!isAccount) return agents.length;
    const byId = new Set(agents.map((a) => a.id));
    for (const s of billingOverview?.agents ?? []) {
      if (s.status !== 'deleted' && s.status !== 'pending_payment') {
        byId.add(s.id);
      }
    }
    return Math.max(byId.size, dashboardSummary?.agentsCount ?? 0);
  }, [isAccount, agents, billingOverview, dashboardSummary]);

  const activeAgentsCount = useMemo(() => {
    if (!isAccount) return agents.filter((a) => a.status === 'enabled').length;
    const activeIds = new Set(agents.filter((a) => a.status === 'enabled').map((a) => a.id));
    for (const s of billingOverview?.agents ?? []) {
      if (s.status === 'active') activeIds.add(s.id);
    }
    return Math.max(activeIds.size, dashboardSummary?.activeAgentsCount ?? 0);
  }, [isAccount, agents, billingOverview, dashboardSummary]);

  const serverComputed = useMemo(
    () =>
      computeServerGovernanceAnalytics(
        scopedActions,
        scopedApprovals,
        registeredAgentsCount,
        activeAgentsCount,
        7
      ),
    [scopedActions, scopedApprovals, registeredAgentsCount, activeAgentsCount]
  );

  const demoMetrics = useMemo(
    () => computeDashboardMetrics(auditLogs, approvals, agents),
    [auditLogs, approvals, agents]
  );
  const demoDailyActivity = useMemo(() => computeDailyActivity(auditLogs, 7), [auditLogs]);
  const demoRuleStats = useMemo(() => computeRuleTriggerStats(auditLogs), [auditLogs]);
  const demoSimCounts = useMemo(() => {
    const sims = auditLogs.filter((l) => l.eventType === 'simulation');
    return {
      allow: sims.filter((l) => l.decision === 'ALLOW').length,
      block: sims.filter((l) => l.decision === 'BLOCK').length,
      approval: sims.filter((l) => l.decision === 'HUMAN APPROVAL REQUIRED').length,
    };
  }, [auditLogs]);
  const demoApprovalBreakdown = useMemo(
    () => ({
      pending: approvals.filter((a) => a.status === 'pending').length,
      approved: approvals.filter((a) => a.status === 'approved').length,
      rejected: approvals.filter((a) => a.status === 'rejected').length,
    }),
    [approvals]
  );

  const metrics = isAccount ? serverComputed.metrics : demoMetrics;
  const dailyActivity = isAccount ? serverComputed.dailyActivity : demoDailyActivity;
  const ruleStats = isAccount ? serverComputed.ruleStats : demoRuleStats;
  const simCounts = isAccount ? serverComputed.decisionCounts : demoSimCounts;
  const approvalBreakdown = isAccount ? serverComputed.approvalBreakdown : demoApprovalBreakdown;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.analytics.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.analytics.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAccount ? (
            <>
              <div className="inline-flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.dashboard.accountNotice}</span>
              </div>
              {activeOrg && (
                <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scopeActiveOrgOnly}
                    onChange={(e) => setScopeActiveOrgOnly(e.target.checked)}
                  />
                  <span>{activeOrg.name}</span>
                </label>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadAnalytics()}
                data-testid="analytics-refresh-btn"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
              </button>
            </>
          ) : (
            <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>{t.analytics.sampleNotice}</span>
            </div>
          )}
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
        >
          {loadError}
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.kpiTotal}</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {metrics.totalRequests}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.kpiApproved}</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {metrics.approvedActions}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.kpiBlocked}</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
            {metrics.blockedActions}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.dashboard.kpiPending}</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
            {metrics.pendingApprovals}
          </div>
        </div>
      </div>

      {/* Live Execution Telemetry Strip (Account Mode) */}
      {isAccount && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <span>
                {isFr ? 'Statuts d’exécution réels en base' : 'Live Server Execution Outcomes'}
              </span>
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics.activeAgents}/{metrics.registeredAgents}{' '}
              {isFr ? 'agents actifs' : 'active agents'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Connecteur exécuté' : 'Connector Dispatched'}
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {serverComputed.executionBreakdown.executedConnector}
              </div>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Autorisé (sans webhook)' : 'Allowed (No Webhook)'}
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                {serverComputed.executionBreakdown.executedNoConnector}
              </div>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Attente validation' : 'Awaiting Approval'}
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {serverComputed.executionBreakdown.awaitingApproval}
              </div>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Bloqué / Rejeté' : 'Blocked / Rejected'}
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                {serverComputed.executionBreakdown.blocked + serverComputed.executionBreakdown.rejected}
              </div>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
              <div className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Échec connecteur' : 'Connector Error'}
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                {serverComputed.executionBreakdown.executionFailed}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            {t.analytics.requestsOverTime}
          </h2>
          {dailyActivity.length > 0 ? (
            <DailyActivityChart
              data={dailyActivity}
              labels={{
                allow: t.common.allow,
                block: t.common.block,
                approval: t.common.humanApprovalRequired,
              }}
            />
          ) : (
            <div className="flex h-48 items-center justify-center rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
              {loading ? '...' : t.common.noResults}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            {t.analytics.approvalVsBlock}
          </h2>
          <DecisionDistributionChart
            allow={simCounts.allow}
            block={simCounts.block}
            approval={simCounts.approval}
            labels={{
              allow: t.common.allow,
              block: t.common.block,
              approval: t.common.humanApprovalRequired,
            }}
          />
        </section>

        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            {t.analytics.topRulesTitle}
          </h2>
          <RuleFrequencyChart stats={ruleStats} t={t} />
        </section>

        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
            {t.analytics.pendingRatio}
          </h2>
          <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-600 dark:text-slate-400">{t.common.pending}</dt>
              <dd className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {approvalBreakdown.pending}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-600 dark:text-slate-400">{t.common.approved}</dt>
              <dd className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {approvalBreakdown.approved}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-600 dark:text-slate-400">{t.common.rejected}</dt>
              <dd className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                {approvalBreakdown.rejected}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
};
