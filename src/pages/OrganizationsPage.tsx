import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Key,
  MailPlus,
  Plus,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react';
import { formatDateWithLocale } from '../../shared/i18n';
import {
  ENTERPRISE_RBAC_LIST,
  formatOrgRoleLabel,
  RBAC_CAPABILITY_LABELS,
} from '../../shared/rbac';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type {
  OrganizationInvitationRecord,
  OrganizationMemberRecord,
  OrgRole,
} from '../types/nexus';

const SECTORS = [
  { id: 'technology', fr: 'Technologie & IA', en: 'Technology & AI' },
  { id: 'banking_insurance', fr: 'Banque & Assurance', en: 'Banking & Insurance' },
  { id: 'commerce', fr: 'Commerce & Retail', en: 'Commerce & Retail' },
  { id: 'industry', fr: 'Industrie & Énergie', en: 'Industry & Energy' },
  { id: 'healthcare', fr: 'Santé', en: 'Healthcare' },
  { id: 'education', fr: 'Éducation & Formation', en: 'Education' },
  { id: 'transport', fr: 'Transport & Logistique', en: 'Transport & Logistics' },
  { id: 'services', fr: 'Services & Conseil', en: 'Services & Consulting' },
  { id: 'international_org', fr: 'Organisation internationale', en: 'International Organization' },
];

export const OrganizationsPage: React.FC = () => {
  const {
    user,
    workspaceMode,
    organizations,
    activeOrganizationId,
    setActiveOrganizationId,
    refreshOrganizations,
    settings,
    navigate,
  } = useNexus();
  const isFr = settings.language === 'fr';

  const [orgName, setOrgName] = useState('');
  const [sector, setSector] = useState('technology');
  const [country, setCountry] = useState('SN');
  const [currency, setCurrency] = useState('XOF');
  const [creatingOrg, setCreatingOrg] = useState(false);

  const [members, setMembers] = useState<OrganizationMemberRecord[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitationRecord[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<OrgRole, 'owner'>>('operator');
  const [lastPreviewToken, setLastPreviewToken] = useState<string | null>(null);
  const [acceptToken, setAcceptToken] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMembers = useCallback(
    async (orgId: string) => {
      setLoadingMembers(true);
      const res = await apiRequest<{
        members?: OrganizationMemberRecord[];
        invitations?: OrganizationInvitationRecord[];
      }>(`/api/orgs/${encodeURIComponent(orgId)}/members`, {
        method: 'GET',
        lang: settings.language,
      });
      setLoadingMembers(false);
      if (res.ok && res.data) {
        setMembers(res.data.members ?? []);
        setInvitations(res.data.invitations ?? []);
      }
    },
    [settings.language]
  );

  useEffect(() => {
    if (user && workspaceMode === 'account' && activeOrganizationId) {
      void loadMembers(activeOrganizationId);
    } else {
      setMembers([]);
      setInvitations([]);
    }
  }, [user, workspaceMode, activeOrganizationId, loadMembers]);

  if (!user || workspaceMode !== 'account') {
    return (
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isFr ? 'Organisations & Équipes Multi-Tenants' : 'Multi-Tenant Organizations & Teams'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isFr
              ? 'Connectez-vous à votre compte personnel pour créer des espaces d’entreprise isolés, inviter vos collaborateurs et gérer les rôles RBAC.'
              : 'Sign in to your personal account to create isolated company workspaces, invite team members, and manage RBAC roles.'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {isFr
              ? 'La gestion multi-entreprise et les invitations d’équipe nécessitent un compte vérifié.'
              : 'Multi-organization management and team invitations require a verified account.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('account')}
            className="rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
          >
            {isFr ? 'Connexion / Créer un compte' : 'Sign In / Create Account'}
          </button>
        </div>
      </div>
    );
  }

  const activeOrg = organizations.find((o) => o.id === activeOrganizationId) ?? organizations[0] ?? null;

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreatingOrg(true);
    const res = await apiRequest<{ organization?: { id: string; name: string } }>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ name: orgName, sector, country, currency }),
      lang: settings.language,
    });
    setCreatingOrg(false);
    if (!res.ok || !res.data?.organization) {
      setFeedback({ type: 'err', text: res.error ?? 'Impossible de créer l’organisation.' });
      return;
    }
    setOrgName('');
    await refreshOrganizations();
    setActiveOrganizationId(res.data.organization.id);
    setFeedback({
      type: 'ok',
      text: isFr
        ? `Organisation « ${res.data.organization.name} » créée.`
        : `Organization "${res.data.organization.name}" created.`,
    });
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setFeedback(null);
    setLastPreviewToken(null);
    const res = await apiRequest<{ invitation?: OrganizationInvitationRecord }>(
      `/api/orgs/${encodeURIComponent(activeOrg.id)}/invitations`,
      {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
        lang: settings.language,
      }
    );
    if (!res.ok || !res.data?.invitation) {
      setFeedback({ type: 'err', text: res.error ?? 'Invitation impossible.' });
      return;
    }
    setInviteEmail('');
    if (res.data.invitation.previewToken) {
      setLastPreviewToken(res.data.invitation.previewToken);
    }
    await loadMembers(activeOrg.id);
    setFeedback({
      type: 'ok',
      text: isFr ? 'Invitation enregistrée.' : 'Invitation created.',
    });
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await apiRequest<{ organizationId?: string }>('/api/orgs/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token: acceptToken }),
      lang: settings.language,
    });
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Jeton invalide.' });
      return;
    }
    setAcceptToken('');
    await refreshOrganizations();
    if (res.data?.organizationId) {
      setActiveOrganizationId(res.data.organizationId);
    }
    setFeedback({
      type: 'ok',
      text: isFr ? 'Invitation acceptée : vous avez rejoint l’organisation.' : 'Invitation accepted.',
    });
  };

  const handleUpdateMember = async (
    memberId: string,
    patch: { role?: OrgRole; status?: 'active' | 'suspended' }
  ) => {
    if (!activeOrg) return;
    setFeedback(null);
    const res = await apiRequest(
      `/api/orgs/${encodeURIComponent(activeOrg.id)}/members/${encodeURIComponent(memberId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
        lang: settings.language,
      }
    );
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Mise à jour impossible.' });
      return;
    }
    await loadMembers(activeOrg.id);
    setFeedback({ type: 'ok', text: isFr ? 'Membre mis à jour.' : 'Member updated.' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isFr ? 'Organisations & Équipes' : 'Organizations & Teams'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isFr
              ? 'Architecture multi-entreprises isolée par organisation, avec rôles RBAC (Propriétaire, Admin, Sécurité, Opérateur, Lecteur).'
              : 'Multi-tenant organization isolation with strict RBAC roles (Owner, Admin, Security Officer, Operator, Viewer).'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void refreshOrganizations();
            if (activeOrg) void loadMembers(activeOrg.id);
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs sm:text-sm ${
            feedback.type === 'err'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {lastPreviewToken && (
        <div className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-3 text-xs text-blue-800 dark:text-blue-200 space-y-1">
          <div className="font-semibold">
            {isFr
              ? 'Jeton d’invitation généré (copiez-le maintenant pour l’invité) :'
              : 'Invitation token generated (copy now for the invitee):'}
          </div>
          <code className="block font-mono text-xs bg-white/70 dark:bg-[#070D1A] px-2.5 py-1.5 rounded border border-blue-500/30 select-all">
            {lastPreviewToken}
          </code>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Orgs list & Create Form & Join Token */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isFr ? `Mes organisations (${organizations.length})` : `My Organizations (${organizations.length})`}
              </h2>
            </div>

            {organizations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? 'Aucune organisation créée pour le moment. Créez votre première entité ci-dessous.'
                  : 'No organization created yet. Create your first company entity below.'}
              </p>
            ) : (
              <div className="space-y-2">
                {organizations.map((org) => {
                  const selected = activeOrg?.id === org.id;
                  return (
                    <button
                      key={org.id}
                      type="button"
                      onClick={() => setActiveOrganizationId(org.id)}
                      className={`w-full text-start rounded-md border p-3 transition-colors ${
                        selected
                          ? 'border-blue-500 bg-blue-600/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {org.name}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                          {formatOrgRoleLabel(org.myRole ?? 'viewer', settings.language)}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {org.id} · {org.sector} · {org.country} ({org.currency})
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <form
            onSubmit={handleCreateOrg}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <span>{isFr ? 'Créer une organisation' : 'Create Organization'}</span>
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {isFr ? 'Nom de l’entreprise / entité' : 'Company / Entity Name'}
              </label>
              <input
                type="text"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="ex. Banque Atlantique IA"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Secteur d’activité' : 'Industry Sector'}
                </label>
                <select
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  {SECTORS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {isFr ? s.fr : s.en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Pays (ISO)' : 'Country'}
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={country}
                  onChange={(e) => setCountry(e.target.value.toUpperCase())}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Devise principale' : 'Currency'}
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
                >
                  <option value="XOF">XOF (FCFA)</option>
                  <option value="EUR">EUR</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={creatingOrg}
              className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {creatingOrg
                ? isFr ? 'Création...' : 'Creating...'
                : isFr ? 'Créer l’organisation' : 'Create Organization'}
            </button>
          </form>

          <form
            onSubmit={handleAcceptInvite}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3"
          >
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Key className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              <span>{isFr ? 'Rejoindre via un jeton d’invitation' : 'Accept Team Invitation'}</span>
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={acceptToken}
                onChange={(e) => setAcceptToken(e.target.value)}
                placeholder="nxinv_..."
                className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                aria-label={isFr ? 'Accepter l’invitation' : 'Accept invitation'}
                className="rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>

        {/* Right: Members & Invitations for active org */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-blue-500" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {activeOrg
                    ? `${activeOrg.name} — ${isFr ? 'Équipe & Rôles' : 'Team & Roles'}`
                    : isFr
                      ? 'Sélectionnez une organisation'
                      : 'Select an organization'}
                </h2>
              </div>
              {activeOrg && (
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {loadingMembers ? '...' : `${members.length} ${isFr ? 'membre(s)' : 'member(s)'}`}
                </span>
              )}
            </div>

            {activeOrg && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs sm:text-sm">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pe-3">{isFr ? 'Collaborateur' : 'Member'}</th>
                        <th className="py-2 pe-3">{isFr ? 'Rôle RBAC' : 'RBAC Role'}</th>
                        <th className="py-2 pe-3">{isFr ? 'Statut' : 'Status'}</th>
                        <th className="py-2 text-end">{isFr ? 'Actions' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {members.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2.5 pe-3">
                            <div className="font-medium text-slate-900 dark:text-white">{m.fullName}</div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {m.email}
                            </div>
                          </td>
                          <td className="py-2.5 pe-3">
                            {m.role === 'owner' ? (
                              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                                {formatOrgRoleLabel('owner', settings.language)}
                              </span>
                            ) : (
                              <select
                                aria-label={`${isFr ? 'Rôle RBAC pour' : 'RBAC role for'} ${m.email}`}
                                value={m.role}
                                onChange={(e) =>
                                  void handleUpdateMember(m.id, { role: e.target.value as OrgRole })
                                }
                                className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2 py-1 text-xs"
                              >
                                {ENTERPRISE_RBAC_LIST.map((r) => (
                                  <option key={r.orgRole} value={r.orgRole}>
                                    {formatOrgRoleLabel(r.orgRole, settings.language)}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="py-2.5 pe-3 font-mono text-xs">
                            <span
                              className={
                                m.status === 'active'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {m.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-end">
                            {m.role !== 'owner' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateMember(m.id, {
                                    status: m.status === 'active' ? 'suspended' : 'active',
                                  })
                                }
                                className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {m.status === 'active'
                                  ? isFr ? 'Suspendre' : 'Suspend'
                                  : isFr ? 'Réactiver' : 'Reactivate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Invite form */}
                <form
                  onSubmit={handleInviteMember}
                  className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3"
                >
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <MailPlus className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                    <span>{isFr ? 'Inviter un collaborateur' : 'Invite Team Member'}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="securite@entreprise.com"
                      className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
                    />
                    <select
                      aria-label={isFr ? 'Rôle d’invitation RBAC' : 'Invitation RBAC role'}
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as Exclude<OrgRole, 'owner'>)}
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
                    >
                      {ENTERPRISE_RBAC_LIST.map((r) => (
                        <option key={r.orgRole} value={r.orgRole}>
                          {formatOrgRoleLabel(r.orgRole, settings.language)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
                    >
                      {isFr ? 'Inviter' : 'Send Invite'}
                    </button>
                  </div>
                </form>

                {invitations.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isFr ? 'Invitations en cours' : 'Invitations'}
                    </div>
                    <div className="space-y-1.5">
                      {invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs"
                        >
                          <span className="font-mono">{inv.email}</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {formatOrgRoleLabel(inv.role, settings.language)} · {inv.status} · exp{' '}
                            {formatDateWithLocale(inv.expiresAt, {
                              language: settings.language,
                              timezone: settings.timezone,
                              dateFormat: settings.dateFormat,
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* 4-Role Enterprise RBAC Reference Cards */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                {isFr
                  ? 'Droits d’accès par rôle RBAC (4 niveaux entreprise)'
                  : 'Enterprise RBAC Permissions Matrix (4 Roles)'}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {ENTERPRISE_RBAC_LIST.map((roleDef) => (
                <div
                  key={roleDef.key}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {isFr ? roleDef.labelFr : roleDef.labelEn}
                    </span>
                    <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                      {roleDef.orgRole}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {isFr ? roleDef.summaryFr : roleDef.summaryEn}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {roleDef.capabilities.map((cap) => (
                      <span
                        key={cap}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:text-slate-300"
                      >
                        {isFr
                          ? RBAC_CAPABILITY_LABELS[cap].fr
                          : RBAC_CAPABILITY_LABELS[cap].en}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
