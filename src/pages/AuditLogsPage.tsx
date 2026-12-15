import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { formatMoney } from '../../shared/billing';
import { formatDateWithLocale } from '../../shared/i18n';
import { DecisionBadge } from '../components/DecisionBadge';
import { apiRequest, downloadAuthenticatedCsv } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import { DecisionType, ImmutableAuditEvent } from '../types/nexus';

type DecisionFilter = 'ALL' | DecisionType;

export const AuditLogsPage: React.FC = () => {
  const { user, workspaceMode, auditLogs, settings, t } = useNexus();
  const isFr = settings.language === 'fr';
  const activeCurrency = settings.currency ?? 'XOF';
  const isAccountMode = workspaceMode === 'account' && Boolean(user);

  const [filter, setFilter] = useState<DecisionFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Immutable Server Audit Trail state (Account mode)
  const [serverEvents, setServerEvents] = useState<ImmutableAuditEvent[]>([]);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [chainReport, setChainReport] = useState<{
    valid: boolean;
    totalEvents: number;
    brokenAtSeq?: number;
  } | null>(null);

  const loadServerEvents = useCallback(async () => {
    if (!isAccountMode) return;
    setServerLoading(true);
    setServerError(null);
    const res = await apiRequest<{ events: ImmutableAuditEvent[] }>(
      '/api/governance/audit-events',
      { method: 'GET', lang: settings.language }
    );
    setServerLoading(false);
    if (!res.ok) {
      setServerError(res.error ?? 'Impossible de charger les événements d’audit immuables.');
      return;
    }
    setServerEvents(res.data?.events ?? []);
  }, [isAccountMode, settings.language]);

  useEffect(() => {
    if (isAccountMode) {
      void loadServerEvents();
    } else {
      setServerEvents([]);
      setChainReport(null);
    }
  }, [isAccountMode, loadServerEvents]);

  const handleVerifyIntegrity = async () => {
    setVerifyBusy(true);
    setServerError(null);
    const res = await apiRequest<{
      ok: boolean;
      valid: boolean;
      totalEvents: number;
      brokenAtSeq?: number;
    }>('/api/governance/audit-events/verify', { method: 'GET', lang: settings.language });
    setVerifyBusy(false);
    if (!res.ok || !res.data) {
      setServerError(res.error ?? 'Impossible de vérifier l’intégrité SHA-256.');
      return;
    }
    setChainReport({
      valid: res.data.valid,
      totalEvents: res.data.totalEvents,
      brokenAtSeq: res.data.brokenAtSeq,
    });
  };

  const handleExportCsv = async () => {
    setExportBusy(true);
    const ok = await downloadAuthenticatedCsv(
      '/api/governance/audit-events/export.csv',
      'nexus-audit-events.csv'
    );
    setExportBusy(false);
    if (!ok) {
      setServerError(
        isFr ? 'Échec de l’export CSV authentifié.' : 'Authenticated CSV export failed.'
      );
    }
  };

  const filteredServerEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return serverEvents.filter((evt) => {
      if (filter !== 'ALL' && evt.decision !== filter) return false;
      if (!q) return true;
      return (
        (evt.requestId ?? '').toLowerCase().includes(q) ||
        (evt.agentName ?? '').toLowerCase().includes(q) ||
        (evt.requestedAction ?? '').toLowerCase().includes(q) ||
        evt.summaryFr.toLowerCase().includes(q) ||
        evt.summaryEn.toLowerCase().includes(q) ||
        evt.actorEmail.toLowerCase().includes(q)
      );
    });
  }, [serverEvents, filter, searchQuery]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (filter !== 'ALL' && entry.decision !== filter) return false;
      if (!q) return true;
      return (
        entry.requestId.toLowerCase().includes(q) ||
        entry.agentName.toLowerCase().includes(q) ||
        entry.requestedAction.toLowerCase().includes(q) ||
        entry.ruleLabel.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, filter, searchQuery]);

  const filterButtons: Array<{ value: DecisionFilter; label: string }> = [
    { value: 'ALL', label: t.common.all },
    { value: 'ALLOW', label: t.common.allow },
    { value: 'BLOCK', label: t.common.block },
    { value: 'HUMAN APPROVAL REQUIRED', label: t.common.humanApprovalRequired },
  ];

  const totalCount = isAccountMode ? serverEvents.length : auditLogs.length;
  const shownCount = isAccountMode ? filteredServerEvents.length : filteredLogs.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.audit.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.audit.subtitle}
          </p>
        </div>

        {isAccountMode && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={verifyBusy}
              onClick={() => {
                void handleVerifyIntegrity();
              }}
              data-testid="verify-audit-chain-btn"
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {isFr ? 'Vérifier l’intégrité SHA-256' : 'Verify SHA-256 integrity'}
              </span>
            </button>
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => {
                void handleExportCsv();
              }}
              data-testid="export-audit-csv-btn"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
              <span>{isFr ? 'Exporter CSV' : 'Export CSV'}</span>
            </button>
            <button
              type="button"
              disabled={serverLoading}
              onClick={() => {
                void loadServerEvents();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${serverLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Mode & Integrity Disclosure */}
      {isAccountMode ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>
            {isFr
              ? 'Journal immuable chaîné SHA-256 : chaque événement serveur référence le hash de l’événement précédent (append-only, export CSV neutralisé contre les injections).'
              : 'Immutable SHA-256 hash-chained log: every server event links to the previous event hash (append-only, CSV formula-safe export).'}
          </span>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#0E1729] px-4 py-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
          <span>{t.audit.disclaimer}</span>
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

      {chainReport && (
        <div
          role="status"
          data-testid="audit-integrity-report"
          className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-xs sm:text-sm ${
            chainReport.valid
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {chainReport.valid ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {chainReport.valid
              ? isFr
                ? `Chaîne SHA-256 intègre : ${chainReport.totalEvents} événement(s) vérifié(s) sans altération.`
                : `SHA-256 chain intact: ${chainReport.totalEvents} event(s) verified with zero tampering.`
              : isFr
                ? `Alerte intégrité : rupture de chaîne SHA-256 détectée à la séquence #${chainReport.brokenAtSeq}.`
                : `Integrity alert: SHA-256 chain break detected at sequence #${chainReport.brokenAtSeq}.`}
          </span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-1">
          {filterButtons.map((btn) => (
            <button
              key={btn.value}
              type="button"
              onClick={() => setFilter(btn.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filter === btn.value
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label={t.common.search}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.audit.searchPlaceholder}
            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] py-2 ps-9 pe-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
        {t.audit.showingCount}: {shownCount} / {totalCount}
      </div>

      {/* Audit Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
        {isAccountMode ? (
          filteredServerEvents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {serverLoading
                ? isFr
                  ? 'Chargement des événements SHA-256...'
                  : 'Loading SHA-256 events...'
                : t.common.noResults}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1325] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-3 whitespace-nowrap">#Seq</th>
                    <th className="px-3 py-3 whitespace-nowrap">{t.common.requestId}</th>
                    <th className="px-3 py-3 whitespace-nowrap">{t.common.agent}</th>
                    <th className="px-3 py-3 whitespace-nowrap">{t.common.action}</th>
                    <th className="px-3 py-3 whitespace-nowrap">{t.common.decision}</th>
                    <th className="px-3 py-3 whitespace-nowrap">{isFr ? 'Risque' : 'Risk'}</th>
                    <th className="px-3 py-3 text-end whitespace-nowrap">{t.common.timestamp}</th>
                    <th className="px-2 py-3 text-end">
                      <span className="sr-only">{t.audit.detailsLabel}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredServerEvents.map((evt) => {
                    const isExpanded = expandedId === evt.id;
                    const summary = isFr ? evt.summaryFr : evt.summaryEn;
                    return (
                      <React.Fragment key={evt.id}>
                        <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-3 py-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            #{evt.eventSeq}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs text-blue-600 dark:text-blue-400 whitespace-nowrap">
                            {evt.requestId ?? evt.source}
                          </td>
                          <td className="px-3 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {evt.agentName ?? evt.actorEmail}
                          </td>
                          <td
                            className="px-2.5 py-3 text-slate-600 dark:text-slate-300 max-w-[180px] truncate"
                            title={evt.requestedAction ?? summary}
                          >
                            {evt.requestedAction ?? summary}
                          </td>
                          <td className="px-2.5 py-3 whitespace-nowrap">
                            {evt.decision === 'ALLOW' ||
                            evt.decision === 'BLOCK' ||
                            evt.decision === 'HUMAN APPROVAL REQUIRED' ? (
                              <DecisionBadge decision={evt.decision} compact />
                            ) : (
                              <span className="rounded border border-slate-300 dark:border-slate-700 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                {evt.decision ?? evt.source}
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-3 font-mono text-xs uppercase whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {evt.riskLevel}
                          </td>
                          <td className="px-3 py-3 text-end font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatDateWithLocale(evt.createdAt, {
                              language: settings.language,
                              timezone: settings.timezone,
                              dateFormat: settings.dateFormat,
                              includeTime: true,
                            })}
                          </td>
                          <td className="px-2 py-3 text-end">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : evt.id)}
                              aria-expanded={isExpanded}
                              aria-label={`${t.audit.detailsLabel} ${evt.id}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/70 dark:bg-[#0B1325]/60">
                            <td colSpan={8} className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                              <div>
                                <strong className="text-slate-900 dark:text-white">
                                  {t.audit.detailsLabel}:
                                </strong>{' '}
                                {summary}
                              </div>
                              <div className="flex flex-wrap gap-4 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                <span>Actor: {evt.actorEmail}</span>
                                <span>Source: {evt.source}</span>
                                {evt.executionStatus && <span>Exec: {evt.executionStatus}</span>}
                                <span>prevHash: {evt.prevHash.slice(0, 16)}…</span>
                                <span>eventHash: {evt.eventHash.slice(0, 16)}…</span>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredLogs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.common.noResults}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1325] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-3 whitespace-nowrap">{t.common.requestId}</th>
                  <th className="px-3 py-3 whitespace-nowrap">{t.common.agent}</th>
                  <th className="px-3 py-3 whitespace-nowrap">{t.common.action}</th>
                  <th className="px-3 py-3 whitespace-nowrap">{t.common.decision}</th>
                  <th className="px-3 py-3 whitespace-nowrap">{t.common.rule}</th>
                  <th className="px-3 py-3 text-end whitespace-nowrap">{t.common.timestamp}</th>
                  <th className="px-2 py-3 text-end">
                    <span className="sr-only">{t.audit.detailsLabel}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredLogs.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  const explanation = isFr ? entry.explanationFr : entry.explanationEn;
                  const ruleText =
                    entry.eventType === 'human_approval'
                      ? t.audit.humanApprovedRule
                      : entry.eventType === 'human_rejection'
                        ? t.audit.humanRejectedRule
                        : t.rules[entry.triggeredRule].title;

                  return (
                    <React.Fragment key={entry.id}>
                      <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-3 py-3 font-mono text-xs text-blue-600 dark:text-blue-400 whitespace-nowrap">
                          {entry.requestId}
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {entry.agentName}
                        </td>
                        <td
                          className="px-2.5 py-3 text-slate-600 dark:text-slate-300 max-w-[155px] xl:max-w-[180px] truncate"
                          title={entry.requestedAction}
                        >
                          {entry.requestedAction}
                        </td>
                        <td className="px-2.5 py-3 whitespace-nowrap">
                          <DecisionBadge decision={entry.decision} compact />
                        </td>
                        <td
                          className="px-2.5 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-[170px] xl:max-w-[195px] truncate"
                          title={ruleText}
                        >
                          {ruleText}
                        </td>
                        <td className="px-3 py-3 text-end font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateWithLocale(entry.timestamp, {
                            language: settings.language,
                            timezone: settings.timezone,
                            dateFormat: settings.dateFormat,
                            includeTime: true,
                          })}
                        </td>
                        <td className="px-2 py-3 text-end">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                            aria-expanded={isExpanded}
                            aria-label={`${t.audit.detailsLabel} ${entry.requestId}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/70 dark:bg-[#0B1325]/60">
                          <td colSpan={7} className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            <div className="flex flex-wrap items-center gap-4">
                              <span>
                                <strong className="text-slate-900 dark:text-white">
                                  {t.common.category}:
                                </strong>{' '}
                                {t.categories[entry.category]}
                              </span>
                              {entry.amount > 0 && (
                                <span className="font-mono">
                                  <strong className="font-sans text-slate-900 dark:text-white">
                                    {t.common.amount}:
                                  </strong>{' '}
                                  {formatMoney(entry.amount, activeCurrency, settings.language)}
                                </span>
                              )}
                              <span>
                                <strong className="text-slate-900 dark:text-white">
                                  {t.audit.detailsLabel}:
                                </strong>{' '}
                                {explanation}
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
