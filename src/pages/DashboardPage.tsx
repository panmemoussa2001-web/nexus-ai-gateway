import React, { useMemo, useState } from 'react';
import { ArrowRight, Info, RefreshCw, UserCheck } from 'lucide-react';
import { DailyActivityChart, DecisionDistributionChart } from '../components/Charts';
import { DecisionBadge } from '../components/DecisionBadge';
import { computeDailyActivity, computeDashboardMetrics } from '../engine/analytics';
import { formatMoney } from '../../shared/billing';
import { formatDateWithLocale } from '../../shared/i18n';
import { useNexus } from '../state/NexusContext';
import type { DecisionType } from '../types/nexus';

function normalizeDecision(raw: string): DecisionType {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'ALLOW') return 'ALLOW';
  if (upper === 'BLOCK') return 'BLOCK';
  return 'HUMAN APPROVAL REQUIRED';
}

export const DashboardPage: React.FC = () => {
  const {
    agents,
    approvals,
    auditLogs,
    policy,
    user,
    workspaceMode,
    switchMode,
    billingOverview,
    dashboardSummary,
    refreshDashboardSummary,
    settings,
    navigate,
    t,
  } = useNexus();
  const [refreshing, setRefreshing] = useState(false);

  const isAccount = workspaceMode === 'account' && Boolean(user);

  const metrics = useMemo(
    () => computeDashboardMetrics(auditLogs, approvals, agents),
    [auditLogs, approvals, agents]
  );

  const displayMetrics = useMemo(() => {
    if (!isAccount || !dashboardSummary) {
      return metrics;
    }
    const useServerActions = dashboardSummary.totalActions > 0 && metrics.totalRequests === 0;
    return {
      totalRequests: useServerActions
        ? dashboardSummary.totalActions
        : Math.max(metrics.totalRequests, dashboardSummary.totalActions),
      approvedActions: useServerActions
        ? dashboardSummary.allowedActions
        : Math.max(metrics.approvedActions, dashboardSummary.allowedActions),
      blockedActions: useServerActions
        ? dashboardSummary.blockedActions
        : Math.max(metrics.blockedActions, dashboardSummary.blockedActions),
      pendingApprovals: Math.max(metrics.pendingApprovals, dashboardSummary.pendingApprovalsCount),
      registeredAgents: Math.max(metrics.registeredAgents, dashboardSummary.agentsCount),
    };
  }, [isAccount, dashboardSummary, metrics]);

  const dailyActivity = useMemo(() => {
    if (auditLogs.length > 0) {
      return computeDailyActivity(auditLogs, 7);
    }
    if (isAccount && dashboardSummary && dashboardSummary.recentActions.length > 0) {
      const syntheticLogs = dashboardSummary.recentActions.map((act) => ({
        id: act.id,
        requestId: act.requestId,
        agentId: act.agentName,
        agentName: act.agentName,
        requestedAction: act.requestedAction,
        category: 'unclassified' as const,
        amount: 0,
        decision: normalizeDecision(act.decision),
        triggeredRule: 'RULE_4' as const,
        ruleLabel: act.riskLevel,
        explanationEn: act.requestedAction,
        explanationFr: act.requestedAction,
        timestamp: act.createdAt,
        eventType: 'simulation' as const,
      }));
      return computeDailyActivity(syntheticLogs, 7);
    }
    return [];
  }, [auditLogs, isAccount, dashboardSummary]);

  const simulationCounts = useMemo(() => {
    const sims = auditLogs.filter((l) => l.eventType === 'simulation');
    const localCounts = {
      allow: sims.filter((l) => l.decision === 'ALLOW').length,
      block: sims.filter((l) => l.decision === 'BLOCK').length,
      approval: sims.filter((l) => l.decision === 'HUMAN APPROVAL REQUIRED').length,
    };
    if (
      isAccount &&
      dashboardSummary &&
      dashboardSummary.totalActions > 0 &&
      localCounts.allow + localCounts.block + localCounts.approval === 0
    ) {
      return {
        allow: dashboardSummary.allowedActions,
        block: dashboardSummary.blockedActions,
        approval: dashboardSummary.pendingApprovalsCount,
      };
    }
    return localCounts;
  }, [auditLogs, isAccount, dashboardSummary]);

  const recentRows = useMemo(() => {
    const localRows = auditLogs.map((log) => ({
      id: log.id,
      requestId: log.requestId,
      agentName: log.agentName,
      requestedAction: log.requestedAction,
      decision: log.decision,
      timestamp: log.timestamp,
    }));

    if (!isAccount || !dashboardSummary?.recentActions.length) {
      return localRows.slice(0, 6);
    }

    const seen = new Set(localRows.map((r) => r.requestId));
    const merged = [...localRows];
    for (const srv of dashboardSummary.recentActions) {
      if (!seen.has(srv.requestId)) {
        seen.add(srv.requestId);
        merged.push({
          id: srv.id,
          requestId: srv.requestId,
          agentName: srv.agentName,
          requestedAction: srv.requestedAction,
          decision: normalizeDecision(srv.decision),
          timestamp: srv.createdAt,
        });
      }
    }
    return merged
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 6);
  }, [auditLogs, isAccount, dashboardSummary]);

  const kpiCards = [
    {
      label: t.dashboard.kpiTotal,
      value: displayMetrics.totalRequests,
      accent: 'text-slate-900 dark:text-white',
    },
    {
      label: t.dashboard.kpiApproved,
      value: displayMetrics.approvedActions,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: t.dashboard.kpiBlocked,
      value: displayMetrics.blockedActions,
      accent: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: t.dashboard.kpiPending,
      value: displayMetrics.pendingApprovals,
      accent: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: t.dashboard.kpiAgents,
      value: displayMetrics.registeredAgents,
      accent: 'text-blue-600 dark:text-blue-400',
    },
  ];

  const handleRefreshSummary = async () => {
    setRefreshing(true);
    await refreshDashboardSummary();
    setRefreshing(false);
  };

  const isFr = settings.language === 'fr';

  return (
    <div className="space-y-6">
      {/* Header & Workspace Mode Notice */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isAccount ? `${t.dashboard.personalTitle} · ${user?.fullName}` : t.dashboard.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.dashboard.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
            {isAccount ? (
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
            ) : (
              <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
            )}
            <span>{isAccount ? t.dashboard.accountNotice : t.dashboard.sampleNotice}</span>
          </div>

          {isAccount && (
            <button
              type="button"
              onClick={handleRefreshSummary}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              <RefreshCw
                className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
            </button>
          )}

          {user ? (
            <button
              type="button"
              onClick={() => switchMode(isAccount ? 'demo' : 'account')}
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {isAccount ? t.dashboard.switchToDemo : t.dashboard.switchToAccount}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('login')}
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.common.signIn}
            </button>
          )}
        </div>
      </div>

      {/* 5 Core KPI Statistics */}
      <section aria-label="Key Metrics" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {kpiCards.map((kpi, idx) => (
          <div
            key={kpi.label}
            className={`rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4 sm:p-5 ${
              idx === kpiCards.length - 1 ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {kpi.label}
            </div>
            <div className={`mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums ${kpi.accent}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </section>

      {/* Account Mode Live Infrastructure Counters */}
      {isAccount && dashboardSummary && (
        <section
          aria-label="Live Account Infrastructure"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Clés API actives' : 'Active API Keys'}
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-violet-600 dark:text-violet-400 tabular-nums">
                {dashboardSummary.apiKeysCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('api')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.nav.api}
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Organisations' : 'Organizations'}
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                {dashboardSummary.organizationsCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('organizations')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.nav.organizations}
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-4 py-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Événements d’audit serveur' : 'Server Audit Events'}
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">
                {dashboardSummary.auditEventsCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('audit')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              {t.nav.audit}
            </button>
          </div>
        </section>
      )}

      {/* Account Mode SaaS Subscription Strip */}
      {isAccount && billingOverview && (
        <section
          aria-label="Subscription Status"
          className={`rounded-lg border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            !billingOverview.subscription || billingOverview.subscription.status === 'expired'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              : billingOverview.expiringSoon
                ? 'border-amber-500/30 bg-amber-500/5 text-amber-800 dark:text-amber-200'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] text-slate-700 dark:text-slate-300'
          }`}
        >
          <div className="space-y-0.5">
            <span className="font-semibold">
              {billingOverview.subscription
                ? `${billingOverview.subscription.planCode} (${billingOverview.subscription.status.toUpperCase()})`
                : t.saas.noSubscriptionTitle}
            </span>
            {billingOverview.subscription ? (
              <span className="ms-2">
                · {formatMoney(billingOverview.currentMonthlyFcfa, settings.currency ?? 'XOF', settings.language)} {t.saas.perMonth} ·{' '}
                {billingOverview.activeAgentsCount}/{billingOverview.totalAllowedAgents} agents
                {billingOverview.subscription.status === 'expired'
                  ? ` — ${t.saas.expiredSuspendedWarning}`
                  : billingOverview.expiringSoon
                    ? ` — ${t.saas.expiringSoonWarning}`
                    : ''}
              </span>
            ) : (
              <span className="ms-2">{t.saas.noSubscriptionBody}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('subscriptions')}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
            >
              {t.nav.subscriptions}
            </button>
            <button
              type="button"
              onClick={() => navigate('billing')}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070D1A] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {t.nav.billing}
            </button>
          </div>
        </section>
      )}

      {/* Clean Workspace Empty State Banner when newly started */}
      {displayMetrics.totalRequests === 0 && displayMetrics.registeredAgents === 0 && (
        <section className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.dashboard.emptyAccountTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t.dashboard.emptyAccountBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('agents')}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              {t.agents.registerBtn}
            </button>
            <button
              type="button"
              onClick={() => navigate('simulator')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <span>{t.common.openSimulator}</span>
            </button>
          </div>
        </section>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.dashboard.dailyChartTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.dailyChartSub}
              </p>
            </div>
          </div>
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
              {t.common.noResults}
            </div>
          )}
        </section>

        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              {t.dashboard.distributionTitle}
            </h3>
            <DecisionDistributionChart
              allow={simulationCounts.allow}
              block={simulationCounts.block}
              approval={simulationCounts.approval}
              labels={{
                allow: t.common.allow,
                block: t.common.block,
                approval: t.common.humanApprovalRequired,
              }}
            />
          </section>

          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.dashboard.securityOverviewTitle}
              </h3>
              <button
                type="button"
                onClick={() => navigate('policies')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                {t.nav.policies}
              </button>
            </div>
            <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600 dark:text-slate-400">{t.dashboard.maxCapLabel}</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatMoney(policy.maxTransactionAmount, settings.currency ?? 'XOF', settings.language)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600 dark:text-slate-400">{t.dashboard.prohibitedCountLabel}</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {policy.prohibitedCategories.length}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-600 dark:text-slate-400">{t.dashboard.approvalCountLabel}</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {policy.approvalRequiredCategories.length}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      {/* Recent Activity Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.dashboard.recentActivityTitle}
          </h3>
          <div className="flex items-center gap-4">
            {displayMetrics.pendingApprovals > 0 && (
              <button
                type="button"
                onClick={() => navigate('approvals')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
              >
                <span>{t.dashboard.reviewPending} ({displayMetrics.pendingApprovals})</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('audit')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              <span>{t.dashboard.viewAllLogs}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {recentRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.common.noResults}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1325] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">{t.common.requestId}</th>
                  <th className="px-5 py-3">{t.common.agent}</th>
                  <th className="px-5 py-3">{t.common.action}</th>
                  <th className="px-5 py-3">{t.common.decision}</th>
                  <th className="px-5 py-3 text-end">{t.common.timestamp}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentRows.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-5 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {log.requestId}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {log.agentName}
                    </td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-300 max-w-[240px] truncate">
                      {log.requestedAction}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <DecisionBadge decision={log.decision} compact />
                    </td>
                    <td className="px-5 py-3 text-end font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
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
    </div>
  );
};
