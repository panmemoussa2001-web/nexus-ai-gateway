import React, { useEffect, useState } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';

const AI_TASKS = [
  { id: 'draft_listing', label: 'Rédiger une annonce de service' },
  { id: 'improve_description', label: 'Améliorer une description' },
  { id: 'translate', label: 'Traduire une offre' },
  { id: 'draft_application', label: 'Préparer une candidature' },
  { id: 'seller_advice', label: 'Conseils pour vendre mieux' },
  { id: 'find_provider', label: 'Aider à choisir un prestataire' },
  { id: 'business_ideas', label: 'Idées de services / produits' },
] as const;

export const AiAssistantPage: React.FC = () => {
  const { user, lang, showToast } = useMoneyFlow();
  const [status, setStatus] = useState<{
    configured: boolean;
    enabled: boolean;
    dailyUsed: number;
    dailyQuota: number;
    monthlyUsed: number;
    monthlyQuota: number;
  } | null>(null);
  const [taskType, setTaskType] = useState<string>('draft_listing');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [running, setRunning] = useState(false);

  const loadStatus = async () => {
    if (!user) return;
    const res = await apiRequest<NonNullable<typeof status>>('/api/mf/ai/status');
    if (res.ok && res.data) setStatus(res.data);
  };

  useEffect(() => {
    loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResult('');
    setRunning(true);
    const res = await apiRequest<{ text: string; quota: NonNullable<typeof status> }>(
      '/api/mf/ai/assist',
      {
        method: 'POST',
        body: JSON.stringify({ taskType, prompt, targetLanguage, uiLanguage: lang }),
      }
    );
    setRunning(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Le service IA a renvoyé une erreur.');
      return;
    }
    if (res.data?.text) setResult(res.data.text);
    if (res.data?.quota) setStatus((s) => ({ ...s!, ...res.data!.quota }));
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-[#D9AD57]" />
            Assistant IA MONEYFLOW
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            Exécuté exclusivement côté serveur avec suivi réel des quotas par compte.
          </p>
        </div>
        {status && (
          <div className="text-right text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-300">
            <p>
              Quota jour : <strong>{status.dailyUsed} / {status.dailyQuota}</strong>
            </p>
            <p>
              Quota mois : <strong>{status.monthlyUsed} / {status.monthlyQuota}</strong>
            </p>
          </div>
        )}
      </div>

      {status && !status.configured && (
        <div className="rounded-xl border border-[#D9AD57]/50 bg-[#D9AD57]/10 p-4 text-xs font-semibold text-[#101B35] dark:text-[#D9AD57]">
          Service IA non configuré sur cet environnement serveur (variable <code>GEMINI_API_KEY</code> absente). Aucune réponse fictive n’est générée.
        </div>
      )}

      <form
        onSubmit={handleRun}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold mb-1">Fonction IA</label>
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            >
              {AI_TASKS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          {taskType === 'translate' && (
            <div>
              <label className="block text-xs font-bold mb-1">Langue cible</label>
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              >
                <option>English</option>
                <option>Français</option>
                <option>Español</option>
                <option>العربية</option>
                <option>Português</option>
              </select>
            </div>
          )}
        </div>

        <textarea
          required
          rows={5}
          placeholder="Décrivez votre besoin, votre offre ou collez le texte à améliorer/traduire..."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm"
        />

        <button
          type="submit"
          disabled={running}
          className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] disabled:opacity-60 cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          {running ? 'Génération...' : 'Générer'}
        </button>
      </form>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs font-semibold text-rose-600 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-[#16C7B2]/40 bg-white dark:bg-[#162344] p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-[#16C7B2]">Résultat généré</h2>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(result);
                showToast('Texte copié.', 'success');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#16C7B2] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              Copier
            </button>
          </div>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#172033] dark:text-slate-100">
            {result}
          </div>
        </div>
      )}
    </div>
  );
};
