import React, { useState } from 'react';
import { Bell, Mail, Send } from 'lucide-react';
import { formatDateWithLocale } from '../../../shared/i18n';
import { apiRequest } from '../../lib/apiClient';
import type {
  CentralNotificationRecord,
  Language,
  VerificationDeliveryLogRecord,
} from '../../types/nexus';

interface Props {
  lang: Language;
  verificationLogs: VerificationDeliveryLogRecord[];
  centralNotifications: CentralNotificationRecord[];
  onRefresh: () => Promise<void>;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

export const CodesAndNotificationsSection: React.FC<Props> = ({
  lang,
  verificationLogs,
  centralNotifications,
  onRefresh,
  onFeedback,
}) => {
  const isFr = lang === 'fr';
  const testChannel: 'email' = 'email';
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [notifCategory, setNotifCategory] = useState('ALL');

  const handleTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTest(true);
    onFeedback(null);
    const res = await apiRequest<{ detail?: string }>('/api/owner/verification-logs/test', {
      method: 'POST',
      body: JSON.stringify({ channel: testChannel, recipient: testRecipient }),
      lang,
    });
    setSendingTest(false);
    if (!res.ok) {
      onFeedback({ type: 'err', text: res.error ?? 'Échec du test réel d’envoi.' });
    } else {
      onFeedback({ type: 'ok', text: res.data?.detail ?? 'Test réel envoyé.' });
    }
    await onRefresh();
  };

  const filteredLogs = verificationLogs.filter((l) =>
    statusFilter === 'ALL' ? true : l.status === statusFilter
  );
  const filteredEvents = centralNotifications.filter((ev) =>
    notifCategory === 'ALL' ? true : ev.category === notifCategory
  );

  return (
    <div className="space-y-6">
      {/* Real Verification Code Delivery Test + Logs */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Mail className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <span>
                {isFr
                  ? `Journal des codes de vérification (${filteredLogs.length})`
                  : `Verification Code Delivery Ledger (${filteredLogs.length})`}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isFr
                ? 'Traçabilité stricte sans aucun code OTP en clair exposé ni stocké.'
                : 'Strict delivery audit without storing or exposing plaintext OTP codes.'}
            </p>
          </div>

          <select
            aria-label={isFr ? 'Statut envoi' : 'Delivery status'}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 text-xs self-start"
          >
            <option value="ALL">{isFr ? 'Tous les statuts' : 'All statuses'}</option>
            <option value="sent">sent</option>
            <option value="delivered">delivered</option>
            <option value="provider_not_configured">provider_not_configured</option>
            <option value="preview_only">preview_only</option>
            <option value="failed">failed</option>
          </select>
        </div>

        {/* Real delivery test form ("Tester l'envoi" — Email only) */}
        <div className="space-y-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3 text-xs">
          <form onSubmit={handleTestSend} className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label={isFr ? 'Canal de test' : 'Test channel'}
              value={testChannel}
              disabled
              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2.5 py-2"
            >
              <option value="email">E-mail (Resend / Brevo)</option>
              <option value="sms" disabled>SMS (indisponible)</option>
            </select>
            <input
              type="email"
              required
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              placeholder="admin@entreprise.sn"
              className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 font-mono"
            />
            <button
              type="submit"
              disabled={sendingTest}
              className="inline-flex items-center justify-center gap-1.5 rounded bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{sendingTest ? '...' : isFr ? 'Tester l’envoi e-mail' : 'Test Email Send'}</span>
            </button>
          </form>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isFr
              ? 'Vérification par SMS indisponible. Utilisez votre adresse email.'
              : 'SMS verification unavailable. Please use your email address.'}
          </p>
        </div>

        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 pe-3">{isFr ? 'Date' : 'Date'}</th>
                <th className="py-2 pe-3">{isFr ? 'Type' : 'Type'}</th>
                <th className="py-2 pe-3">{isFr ? 'Canal' : 'Channel'}</th>
                <th className="py-2 pe-3">{isFr ? 'Destinataire masqué' : 'Masked Recipient'}</th>
                <th className="py-2 pe-3">{isFr ? 'Prestataire / Statut' : 'Provider / Status'}</th>
                <th className="py-2">{isFr ? 'Détail' : 'Detail'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-500">
                    {isFr ? 'Aucun envoi journalisé pour le moment.' : 'No verification logs yet.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pe-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateWithLocale(l.createdAt, { language: lang, includeTime: true })}
                    </td>
                    <td className="py-2 pe-3 font-mono">{l.codeType}</td>
                    <td className="py-2 pe-3">{l.channel}</td>
                    <td className="py-2 pe-3 font-mono">{l.maskedRecipient}</td>
                    <td
                      className={`py-2 pe-3 font-mono font-semibold ${
                        l.status === 'sent' || l.status === 'delivered'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : l.status === 'failed'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {l.provider} · {l.status}
                    </td>
                    <td className="py-2 text-slate-600 dark:text-slate-300">{l.errorDetail || 'OK'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Central Notification Events & Multi-Channel Deliveries */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Bell className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <span>
              {isFr
                ? `Centre centralisé d’événements & notifications (${filteredEvents.length})`
                : `Centralized Notification Ledger (${filteredEvents.length})`}
            </span>
          </h2>

          <select
            aria-label={isFr ? 'Catégorie notification' : 'Notification category'}
            value={notifCategory}
            onChange={(e) => setNotifCategory(e.target.value)}
            className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 text-xs self-start"
          >
            <option value="ALL">{isFr ? 'Toutes catégories' : 'All categories'}</option>
            <option value="users">users</option>
            <option value="clients">clients</option>
            <option value="finances">finances</option>
            <option value="ai_agents">ai_agents</option>
            <option value="technical">technical</option>
            <option value="security">security</option>
          </select>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-2">
          {filteredEvents.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isFr ? 'Aucun événement centralisé enregistré.' : 'No central notifications yet.'}
            </p>
          ) : (
            filteredEvents.map((ev) => (
              <div
                key={ev.id}
                className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
                  <span>
                    {ev.category} · {ev.severity.toUpperCase()} · {ev.eventType}
                  </span>
                  <span>{formatDateWithLocale(ev.createdAt, { language: lang, includeTime: true })}</span>
                </div>
                <div className="font-semibold text-slate-900 dark:text-white">{ev.title}</div>
                <div className="text-slate-600 dark:text-slate-300">{ev.body}</div>
                {ev.deliveries.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-1.5 font-mono text-[11px] text-slate-500 space-y-0.5">
                    {ev.deliveries.map((d) => (
                      <div key={d.id}>
                        {d.channel} ({d.provider}) → {d.maskedTarget} :{' '}
                        <span
                          className={
                            d.status === 'sent' || d.status === 'delivered'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : d.status === 'failed'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {d.status}
                        </span>
                        {d.errorDetail ? ` — ${d.errorDetail}` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
