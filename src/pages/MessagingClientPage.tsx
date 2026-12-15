import React, { useCallback, useEffect, useState } from 'react';
import {
  Lock,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { formatDateWithLocale } from '../../shared/i18n';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type {
  ConversationRecord,
  MessageAttachment,
  MessageRecord,
} from '../types/nexus';

interface MessagingAccessInfo {
  canMessage: boolean;
  reasonCode: 'APPROVED' | 'NOT_APPROVED' | 'SUSPENDED' | 'REVOKED';
  messageFr: string;
  messageEn: string;
  approvedClientStatus?: string;
}

export const MessagingClientPage: React.FC = () => {
  const { user, workspaceMode, activeOrganizationId, settings, navigate } = useNexus();
  const isFr = settings.language === 'fr';

  // Selective contact intake form state
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [companyName, setCompanyName] = useState(user?.organization ?? '');
  const [sector, setSector] = useState('technology');
  const [country, setCountry] = useState('SN');
  const [estimatedAgents, setEstimatedAgents] = useState('3');
  const [needSummary, setNeedSummary] = useState('');
  const [contactResult, setContactResult] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [submittingContact, setSubmittingContact] = useState(false);

  // Private approved client messaging state
  const [access, setAccess] = useState<MessagingAccessInfo | null>(null);
  const [conversations, setConversations] = useState<
    Array<{ conversation: ConversationRecord; messages: MessageRecord[] }>
  >([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [newSubject, setNewSubject] = useState('');
  const [newBody, setNewBody] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [msgFeedback, setMsgFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      setFullName((prev) => prev || user.fullName);
      setEmail((prev) => prev || user.email);
      setCompanyName((prev) => prev || user.organization);
    }
  }, [user]);

  const loadMessaging = useCallback(async () => {
    if (!user || workspaceMode !== 'account') {
      setAccess(null);
      setConversations([]);
      return;
    }
    const accessRes = await apiRequest<{ access?: MessagingAccessInfo }>('/api/messaging/access', {
      method: 'GET',
      lang: settings.language,
    });
    if (accessRes.ok && accessRes.data?.access) {
      setAccess(accessRes.data.access);
      if (accessRes.data.access.canMessage) {
        const convRes = await apiRequest<{
          conversations?: Array<{ conversation: ConversationRecord; messages: MessageRecord[] }>;
        }>('/api/messaging/conversations', { method: 'GET', lang: settings.language });
        if (convRes.ok && convRes.data?.conversations) {
          setConversations(convRes.data.conversations);
          setSelectedConvId((prev) =>
            prev && convRes.data!.conversations!.some((c) => c.conversation.id === prev)
              ? prev
              : convRes.data!.conversations![0]?.conversation.id ?? null
          );
        }
      }
    }
  }, [user, workspaceMode, settings.language]);

  useEffect(() => {
    void loadMessaging();
  }, [loadMessaging]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'application/pdf', 'text/plain'];
    if (!allowed.includes(file.type)) {
      setMsgFeedback({
        type: 'err',
        text: isFr
          ? 'Format autorisé uniquement : PNG, JPEG, PDF ou TXT.'
          : 'Allowed formats only: PNG, JPEG, PDF, or TXT.',
      });
      return;
    }
    if (file.size > 64 * 1024) {
      setMsgFeedback({
        type: 'err',
        text: isFr ? 'Pièce jointe limitée à 64 Ko.' : 'Attachment limited to 64 KB.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachments([
        {
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          contentPreview: typeof reader.result === 'string' ? reader.result.slice(0, 64000) : undefined,
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactResult(null);
    setSubmittingContact(true);
    const res = await apiRequest<{ contactRequest?: { id: string; status: string } }>(
      '/api/contact-requests',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          companyName,
          sector,
          country,
          estimatedAgents: Number(estimatedAgents) || 1,
          needSummary,
        }),
        lang: settings.language,
      }
    );
    setSubmittingContact(false);
    if (!res.ok) {
      setContactResult({ type: 'err', text: res.error ?? 'Envoi refusé.' });
      return;
    }
    setNeedSummary('');
    setContactResult({
      type: 'ok',
      text: isFr
        ? `Demande enregistrée (${res.data?.contactRequest?.id ?? ''}). La direction NEXUS l’examinera avant toute activation de messagerie.`
        : `Request recorded (${res.data?.contactRequest?.id ?? ''}). NEXUS leadership will review it before unlocking messaging.`,
    });
  };

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsgFeedback(null);
    const res = await apiRequest<{ conversation?: ConversationRecord }>(
      '/api/messaging/conversations',
      {
        method: 'POST',
        body: JSON.stringify({
          subject: newSubject,
          body: newBody,
          organizationId: activeOrganizationId,
          attachments,
        }),
        lang: settings.language,
      }
    );
    if (!res.ok) {
      setMsgFeedback({ type: 'err', text: res.error ?? 'Envoi refusé.' });
      return;
    }
    setNewSubject('');
    setNewBody('');
    setAttachments([]);
    await loadMessaging();
    if (res.data?.conversation) {
      setSelectedConvId(res.data.conversation.id);
    }
    setMsgFeedback({ type: 'ok', text: isFr ? 'Message envoyé à la direction NEXUS.' : 'Message sent.' });
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConvId) return;
    setMsgFeedback(null);
    const res = await apiRequest(
      `/api/messaging/conversations/${encodeURIComponent(selectedConvId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ body: replyBody, attachments }),
        lang: settings.language,
      }
    );
    if (!res.ok) {
      setMsgFeedback({ type: 'err', text: res.error ?? 'Envoi impossible.' });
      return;
    }
    setReplyBody('');
    setAttachments([]);
    await loadMessaging();
  };

  const activeThread = conversations.find((c) => c.conversation.id === selectedConvId) ?? conversations[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isFr ? 'Contact Entreprise & Messagerie Privée' : 'Enterprise Contact & Private Messaging'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isFr
              ? 'Demande qualifiée avec modération sélective et messagerie interne chiffrée réservée aux clients validés.'
              : 'Qualified contact intake with selective review and encrypted internal messaging reserved for approved clients.'}
          </p>
        </div>

        {user && workspaceMode === 'account' && (
          <button
            type="button"
            onClick={() => void loadMessaging()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
          </button>
        )}
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
        <span>
          {isFr
            ? 'Confidentialité stricte : les échanges professionnels passent exclusivement par cette messagerie interne NEXUS. Aucun numéro personnel du fondateur n’est rendu public.'
            : 'Strict privacy: all business communication happens exclusively inside this internal NEXUS portal. No personal founder phone number is ever exposed.'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Selective Contact Form */}
        <form
          onSubmit={handleSubmitContact}
          className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3.5 self-start"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {isFr ? 'Demande de contact qualifiée' : 'Submit Enterprise Contact Request'}
          </h2>

          {contactResult && (
            <div
              role={contactResult.type === 'err' ? 'alert' : 'status'}
              className={`rounded border px-3 py-2.5 text-xs ${
                contactResult.type === 'err'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {contactResult.text}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {isFr ? 'Nom complet' : 'Full Name'}
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'E-mail professionnel' : 'Work Email'}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Entreprise' : 'Company'}
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Secteur' : 'Sector'}
              </label>
              <input
                type="text"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Pays' : 'Country'}
              </label>
              <input
                type="text"
                maxLength={4}
                value={country}
                onChange={(e) => setCountry(e.target.value.toUpperCase())}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Agents IA' : 'AI Agents'}
              </label>
              <input
                type="number"
                min={1}
                max={1000}
                value={estimatedAgents}
                onChange={(e) => setEstimatedAgents(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              {isFr ? 'Besoin entreprise (min 15 caractères)' : 'Business Need Summary (min 15 chars)'}
            </label>
            <textarea
              rows={4}
              required
              value={needSummary}
              onChange={(e) => setNeedSummary(e.target.value)}
              placeholder={
                isFr
                  ? 'Décrivez vos cas d’usage, politiques de sécurité souhaitées et volumes...'
                  : 'Describe your AI governance use cases, security controls, and volume...'
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submittingContact}
            className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {submittingContact
              ? isFr ? 'Transmission...' : 'Submitting...'
              : isFr ? 'Envoyer la demande de contact' : 'Submit Contact Request'}
          </button>
        </form>

        {/* Private Messaging Portal */}
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <MessageSquare className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? 'Messagerie Privée Clients Validés' : 'Private Approved-Client Messaging'}
            </h2>
          </div>

          {!user || workspaceMode !== 'account' ? (
            <div className="space-y-3 py-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              <p>
                {isFr
                  ? 'Connectez-vous à votre compte NEXUS pour vérifier votre éligibilité à la messagerie directe avec la direction.'
                  : 'Sign in to your NEXUS account to verify eligibility for direct messaging.'}
              </p>
              <button
                type="button"
                onClick={() => navigate('account')}
                className="rounded-md bg-slate-900 dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {isFr ? 'Connexion / Mon compte' : 'Sign In / My Account'}
              </button>
            </div>
          ) : !access?.canMessage ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 space-y-2 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2 font-semibold">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isFr ? 'Accès messagerie directe verrouillé' : 'Direct Messaging Locked'}
                </span>
              </div>
              <p>{access ? (isFr ? access.messageFr : access.messageEn) : '...'}</p>
            </div>
          ) : (
            <div className="space-y-5">
              {msgFeedback && (
                <div
                  role={msgFeedback.type === 'err' ? 'alert' : 'status'}
                  className={`rounded border px-3 py-2 text-xs ${
                    msgFeedback.type === 'err'
                      ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {msgFeedback.text}
                </div>
              )}

              {/* Existing threads */}
              {conversations.length > 0 && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="md:col-span-5 space-y-2">
                    {conversations.map(({ conversation }) => (
                      <button
                        key={conversation.id}
                        type="button"
                        onClick={() => setSelectedConvId(conversation.id)}
                        className={`w-full text-start rounded border p-2.5 text-xs ${
                          activeThread?.conversation.id === conversation.id
                            ? 'border-blue-500 bg-blue-500/10'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A]'
                        }`}
                      >
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {conversation.subject}
                        </div>
                        <div className="mt-1 font-mono text-[10px] text-slate-500">
                          {conversation.status} ·{' '}
                          {formatDateWithLocale(conversation.lastMessageAt, {
                            language: settings.language,
                            timezone: settings.timezone,
                            dateFormat: settings.dateFormat,
                            includeTime: true,
                          })}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="md:col-span-7 space-y-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
                    {activeThread && (
                      <>
                        <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                          {activeThread.messages.map((m) => (
                            <div
                              key={m.id}
                              className={`rounded p-2.5 text-xs ${
                                m.senderRole === 'client'
                                  ? 'bg-blue-600/15 text-slate-900 dark:text-slate-100 ms-4'
                                  : 'bg-white dark:bg-[#0E1729] border border-slate-200 dark:border-slate-800 me-4'
                              }`}
                            >
                              <div className="flex justify-between gap-2 text-[10px] font-mono text-slate-500 mb-1">
                                <span>
                                  {m.senderRole === 'owner'
                                    ? isFr ? 'Direction NEXUS' : 'NEXUS Direction'
                                    : m.senderName || (isFr ? 'Vous' : 'You')}
                                </span>
                                <span>
                                  {formatDateWithLocale(m.createdAt, {
                                    language: settings.language,
                                    timezone: settings.timezone,
                                    dateFormat: settings.dateFormat,
                                    includeTime: true,
                                  })}
                                </span>
                              </div>
                              <p className="whitespace-pre-wrap">{m.body}</p>
                              {m.attachments.length > 0 && (
                                <div className="mt-1.5 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                                  📎 {m.attachments.map((a) => a.name).join(', ')}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        <form onSubmit={handleReply} className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <textarea
                            rows={2}
                            required
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            placeholder={isFr ? 'Votre réponse...' : 'Write a reply...'}
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                              <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{attachments[0]?.name || (isFr ? 'Joindre (64Ko max)' : 'Attach (64KB max)')}</span>
                              <input type="file" onChange={handleFileChange} className="sr-only" />
                            </label>
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                            >
                              <Send className="h-3 w-3" aria-hidden="true" />
                              <span>{isFr ? 'Répondre' : 'Reply'}</span>
                            </button>
                          </div>
                        </form>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* New conversation */}
              <form
                onSubmit={handleCreateConversation}
                className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5"
              >
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isFr ? 'Démarrer un nouveau fil privé' : 'Start New Private Conversation'}
                </div>
                <input
                  type="text"
                  required
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder={isFr ? 'Sujet du message' : 'Subject'}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <textarea
                  rows={2}
                  required
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder={isFr ? 'Votre message à la direction NEXUS...' : 'Your message to NEXUS leadership...'}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  {isFr ? 'Envoyer le nouveau message' : 'Send New Message'}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
