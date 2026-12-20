import React, { useEffect, useState } from 'react';
import { Ban, Flag, MessageSquare, Send } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';

interface ConversationRow {
  id: string;
  peer_user_id: string;
  peer_name: string;
  subject: string;
  status: string;
  last_message: string;
  unread_count: number;
}

interface MessageRow {
  id: string;
  sender_user_id: string;
  sender_name: string;
  body: string;
  attachment_name: string;
  created_at: string;
}

export const MessagingPage: React.FC = () => {
  const { user, showToast } = useMoneyFlow();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeStatus, setActiveStatus] = useState('open');
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState('');

  const loadConvs = async () => {
    const res = await apiRequest<{ conversations: ConversationRow[] }>('/api/mf/conversations');
    if (res.ok && res.data?.conversations) {
      setConversations(res.data.conversations);
      if (!activeId && res.data.conversations[0]) {
        setActiveId(res.data.conversations[0].id);
      }
    }
  };

  const loadMsgs = async (convId: string) => {
    const res = await apiRequest<{ messages: MessageRow[]; status: string }>(
      `/api/mf/conversations/${convId}/messages`
    );
    if (res.ok && res.data) {
      setMessages(res.data.messages || []);
      setActiveStatus(res.data.status || 'open');
    }
  };

  useEffect(() => {
    if (user) loadConvs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    if (activeId) loadMsgs(activeId);
  }, [activeId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    const res = await apiRequest(`/api/mf/conversations/${activeId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body: draft }),
    });
    if (!res.ok) {
      showToast(res.error || 'Envoi impossible.', 'error');
      return;
    }
    setDraft('');
    loadMsgs(activeId);
    loadConvs();
  };

  const handleBlock = async () => {
    if (!activeId) return;
    const res = await apiRequest(`/api/mf/conversations/${activeId}/block`, { method: 'POST' });
    if (res.ok) {
      showToast('Conversation bloquée.', 'info');
      setActiveStatus('blocked');
      loadConvs();
    }
  };

  const handleReport = async () => {
    if (!activeId) return;
    const res = await apiRequest('/api/mf/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'conversation',
        targetId: activeId,
        reason: 'Signalement de comportement abusif depuis la messagerie',
      }),
    });
    if (res.ok) showToast('Signalement transmis à l’administration.', 'success');
  };

  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
        Messagerie privée
      </h1>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[480px]">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-3 space-y-1 overflow-y-auto max-h-[560px]">
          {conversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              <MessageSquare className="mx-auto h-8 w-8 text-slate-400 mb-2" />
              Aucune conversation active. Contactez un prestataire depuis la marketplace.
            </div>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveId(c.id)}
                className={`w-full rounded-xl p-3 text-left transition cursor-pointer ${
                  activeId === c.id
                    ? 'bg-[#16C7B2]/15 border border-[#16C7B2]/40'
                    : 'hover:bg-slate-50 dark:hover:bg-white/5 border border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm truncate">{c.peer_name}</span>
                  {c.unread_count > 0 && (
                    <span className="rounded-full bg-[#D9AD57] px-1.5 py-0.5 text-[10px] font-bold text-[#101B35]">
                      {c.unread_count}
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-semibold text-[#16C7B2] truncate">{c.subject}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {c.last_message || 'Nouvelle conversation'}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] flex flex-col max-h-[560px]">
          {!activeId ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 p-8">
              Sélectionnez une conversation pour afficher les messages.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 px-4 py-3">
                <span className="font-bold text-sm">
                  {conversations.find((c) => c.id === activeId)?.peer_name || 'Discussion'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReport}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-xs font-semibold hover:text-[#D9AD57] cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Signaler
                  </button>
                  <button
                    type="button"
                    onClick={handleBlock}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-semibold text-rose-500 cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Bloquer
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">Aucun message envoyé.</p>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_user_id === user?.id;
                    return (
                      <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${
                            isMine
                              ? 'bg-[#16C7B2] text-[#101B35] font-medium'
                              : 'bg-slate-100 dark:bg-[#101B35] text-[#172033] dark:text-white'
                          }`}
                        >
                          <p>{m.body}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSend}
                className="border-t border-slate-200 dark:border-white/10 p-3 flex items-center gap-2"
              >
                <input
                  disabled={activeStatus === 'blocked'}
                  placeholder={
                    activeStatus === 'blocked'
                      ? 'Cette conversation est bloquée.'
                      : 'Écrire un message...'
                  }
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={activeStatus === 'blocked' || !draft.trim()}
                  className="inline-flex items-center justify-center rounded-xl bg-[#16C7B2] px-4 py-2 text-sm font-extrabold text-[#101B35] disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
