import React, { useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Mail,
  MessageSquareCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { formatDateWithLocale } from '../../../shared/i18n';
import { apiRequest } from '../../lib/apiClient';
import { useNexus } from '../../state/NexusContext';
import type {
  AuthServiceDiagnosticStatus,
  AuthServicesDiagnosticsReport,
} from '../../types/nexus';

interface Props {
  diagnostics: AuthServicesDiagnosticsReport | null;
  loading: boolean;
  probing: boolean;
  onRefresh: (probeExternal?: boolean) => Promise<void>;
  onFeedback: (msg: { type: 'ok' | 'err'; text: string } | null) => void;
}

const STATUS_META: Record<
  AuthServiceDiagnosticStatus,
  {
    labelFr: string;
    labelEn: string;
    textClass: string;
    borderClass: string;
    bgClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  operational: {
    labelFr: 'Opérationnel',
    labelEn: 'Operational',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    borderClass: 'border-emerald-500/40',
    bgClass: 'bg-emerald-500/10',
    Icon: CheckCircle2,
  },
  unconfigured: {
    labelFr: 'Non configuré',
    labelEn: 'Not configured',
    textClass: 'text-amber-700 dark:text-amber-300',
    borderClass: 'border-amber-500/40',
    bgClass: 'bg-amber-500/10',
    Icon: AlertCircle,
  },
  error: {
    labelFr: 'En erreur',
    labelEn: 'Error',
    textClass: 'text-rose-700 dark:text-rose-300',
    borderClass: 'border-rose-500/40',
    bgClass: 'bg-rose-500/10',
    Icon: XCircle,
  },
};

function getServiceIcon(id: string): React.ComponentType<{ className?: string }> {
  switch (id) {
    case 'cloudflare_d1':
      return Database;
    case 'auth_sessions':
      return ShieldCheck;
    case 'email_resend':
      return Mail;
    case 'sms_provider':
      return MessageSquareCode;
    default:
      return KeyRound;
  }
}

export const AuthDiagnosticsSection: React.FC<Props> = ({
  diagnostics,
  loading,
  probing,
  onRefresh,
  onFeedback,
}) => {
  const { settings } = useNexus();
  const isFr = settings.language === 'fr';

  const [testChannel, setTestChannel] = useState<'email' | 'sms'>('email');
  const [testRecipient, setTestRecipient] = useState('');
  const [testingSend, setTestingSend] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    status?: number;
    code?: string;
    text: string;
  } | null>(null);
  const [copiedCmds, setCopiedCmds] = useState(false);

  const handleRealDeliveryTest = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);
    setTestResult(null);
    const recipient = testRecipient.trim();
    if (!recipient) {
      setTestResult({
        ok: false,
        text: isFr ? 'Saisissez un destinataire valide.' : 'Enter a valid recipient.',
      });
      return;
    }

    setTestingSend(true);
    const res = await apiRequest<{
      ok?: boolean;
      status?: string;
      provider?: string;
      detail?: string;
    }>('/api/owner/auth-diagnostics/test', {
      method: 'POST',
      body: JSON.stringify({ channel: testChannel, recipient }),
      lang: settings.language,
    });
    setTestingSend(false);

    if (!res.ok) {
      const msg = res.error ?? (isFr ? 'Échec du test d’envoi réel.' : 'Real delivery test failed.');
      setTestResult({ ok: false, status: res.status, code: res.code, text: msg });
      onFeedback({ type: 'err', text: msg });
    } else {
      const msg =
        res.data?.detail ??
        (isFr
          ? `Envoi réel accepté (${res.data?.provider ?? testChannel}).`
          : `Real delivery accepted (${res.data?.provider ?? testChannel}).`);
      setTestResult({ ok: true, status: 200, text: msg });
      onFeedback({ type: 'ok', text: msg });
    }
    await onRefresh(false);
  };

  const handleCopySecrets = async () => {
    if (!diagnostics?.cloudflareSecretsCommands?.length) return;
    try {
      await navigator.clipboard.writeText(diagnostics.cloudflareSecretsCommands.join('\n'));
      setCopiedCmds(true);
      window.setTimeout(() => setCopiedCmds(false), 2000);
    } catch {
      setCopiedCmds(false);
    }
  };

  if (loading && !diagnostics) {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 text-sm text-slate-500">
        {isFr
          ? 'Analyse de Cloudflare D1, des sessions et des passerelles E-mail / SMS en cours…'
          : 'Inspecting Cloudflare D1, sessions, and Email / SMS gateways…'}
      </div>
    );
  }

  if (!diagnostics) {
    return (
      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
        <span>
          {isFr
            ? 'Impossible de charger le diagnostic d’authentification.'
            : 'Unable to load authentication diagnostics.'}
        </span>
        <button
          type="button"
          onClick={() => void onRefresh(false)}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
        >
          {isFr ? 'Réessayer' : 'Retry'}
        </button>
      </div>
    );
  }

  const overallMeta = STATUS_META[diagnostics.overallStatus];
  const OverallIcon = overallMeta.Icon;

  return (
    <div className="space-y-6">
      {/* Header & Live Verification Action */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="h-5 w-5 text-blue-500" aria-hidden="true" />
                <span>
                  {isFr
                    ? 'Diagnostic des services d’authentification'
                    : 'Authentication Services Diagnostics'}
                </span>
              </h2>
              <span
                data-testid="auth-diag-overall-status"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${overallMeta.borderClass} ${overallMeta.bgClass} ${overallMeta.textClass}`}
              >
                <OverallIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isFr ? overallMeta.labelFr : overallMeta.labelEn}</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isFr
                ? 'État réel calculé côté serveur sans aucune simulation ni génération de code fictif.'
                : 'Real server-side health without any simulated sends or fabricated verification codes.'}{' '}
              · Runtime: <code className="font-mono">{diagnostics.runtime}</code> · DB:{' '}
              <code className="font-mono">{diagnostics.databaseKind}</code> ·{' '}
              {formatDateWithLocale(diagnostics.checkedAt, {
                language: settings.language,
                timezone: settings.timezone,
                dateFormat: settings.dateFormat,
                includeTime: true,
              })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={probing}
              onClick={() => void onRefresh(true)}
              data-testid="auth-diag-live-probe-btn"
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>
                {probing
                  ? isFr
                    ? 'Vérification API en cours…'
                    : 'Probing APIs…'
                  : isFr
                    ? 'Vérifier Resend / Twilio en direct'
                    : 'Probe Resend / Twilio Live'}
              </span>
            </button>
          </div>
        </div>

        {/* Real Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isFr ? 'Comptes en base D1/SQL' : 'Users in D1/SQL'}
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {diagnostics.metrics.usersTotal}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {diagnostics.metrics.verifiedUsersTotal} {isFr ? 'vérifié(s)' : 'verified'}
            </div>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isFr ? 'Sessions HMAC actives' : 'Active HMAC Sessions'}
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {diagnostics.metrics.activeSessions}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {diagnostics.metrics.activeRateLimitBlocks} {isFr ? 'blocage(s) actifs' : 'rate-limit blocks'}
            </div>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isFr ? 'Codes envoyés (API 2xx)' : 'Sent via Provider (2xx)'}
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {diagnostics.metrics.deliverySentCount}
            </div>
            <div className="text-[11px] text-slate-500">
              {isFr ? 'Confirmés par Resend / Brevo / SMS' : 'Confirmed by Resend / Brevo / SMS'}
            </div>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isFr ? 'Échecs / Non configurés' : 'Failed / Unconfigured'}
            </div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {diagnostics.metrics.deliveryFailedCount} / {diagnostics.metrics.deliveryUnconfiguredCount}
            </div>
            <div className="text-[11px] text-slate-500">
              {isFr ? 'Erreurs API / Clés absentes' : 'Provider errors / Missing keys'}
            </div>
          </div>
        </div>
      </section>

      {/* 5 Core Auth Services Status Breakdown */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            {isFr
              ? 'État détaillé par composant d’authentification'
              : 'Component-by-Component Auth Readiness'}
          </h3>
          <span className="font-mono text-[11px] text-slate-500">
            {diagnostics.probedExternal
              ? isFr
                ? 'Vérification API distante effectuée'
                : 'Live remote API check completed'
              : isFr
                ? 'État configuration + journaux SQL'
                : 'Config & SQL log state'}
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {diagnostics.services.map((svc) => {
            const meta = STATUS_META[svc.status];
            const StatusIcon = meta.Icon;
            const SvcIcon = getServiceIcon(svc.id);
            return (
              <div
                key={svc.id}
                data-testid={`auth-diag-service-${svc.id}`}
                className="p-5 flex flex-col md:flex-row md:items-start md:justify-between gap-4"
              >
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <SvcIcon className="h-4 w-4 text-blue-500 shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">
                      {svc.label}
                    </span>
                    <code className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      [{svc.provider}]
                    </code>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {svc.summary}
                  </p>
                  {svc.warning && (
                    <div className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                      {svc.warning}
                    </div>
                  )}
                  {svc.missingKeys.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      <span className="font-medium">
                        {isFr ? 'Variables requises :' : 'Required variables:'}
                      </span>{' '}
                      <code className="font-mono text-amber-700 dark:text-amber-300">
                        {svc.missingKeys.join(', ')}
                      </code>
                    </div>
                  )}
                  {svc.lastErrorDetail && svc.status === 'error' && (
                    <div className="text-xs font-mono text-rose-600 dark:text-rose-400">
                      {svc.lastErrorDetail}
                    </div>
                  )}
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${meta.borderClass} ${meta.bgClass} ${meta.textClass}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isFr ? meta.labelFr : meta.labelEn}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two Columns: Real Test Send + Env Var Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Real Delivery Test */}
        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <Send className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {isFr ? 'Test d’envoi réel (E-mail / SMS)' : 'Live Delivery Test (Email / SMS)'}
            </h3>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {isFr
              ? 'Déclenche un appel réel vers Resend/Brevo ou Twilio/Webhook uniquement si les identifiants sont présents côté serveur. Si un fournisseur manque, le serveur renvoie HTTP 503 sans aucune simulation ni code inventé.'
              : 'Executes a real request to Resend/Brevo or Twilio/Webhook only when server credentials are present. Missing providers strictly return HTTP 503 with zero simulation or fabricated codes.'}
          </p>

          <form onSubmit={handleRealDeliveryTest} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isFr ? 'Canal de test' : 'Channel'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTestChannel('email');
                    setTestResult(null);
                  }}
                  className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                    testChannel === 'email'
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  E-mail (Resend / Brevo)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTestChannel('sms');
                    setTestResult(null);
                  }}
                  className={`rounded-md border px-3 py-2 text-xs font-semibold ${
                    testChannel === 'sms'
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  SMS (Twilio / Webhook)
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-diag-test-recipient"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                {testChannel === 'email'
                  ? isFr
                    ? 'Adresse e-mail destinataire'
                    : 'Recipient email address'
                  : isFr
                    ? 'Numéro SMS international (E.164)'
                    : 'International SMS phone (E.164)'}
              </label>
              <input
                id="auth-diag-test-recipient"
                type="text"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder={testChannel === 'email' ? 'admin@votre-entreprise.com' : '+221770000000'}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={testingSend}
              data-testid="auth-diag-test-submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {testingSend
                  ? isFr
                    ? 'Envoi en cours…'
                    : 'Sending…'
                  : isFr
                    ? 'Tester l’envoi réel'
                    : 'Run Real Delivery Test'}
              </span>
            </button>
          </form>

          {testResult && (
            <div
              role="status"
              data-testid="auth-diag-test-result"
              className={`rounded-md border p-3 text-xs space-y-1 ${
                testResult.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              }`}
            >
              <div className="font-mono font-semibold">
                {testResult.status ? `HTTP ${testResult.status}` : ''}{' '}
                {testResult.code ? `· ${testResult.code}` : ''}
              </div>
              <div>{testResult.text}</div>
            </div>
          )}
        </section>

        {/* Env Checklist (boolean presence only) */}
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-violet-500" aria-hidden="true" />
              <span>
                {isFr
                  ? 'Variables serveur (présence vérifiée sans exposer les secrets)'
                  : 'Server Environment Checklist (Presence Only)'}
              </span>
            </h3>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {diagnostics.envChecklist.map((entry) => (
              <div key={entry.key} className="px-5 py-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono font-semibold text-slate-900 dark:text-white">
                      {entry.key}
                    </code>
                    <span className="font-mono text-[10px] uppercase text-slate-500">
                      {entry.category}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{entry.requiredFor}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{entry.note}</div>
                </div>
                <span
                  className={`shrink-0 inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    entry.present
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {entry.present
                    ? isFr
                      ? 'Configuré'
                      : 'Set'
                    : isFr
                      ? 'Absent'
                      : 'Missing'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Cloudflare Workers Secrets Guide */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {isFr
                ? 'Procédure officielle : Configurer les secrets dans Cloudflare Workers'
                : 'Cloudflare Workers Secrets Setup Guide'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySecrets()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
          >
            {copiedCmds ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {copiedCmds
                ? isFr
                  ? 'Commandes copiées'
                  : 'Copied'
                : isFr
                  ? 'Copier les commandes CLI'
                  : 'Copy CLI Commands'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="font-semibold text-slate-900 dark:text-white">
              {isFr ? 'Option 1 — Via Wrangler CLI (recommandé)' : 'Option 1 — Via Wrangler CLI (Recommended)'}
            </div>
            <pre className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 p-3.5 font-mono text-[11px] text-slate-100 leading-relaxed">
              <code>{diagnostics.cloudflareSecretsCommands.join('\n')}</code>
            </pre>
          </div>

          <div className="space-y-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4">
            <div className="font-semibold text-slate-900 dark:text-white">
              {isFr
                ? 'Option 2 — Via Cloudflare Dashboard (Production)'
                : 'Option 2 — Via Cloudflare Dashboard (Production)'}
            </div>
            <ol className="list-decimal ps-4 space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>
                {isFr
                  ? 'Ouvrez Cloudflare Dashboard → Workers & Pages → nexus-ai-gateway.'
                  : 'Open Cloudflare Dashboard → Workers & Pages → nexus-ai-gateway.'}
              </li>
              <li>
                {isFr
                  ? 'Allez dans Settings → Variables and Secrets (section Production).'
                  : 'Go to Settings → Variables and Secrets (Production environment).'}
              </li>
              <li>
                {isFr
                  ? 'Ajoutez RESEND_API_KEY (Type: Secret) puis MAIL_FROM (ex. NEXUS AI GATEWAY <security@votre-domaine.com> avec domaine vérifié dans Resend).'
                  : 'Add RESEND_API_KEY (Type: Secret) and MAIL_FROM (e.g. NEXUS AI GATEWAY <security@your-domain.com> verified in Resend).'}
              </li>
              <li>
                {isFr
                  ? 'Pour les SMS réels, ajoutez TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN et TWILIO_FROM_NUMBER (ou SMS_WEBHOOK_URL + SMS_WEBHOOK_AUTH_TOKEN).'
                  : 'For real SMS delivery, add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER (or SMS_WEBHOOK_URL + SMS_WEBHOOK_AUTH_TOKEN).'}
              </li>
              <li>
                {isFr
                  ? 'Vérifiez que ALLOW_DEV_MAIL_PREVIEW vaut "false" puis cliquez sur « Vérifier Resend / Twilio en direct » ci-dessus.'
                  : 'Ensure ALLOW_DEV_MAIL_PREVIEW is "false", then click "Probe Resend / Twilio Live" above.'}
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Recent Auth Verification Delivery Logs */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            {isFr
              ? `Derniers journaux d’envoi OTP (${diagnostics.recentDeliveryLogs.length})`
              : `Recent OTP Delivery Logs (${diagnostics.recentDeliveryLogs.length})`}
          </h3>
          <span className="text-[11px] text-slate-500">
            {isFr ? 'Destinataires masqués · Aucun code en clair' : 'Masked recipients · Zero plaintext codes'}
          </span>
        </div>

        {diagnostics.recentDeliveryLogs.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">
            {isFr
              ? 'Aucune tentative d’envoi OTP journalisée pour le moment.'
              : 'No OTP delivery attempts logged yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{isFr ? 'Date' : 'Date'}</th>
                  <th className="px-4 py-2.5 font-medium">{isFr ? 'Type' : 'Type'}</th>
                  <th className="px-4 py-2.5 font-medium">{isFr ? 'Destinataire' : 'Recipient'}</th>
                  <th className="px-4 py-2.5 font-medium">{isFr ? 'Fournisseur' : 'Provider'}</th>
                  <th className="px-4 py-2.5 font-medium">{isFr ? 'Statut' : 'Status'}</th>
                  <th className="px-4 py-2.5 font-medium">{isFr ? 'Détail' : 'Detail'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {diagnostics.recentDeliveryLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-[11px] text-slate-500">
                      {formatDateWithLocale(log.createdAt, {
                        language: settings.language,
                        timezone: settings.timezone,
                        dateFormat: settings.dateFormat,
                        includeTime: true,
                      })}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {log.codeType}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-900 dark:text-white">
                      {log.maskedRecipient}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {log.channel} / {log.provider}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      <span
                        className={
                          log.status === 'sent' || log.status === 'delivered'
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : log.status === 'failed'
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : 'text-amber-600 dark:text-amber-400 font-semibold'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 max-w-md truncate">
                      {log.errorDetail}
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
