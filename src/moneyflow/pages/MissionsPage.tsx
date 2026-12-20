import React, { useEffect, useState } from 'react';
import { Briefcase, Plus, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { MF_CATEGORIES_LIST } from '../i18n';

interface MissionRow {
  id: string;
  companyUserId: string;
  companyName: string;
  title: string;
  description: string;
  category: string;
  budgetFcfa: number;
  deadlineDate: string;
  status: string;
  applicationsCount: number;
}

interface ApplicationRow {
  id: string;
  missionId: string;
  missionTitle?: string;
  freelancerName?: string;
  coverLetter: string;
  proposedPriceFcfa: number;
  estimatedDays: number;
  status: string;
}

export const MissionsPage: React.FC<{ mode: 'browse' | 'mine' | 'applications' }> = ({ mode }) => {
  const { user, navigate, showToast, fmt } = useMoneyFlow();
  const [missions, setMissions] = useState<MissionRow[]>([]);
  const [myApps, setMyApps] = useState<ApplicationRow[]>([]);
  const [showPublish, setShowPublish] = useState(false);
  const [applyTarget, setApplyTarget] = useState<MissionRow | null>(null);
  const [viewAppsMission, setViewAppsMission] = useState<MissionRow | null>(null);
  const [missionApps, setMissionApps] = useState<ApplicationRow[]>([]);

  const [newMission, setNewMission] = useState({
    title: '',
    description: '',
    category: MF_CATEGORIES_LIST[0] as string,
    budgetFcfa: 50000,
    deadlineDate: '',
  });
  const [applyForm, setApplyForm] = useState({
    coverLetter: '',
    proposedPriceFcfa: 50000,
    estimatedDays: 7,
  });

  const loadData = async () => {
    if (mode === 'applications') {
      const res = await apiRequest<{ applications: ApplicationRow[] }>('/api/mf/applications/mine');
      if (res.ok && res.data?.applications) setMyApps(res.data.applications);
      return;
    }
    const url = mode === 'mine' ? '/api/mf/missions/mine' : '/api/mf/missions';
    const res = await apiRequest<{ missions: MissionRow[] }>(url);
    if (res.ok && res.data?.missions) setMissions(res.data.missions);
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, user?.id]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('login');
      return;
    }
    const res = await apiRequest('/api/mf/missions', {
      method: 'POST',
      body: JSON.stringify(newMission),
    });
    if (!res.ok) {
      showToast(res.error || 'Impossible de publier la mission.', 'error');
      return;
    }
    showToast('Mission publiée avec succès.', 'success');
    setShowPublish(false);
    setNewMission({
      title: '',
      description: '',
      category: MF_CATEGORIES_LIST[0],
      budgetFcfa: 50000,
      deadlineDate: '',
    });
    loadData();
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTarget || !user) return;
    const res = await apiRequest(`/api/mf/missions/${applyTarget.id}/apply`, {
      method: 'POST',
      body: JSON.stringify(applyForm),
    });
    if (!res.ok) {
      showToast(res.error || 'Candidature refusée.', 'error');
      return;
    }
    showToast('Candidature envoyée !', 'success');
    setApplyTarget(null);
    setApplyForm({ coverLetter: '', proposedPriceFcfa: 50000, estimatedDays: 7 });
    loadData();
  };

  const openApplications = async (m: MissionRow) => {
    setViewAppsMission(m);
    const res = await apiRequest<{ applications: ApplicationRow[] }>(
      `/api/mf/missions/${m.id}/applications`
    );
    if (res.ok && res.data?.applications) setMissionApps(res.data.applications);
  };

  const handleAcceptApp = async (appId: string) => {
    const res = await apiRequest<{ orderRef?: string }>(`/api/mf/applications/${appId}/accept`, {
      method: 'POST',
      body: JSON.stringify({ paymentProvider: 'wave' }),
    });
    if (!res.ok) {
      showToast(res.error || 'Impossible de retenir cette candidature.', 'error');
      return;
    }
    showToast(`Freelance sélectionné. Commande ${res.data?.orderRef || ''} créée.`, 'success');
    setViewAppsMission(null);
    loadData();
  };

  if (mode === 'applications') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
          Mes candidatures
        </h1>
        {myApps.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Vous n’avez encore postulé à aucune mission.
            </p>
            <button
              type="button"
              onClick={() => navigate('client-missions')}
              className="mt-4 rounded-xl bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
            >
              Parcourir les missions
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {myApps.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-[#101B35] dark:text-white">
                    {a.missionTitle || 'Mission'}
                  </h3>
                  <span className="text-xs font-bold uppercase text-[#16C7B2]">{a.status}</span>
                </div>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{a.coverLetter}</p>
                <p className="mt-2 text-xs font-bold tabular-nums text-[#D9AD57]">
                  Proposition : {fmt(a.proposedPriceFcfa)} · {a.estimatedDays} jour(s)
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            {mode === 'mine' ? 'Mes missions publiées' : 'Missions professionnelles'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            Les entreprises publient des missions réelles avec budget et échéance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (user ? setShowPublish(true) : navigate('register'))}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#16C7B2] px-4 py-2.5 text-xs font-extrabold text-[#101B35] hover:bg-[#13B29F] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Publier une mission
        </button>
      </div>

      {missions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
          <Briefcase className="mx-auto h-10 w-10 text-slate-400 mb-3" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            Aucune mission publiée pour le moment.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {missions.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs font-bold mb-2">
                  <span className="text-[#16C7B2]">{m.category}</span>
                  <span className="uppercase text-slate-500 dark:text-slate-400">{m.status}</span>
                </div>
                <h3 className="font-display text-lg font-extrabold text-[#101B35] dark:text-white">
                  {m.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 line-clamp-3">
                  {m.description}
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] text-slate-400">
                    Par {m.companyName} · {m.applicationsCount} candidature(s)
                  </p>
                  <p className="font-display text-lg font-extrabold tabular-nums text-[#D9AD57]">
                    {fmt(m.budgetFcfa)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {user?.id === m.companyUserId ? (
                    <button
                      type="button"
                      onClick={() => openApplications(m)}
                      className="rounded-lg border border-[#16C7B2] px-3 py-1.5 text-xs font-bold text-[#16C7B2] cursor-pointer"
                    >
                      Voir candidatures
                    </button>
                  ) : m.status === 'open' ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) navigate('login');
                        else {
                          setApplyTarget(m);
                          setApplyForm((f) => ({ ...f, proposedPriceFcfa: m.budgetFcfa }));
                        }
                      }}
                      className="rounded-lg bg-[#16C7B2] px-3.5 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
                    >
                      Postuler
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showPublish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handlePublish}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Publier une mission</h2>
              <button type="button" onClick={() => setShowPublish(false)} className="cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              required
              placeholder="Titre de la mission"
              value={newMission.title}
              onChange={(e) => setNewMission((m) => ({ ...m, title: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
            <select
              value={newMission.category}
              onChange={(e) => setNewMission((m) => ({ ...m, category: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            >
              {MF_CATEGORIES_LIST.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                min={1000}
                placeholder="Budget (FCFA)"
                value={newMission.budgetFcfa}
                onChange={(e) =>
                  setNewMission((m) => ({ ...m, budgetFcfa: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
              <input
                type="date"
                value={newMission.deadlineDate}
                onChange={(e) => setNewMission((m) => ({ ...m, deadlineDate: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <textarea
              required
              rows={4}
              placeholder="Décrivez précisément le besoin, les livrables attendus et vos critères..."
              value={newMission.description}
              onChange={(e) => setNewMission((m) => ({ ...m, description: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#16C7B2] py-2.5 text-sm font-extrabold text-[#101B35] cursor-pointer"
            >
              Publier la mission
            </button>
          </form>
        </div>
      )}

      {applyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleApply}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Postuler : {applyTarget.title}</h2>
              <button type="button" onClick={() => setApplyTarget(null)} className="cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Tarif proposé (FCFA)</label>
                <input
                  required
                  type="number"
                  min={500}
                  value={applyForm.proposedPriceFcfa}
                  onChange={(e) =>
                    setApplyForm((f) => ({ ...f, proposedPriceFcfa: Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Délai (jours)</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={applyForm.estimatedDays}
                  onChange={(e) =>
                    setApplyForm((f) => ({ ...f, estimatedDays: Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <textarea
              required
              rows={4}
              placeholder="Votre lettre de motivation et approche..."
              value={applyForm.coverLetter}
              onChange={(e) => setApplyForm((f) => ({ ...f, coverLetter: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => navigate('ai-assistant')}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#D9AD57] hover:underline cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Aide IA à la rédaction
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#16C7B2] px-5 py-2 text-sm font-extrabold text-[#101B35] cursor-pointer"
              >
                Envoyer
              </button>
            </div>
          </form>
        </div>
      )}

      {viewAppsMission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">
                Candidatures — {viewAppsMission.title}
              </h2>
              <button type="button" onClick={() => setViewAppsMission(null)} className="cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            {missionApps.length === 0 ? (
              <p className="text-sm text-slate-500">Aucune candidature reçue pour le moment.</p>
            ) : (
              missionApps.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{a.freelancerName}</span>
                    <span className="text-xs font-bold tabular-nums text-[#D9AD57]">
                      {fmt(a.proposedPriceFcfa)} · {a.estimatedDays}j
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{a.coverLetter}</p>
                  {a.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleAcceptApp(a.id)}
                      className="rounded-lg bg-[#16C7B2] px-3 py-1.5 text-xs font-extrabold text-[#101B35] cursor-pointer"
                    >
                      Sélectionner ce freelance
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
