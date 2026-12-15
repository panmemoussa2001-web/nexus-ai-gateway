import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Info, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { formatMoney } from '../../shared/billing';
import { formatDateWithLocale } from '../../shared/i18n';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import { ApprovalStatus, GovernanceApprovalRecord } from '../types/nexus';

type ApprovalFilter = 'all' | ApprovalStatus;

export const ApprovalsPage: React.FC = () => {
  const {
    user,
    workspaceMode,
    approvals,
    approveRequest,
    rejectRequest,
    refreshDashboardSummary,
    settings,
    canPerform,
    t,
  } = useNexus();
  const isFr = settings.language === 'fr';
  const activeCurrency = settings.currency ?? 'XOF';
  const canReviewApprovals = canPerform('canReviewApprovals');
  const [filter, setFilter] = useState<ApprovalFilter>('all');

  // Server governance queue state (when authenticated in Account mode)
  const isAccountMode = workspaceMode === 'account' && Boolean(user);
  const [serverApprovals, setServerApprovals] = useState<GovernanceApprovalRecord[]>([]);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [commentsById, setCommentsById] = useState<Record<string, string>>({});

  const loadServerApprovals = useCallback(async () => {
    if (!isAccountMode) return;
    setServerLoading(true);
    setServerError(null);
    const res = await apiRequest<{ approvals: GovernanceApprovalRecord[] }>(
      '/api/governance/approvals',
      { method: 'GET', lang: settings.language }
    );
    setServerLoading(false);
    if (!res.ok) {
      setServerError(res.error ?? 'Impossible de charger la file d’approbation serveur.');
      return;
    }
    setServerApprovals(res.data?.approvals ?? []);
  }, [isAccountMode, settings.language]);

  useEffect(() => {
    if (isAccountMode) {
      void loadServerApprovals();
    } else {
      setServerApprovals([]);
    }
  }, [isAccountMode, loadServerApprovals]);

  const handleServerDecision = async (
    requestId: string,
    decision: 'approved' | 'rejected'
  ) => {
    setServerError(null);
    setServerMessage(null);
    setBusyId(requestId);
    const comment = (commentsById[requestId] ?? '').trim();
    const res = await apiRequest<{
      ok: boolean;
      approvalRequest?: GovernanceApprovalRecord;
      action?: { executionStatus?: string; executionDetail?: string };
    }>(`/api/governance/approvals/${encodeURIComponent(requestId)}/decision`, {
      method: 'POST',
      lang: settings.language,
      body: JSON.stringify({ decision, comment: comment || undefined }),
    });
    setBusyId(null);
    if (!res.ok) {
      setServerError(res.error ?? 'Décision serveur refusée.');
      return;
    }
    const statusText = res.data?.action?.executionDetail
      ? ` — ${res.data.action.executionDetail}`
      : '';
    setServerMessage(
      isFr
        ? `Requête ${requestId} ${decision === 'approved' ? 'approuvée' : 'rejetée'} (exécution atomique unique vérifiée)${statusText}.`
        : `Request ${requestId} ${decision} (single atomic execution verified)${statusText}.`
    );
    await Promise.all([loadServerApprovals(), refreshDashboardSummary()]);
  };

  const serverCounts = useMemo(
    () => ({
      all: serverApprovals.length,
      pending: serverApprovals.filter((a) => a.status === 'pending').length,
      approved: serverApprovals.filter((a) => a.status === 'approved').length,
      rejected: serverApprovals.filter((a) => a.status === 'rejected').length,
    }),
    [serverApprovals]
  );

  const visibleServerApprovals = useMemo(
    () =>
      filter === 'all'
        ? serverApprovals
        : serverApprovals.filter((a) => a.status === filter),
    [serverApprovals, filter]
  );

  const counts = useMemo(
    () => ({
      all: approvals.length,
      pending: approvals.filter((a) => a.status === 'pending').length,
      approved: approvals.filter((a) => a.status === 'approved').length,
      rejected: approvals.filter((a) => a.status === 'rejected').length,
    }),
    [approvals]
  );

  const visibleApprovals = useMemo(
    () => (filter === 'all' ? approvals : approvals.filter((a) => a.status === filter)),
    [approvals, filter]
  );

  const statusLabel = (status: ApprovalStatus) => {
    if (status === 'pending') return t.common.pending;
    if (status === 'approved') return t.common.approved;
    return t.common.rejected;
  };

  const riskBadgeClass = (risk: GovernanceApprovalRecord['riskLevel']) => {
    if (risk === 'critical') return 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300';
    if (risk === 'high') return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    if (risk === 'medium') return 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300';
    return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  };

  const activeCounts = isAccountMode ? serverCounts : counts;
  const filterTabs: Array<{ id: ApprovalFilter; label: string; count: number }> = [
    { id: 'all', label: t.approvals.filterAll, count: activeCounts.all },
    { id: 'pending', label: t.approvals.filterPending, count: activeCounts.pending },
    { id: 'approved', label: t.approvals.filterApproved, count: activeCounts.approved },
    { id: 'rejected', label: t.approvals.filterRejected, count: activeCounts.rejected },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.approvals.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.approvals.subtitle}
          </p>
        </div>

        {isAccountMode && (
          <button
            type="button"
            disabled={serverLoading}
            onClick={() => {
              void loadServerApprovals();
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${serverLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isFr ? 'Actualiser la file serveur' : 'Refresh server queue'}</span>
          </button>
        )}
      </div>

      {/* Mode notice */}
      {isAccountMode ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>
            {isFr
              ? 'File de validation serveur active : chaque approbation ou rejet est enregistré de manière atomique (exécution unique anti-rejeu) et scellé dans le journal d’audit SHA-256.'
              : 'Live server approval queue: every decision is recorded atomically (single-execution anti-replay) and sealed in the SHA-256 audit chain.'}
          </span>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>{t.approvals.disclaimer}</span>
        </div>
      )}

      {!canReviewApprovals && (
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

      {serverMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200"
        >
          {serverMessage}
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-1">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              filter === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>{tab.label}</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">({tab.count})</span>
          </button>
        ))}
      </div>

      {/* Server Governance Approvals (Account Mode) */}
      {isAccountMode ? (
        visibleServerApprovals.length === 0 ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-10 text-center space-y-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {serverLoading
                ? isFr
                  ? 'Chargement des demandes serveur...'
                  : 'Loading server approvals...'
                : t.approvals.emptyTitle}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Soumettez une action sensible dans le Simulateur ou via l’API v1 pour déclencher une validation humaine serveur.'
                : 'Submit a sensitive action in the Simulator or via API v1 to trigger a server human approval.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleServerApprovals.map((req) => {
              const isPending = req.status === 'pending';
              const reason = isFr ? req.reasonFr : req.reasonEn;
              const isBusy = busyId === req.requestId;

              return (
                <article
                  key={req.id}
                  data-testid={`server-approval-${req.requestId}`}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
                    <div className="space-y-2.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {req.requestId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatDateWithLocale(req.createdAt, {
                            language: settings.language,
                            timezone: settings.timezone,
                            dateFormat: settings.dateFormat,
                            includeTime: true,
                          })}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{t.categories[req.category]}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${riskBadgeClass(req.riskLevel)}`}
                        >
                          {req.riskLevel}
                        </span>
                        <span
                          className={`font-semibold ${
                            req.status === 'pending'
                              ? 'text-amber-600 dark:text-amber-400'
                              : req.status === 'approved'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {statusLabel(req.status)}
                        </span>
                        {req.executedOnce && (
                          <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                            {isFr ? 'Exécution unique verouillée' : 'Single execution locked'}
                          </span>
                        )}
                        {req.amount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                              {formatMoney(req.amount, activeCurrency, settings.language)}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="space-y-1">
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                          {req.requestedAction}
                        </h2>
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          {t.common.agent}: <span className="font-medium">{req.agentName}</span> ({req.agentId})
                          <span aria-hidden="true"> · </span>
                          <span className="text-blue-600 dark:text-blue-400 font-medium">
                            {t.rules[req.triggeredRule]?.title ?? req.triggeredRule}
                          </span>
                        </div>
                      </div>

                      <p className="text-sm text-slate-600 dark:text-slate-300">{req.description}</p>

                      <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {t.approvals.reasonLabel}:{' '}
                          </span>
                          <span>{reason}</span>
                        </div>
                        {req.reviewerComment && (
                          <div>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {isFr ? 'Commentaire décideur' : 'Reviewer comment'}:{' '}
                            </span>
                            <span>{req.reviewerComment}</span>
                          </div>
                        )}
                        {isPending && (
                          <div className="font-medium text-amber-700 dark:text-amber-300">
                            {t.approvals.blockedUntilApproved}
                          </div>
                        )}
                      </div>

                      {isPending && canReviewApprovals && (
                        <div className="pt-1">
                          <input
                            type="text"
                            value={commentsById[req.requestId] ?? ''}
                            onChange={(e) =>
                              setCommentsById((prev) => ({ ...prev, [req.requestId]: e.target.value }))
                            }
                            placeholder={
                              isFr
                                ? 'Commentaire d’audit optionnel (ex: validé après vérification facture)'
                                : 'Optional audit comment (e.g. verified against invoice)'
                            }
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
                      {isPending ? (
                        <>
                          <button
                            type="button"
                            disabled={!canReviewApprovals || isBusy}
                            onClick={() => {
                              void handleServerDecision(req.requestId, 'approved');
                            }}
                            aria-label={`${t.approvals.approveBtn} ${req.requestId}`}
                            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
                          >
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{t.approvals.approveBtn}</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canReviewApprovals || isBusy}
                            onClick={() => {
                              void handleServerDecision(req.requestId, 'rejected');
                            }}
                            aria-label={`${t.approvals.rejectBtn} ${req.requestId}`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
                          >
                            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{t.approvals.rejectBtn}</span>
                          </button>
                        </>
                      ) : (
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {t.approvals.reviewedAt}:{' '}
                          {formatDateWithLocale(req.reviewedAt, {
                            language: settings.language,
                            timezone: settings.timezone,
                            dateFormat: settings.dateFormat,
                            includeTime: true,
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : visibleApprovals.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-10 text-center space-y-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.approvals.emptyTitle}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t.approvals.emptyBody}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleApprovals.map((req) => {
            const isPending = req.status === 'pending';
            const reason = isFr ? req.reasonFr : req.reasonEn;

            return (
              <article
                key={req.requestId}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {req.requestId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatDateWithLocale(req.createdAt, {
                          language: settings.language,
                          timezone: settings.timezone,
                          dateFormat: settings.dateFormat,
                          includeTime: true,
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{t.categories[req.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          req.status === 'pending'
                            ? 'text-amber-600 dark:text-amber-400'
                            : req.status === 'approved'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {statusLabel(req.status)}
                      </span>
                      {req.amount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                            {formatMoney(req.amount, activeCurrency, settings.language)}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="space-y-1">
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {req.requestedAction}
                      </h2>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {t.common.agent}: <span className="font-medium">{req.agentName}</span> ({req.agentId})
                        <span aria-hidden="true"> · </span>
                        <span className="text-blue-600 dark:text-blue-400 font-medium">
                          {t.rules[req.triggeredRule].title}
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-slate-600 dark:text-slate-300">{req.description}</p>

                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {t.approvals.reasonLabel}:{' '}
                        </span>
                        <span>{reason}</span>
                      </div>
                      {isPending && (
                        <div className="font-medium text-amber-700 dark:text-amber-300">
                          {t.approvals.blockedUntilApproved}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
                    {isPending ? (
                      <>
                        <button
                          type="button"
                          disabled={!canReviewApprovals}
                          onClick={() => approveRequest(req.requestId)}
                          aria-label={`${t.approvals.approveBtn} ${req.requestId}`}
                          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
                        >
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{t.approvals.approveBtn}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canReviewApprovals}
                          onClick={() => rejectRequest(req.requestId)}
                          aria-label={`${t.approvals.rejectBtn} ${req.requestId}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
                        >
                          <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{t.approvals.rejectBtn}</span>
                        </button>
                      </>
                    ) : (
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {t.approvals.reviewedAt}:{' '}
                        {formatDateWithLocale(req.reviewedAt, {
                          language: settings.language,
                          timezone: settings.timezone,
                          dateFormat: settings.dateFormat,
                          includeTime: true,
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
