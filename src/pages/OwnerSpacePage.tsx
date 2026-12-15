import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Building2,
  Check,
  Inbox,
  Key,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import { formatFcfa, formatMoney } from '../../shared/billing';
import { formatDateWithLocale } from '../../shared/i18n';
import { AuthDiagnosticsSection } from '../components/owner/AuthDiagnosticsSection';
import { ControlCenterOverviewSection } from '../components/owner/ControlCenterOverviewSection';
import { PlansAndPayPalSection } from '../components/owner/PlansAndPayPalSection';
import { CodesAndNotificationsSection } from '../components/owner/CodesAndNotificationsSection';
import { PasswordInput } from '../components/PasswordInput';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type {
  AdminSaasOverview,
  AppSettingsHistoryRecord,
  ApprovedClientRecord,
  AuthServicesDiagnosticsReport,
  BillingPlan,
  CentralNotificationRecord,
  ContactRequestRecord,
  ContactRequestStatus,
  ConversationCategory,
  ConversationRecord,
  FeatureFlagRecord,
  FinancialBreakdown,
  LiveActivityItem,
  MessageRecord,
  OrganizationRecord,
  OwnerNotificationRecord,
  OwnerPayPalStatus,
  OwnerSecuritySummary,
  PlanChangeLogRecord,
  PlatformComponentHealth,
  PublicAppConfig,
  ServiceCatalogItem,
  SystemIncidentRecord,
  VerificationDeliveryLogRecord,
} from '../types/nexus';

export const OwnerSpacePage: React.FC = () => {
  const { currentPage, user, workspaceMode, settings, navigate, refreshPublicAppConfig } = useNexus();
  const isFr = settings.language === 'fr';
  const activeCurrency = settings.currency ?? 'XOF';
  const formatOwnerAmount = (fcfa: number) => formatMoney(fcfa, activeCurrency, settings.language);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Revenue & Catalog state
  const [financial, setFinancial] = useState<FinancialBreakdown | null>(null);
  const [catalog, setCatalog] = useState<ServiceCatalogItem[]>([]);
  const [adminOverview, setAdminOverview] = useState<AdminSaasOverview | null>(null);
  const [editingPrice, setEditingPrice] = useState<Record<string, string>>({});

  // Clients & Orgs state
  const [allOrgs, setAllOrgs] = useState<OrganizationRecord[]>([]);
  const [approvedClients, setApprovedClients] = useState<ApprovedClientRecord[]>([]);

  // Contacts moderation queue
  const [contactFilter, setContactFilter] = useState<ContactRequestStatus | 'ALL'>('ALL');
  const [contacts, setContacts] = useState<ContactRequestRecord[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  // Owner messaging
  const [convFilter, setConvFilter] = useState<ConversationCategory | 'ALL'>('ALL');
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [selectedConv, setSelectedConv] = useState<{
    conversation: ConversationRecord;
    messages: MessageRecord[];
  } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isInternalForward, setIsInternalForward] = useState(false);

  // Owner security & notifications & code delivery logs
  const [security, setSecurity] = useState<OwnerSecuritySummary | null>(null);
  const [notifications, setNotifications] = useState<OwnerNotificationRecord[]>([]);
  const [verificationLogs, setVerificationLogs] = useState<VerificationDeliveryLogRecord[]>([]);
  const [centralNotifications, setCentralNotifications] = useState<CentralNotificationRecord[]>([]);
  const [phoneInput, setPhoneInput] = useState('');
  const [reauthPassword, setReauthPassword] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  // Control center overview, health, config, plans & paypal state
  const [liveItems, setLiveItems] = useState<LiveActivityItem[]>([]);
  const [healthComponents, setHealthComponents] = useState<PlatformComponentHealth[]>([]);
  const [incidents, setIncidents] = useState<SystemIncidentRecord[]>([]);
  const [appConfig, setAppConfig] = useState<PublicAppConfig | null>(null);
  const [featureFlags, setFeatureFlags] = useState<FeatureFlagRecord[]>([]);
  const [configHistory, setConfigHistory] = useState<AppSettingsHistoryRecord[]>([]);
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [planHistory, setPlanHistory] = useState<PlanChangeLogRecord[]>([]);
  const [paypalStatus, setPaypalStatus] = useState<OwnerPayPalStatus | null>(null);
  const [authDiagnostics, setAuthDiagnostics] = useState<AuthServicesDiagnosticsReport | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagProbing, setDiagProbing] = useState(false);

  const loadAuthDiagnostics = useCallback(
    async (probeExternal = false) => {
      if (!user || workspaceMode !== 'account' || user.role !== 'admin') return;
      if (probeExternal) setDiagProbing(true);
      else setDiagLoading(true);
      const res = await apiRequest<{ diagnostics?: AuthServicesDiagnosticsReport }>(
        `/api/owner/auth-diagnostics${probeExternal ? '?probe=1' : ''}`,
        { method: 'GET', lang: settings.language }
      );
      setDiagLoading(false);
      setDiagProbing(false);
      if (res.ok && res.data?.diagnostics) {
        setAuthDiagnostics(res.data.diagnostics);
      } else if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Erreur chargement diagnostic auth.' });
      }
    },
    [user, workspaceMode, settings.language]
  );

  const loadOwnerSection = useCallback(async () => {
    if (!user || workspaceMode !== 'account' || user.role !== 'admin') return;
    if (currentPage === 'owner-control') {
      const [finRes, saasRes, liveRes, healthRes, cfgRes] = await Promise.all([
        apiRequest<{
          breakdown?: FinancialBreakdown;
          financial?: FinancialBreakdown;
        }>('/api/owner/financial-summary', { method: 'GET', lang: settings.language }),
        apiRequest<{ overview?: AdminSaasOverview }>('/api/admin/saas-overview', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{ items?: LiveActivityItem[] }>('/api/owner/live-activity', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{
          components?: PlatformComponentHealth[];
          incidents?: SystemIncidentRecord[];
        }>('/api/owner/platform-health', { method: 'GET', lang: settings.language }),
        apiRequest<{
          config?: PublicAppConfig;
          featureFlags?: FeatureFlagRecord[];
          history?: AppSettingsHistoryRecord[];
        }>('/api/owner/app-config', { method: 'GET', lang: settings.language }),
      ]);
      const fin = finRes.data?.breakdown ?? finRes.data?.financial;
      if (finRes.ok && fin) setFinancial(fin);
      if (saasRes.ok && saasRes.data?.overview) setAdminOverview(saasRes.data.overview);
      if (liveRes.ok && liveRes.data?.items) setLiveItems(liveRes.data.items);
      if (healthRes.ok && healthRes.data) {
        if (healthRes.data.components) setHealthComponents(healthRes.data.components);
        if (healthRes.data.incidents) setIncidents(healthRes.data.incidents);
      }
      if (cfgRes.ok && cfgRes.data) {
        if (cfgRes.data.config) setAppConfig(cfgRes.data.config);
        if (cfgRes.data.featureFlags) setFeatureFlags(cfgRes.data.featureFlags);
        if (cfgRes.data.history) setConfigHistory(cfgRes.data.history);
      }
    } else if (currentPage === 'owner-revenue') {
      const [finRes, saasRes, plansRes, ppRes] = await Promise.all([
        apiRequest<{
          breakdown?: FinancialBreakdown;
          financial?: FinancialBreakdown;
          catalog?: ServiceCatalogItem[];
        }>('/api/owner/financial-summary', { method: 'GET', lang: settings.language }),
        apiRequest<{ overview?: AdminSaasOverview }>('/api/admin/saas-overview', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{ plans?: BillingPlan[]; history?: PlanChangeLogRecord[] }>(
          '/api/owner/plans',
          { method: 'GET', lang: settings.language }
        ),
        apiRequest<{ paypal?: OwnerPayPalStatus }>('/api/owner/paypal/status', {
          method: 'GET',
          lang: settings.language,
        }),
      ]);
      if (finRes.ok && finRes.data) {
        const fin = finRes.data.breakdown ?? finRes.data.financial;
        if (fin) setFinancial(fin);
        if (finRes.data.catalog) {
          setCatalog(finRes.data.catalog);
          const prices: Record<string, string> = {};
          for (const item of finRes.data.catalog) prices[item.code] = String(item.unitPriceFcfa);
          setEditingPrice(prices);
        }
      }
      if (saasRes.ok && saasRes.data?.overview) setAdminOverview(saasRes.data.overview);
      if (plansRes.ok && plansRes.data) {
        if (plansRes.data.plans) setPlans(plansRes.data.plans);
        if (plansRes.data.history) setPlanHistory(plansRes.data.history);
      }
      if (ppRes.ok && ppRes.data?.paypal) setPaypalStatus(ppRes.data.paypal);
    } else if (currentPage === 'owner-clients') {
      const [orgRes, saasRes, appRes] = await Promise.all([
        apiRequest<{ organizations?: OrganizationRecord[] }>('/api/owner/orgs', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{ overview?: AdminSaasOverview }>('/api/admin/saas-overview', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{ clients?: ApprovedClientRecord[] }>('/api/owner/approved-clients', {
          method: 'GET',
          lang: settings.language,
        }),
      ]);
      if (orgRes.ok && orgRes.data?.organizations) setAllOrgs(orgRes.data.organizations);
      if (saasRes.ok && saasRes.data?.overview) setAdminOverview(saasRes.data.overview);
      if (appRes.ok && appRes.data?.clients) setApprovedClients(appRes.data.clients);
    } else if (currentPage === 'owner-contacts') {
      const res = await apiRequest<{ requests?: ContactRequestRecord[] }>(
        `/api/owner/contact-requests?status=${encodeURIComponent(contactFilter)}`,
        { method: 'GET', lang: settings.language }
      );
      if (res.ok && res.data?.requests) {
        setContacts(res.data.requests);
        const notes: Record<string, string> = {};
        for (const r of res.data.requests) notes[r.id] = r.internalNotes;
        setNoteDrafts(notes);
      }
    } else if (currentPage === 'owner-messaging') {
      const res = await apiRequest<{ conversations?: ConversationRecord[] }>(
        `/api/owner/messaging/conversations?category=${encodeURIComponent(convFilter)}`,
        { method: 'GET', lang: settings.language }
      );
      if (res.ok && res.data?.conversations) {
        setConversations(res.data.conversations);
        const targetId = selectedConv?.conversation.id ?? res.data.conversations[0]?.id;
        if (targetId) {
          const detail = await apiRequest<{
            conversation: ConversationRecord;
            messages: MessageRecord[];
          }>(`/api/owner/messaging/conversations/${encodeURIComponent(targetId)}`, {
            method: 'GET',
            lang: settings.language,
          });
          if (detail.ok && detail.data) setSelectedConv(detail.data);
        } else {
          setSelectedConv(null);
        }
      }
    } else if (currentPage === 'owner-security') {
      const [secRes, ntfRes, vlogRes, cNotifRes] = await Promise.all([
        apiRequest<{ security?: OwnerSecuritySummary }>('/api/owner/security', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{ notifications?: OwnerNotificationRecord[] }>('/api/owner/notifications', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{ logs?: VerificationDeliveryLogRecord[] }>('/api/owner/verification-logs', {
          method: 'GET',
          lang: settings.language,
        }),
        apiRequest<{ events?: CentralNotificationRecord[] }>('/api/owner/central-notifications', {
          method: 'GET',
          lang: settings.language,
        }),
      ]);
      if (secRes.ok && secRes.data?.security) setSecurity(secRes.data.security);
      if (ntfRes.ok && ntfRes.data?.notifications) setNotifications(ntfRes.data.notifications);
      if (vlogRes.ok && vlogRes.data?.logs) setVerificationLogs(vlogRes.data.logs);
      if (cNotifRes.ok && cNotifRes.data?.events) setCentralNotifications(cNotifRes.data.events);
    } else if (currentPage === 'owner-auth-diagnostics') {
      await loadAuthDiagnostics(false);
    }
  }, [currentPage, user, workspaceMode, settings.language, contactFilter, convFilter, selectedConv?.conversation.id, loadAuthDiagnostics]);

  useEffect(() => {
    void loadOwnerSection();
  }, [loadOwnerSection]);

  // Strict non-owner guard
  if (!user || workspaceMode !== 'account' || user.role !== 'admin') {
    return (
      <div className="max-w-xl space-y-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-6">
        <div className="flex items-center gap-2 font-display text-lg font-bold text-rose-700 dark:text-rose-300">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          <span>{isFr ? 'Espace strictement réservé au propriétaire NEXUS' : 'NEXUS Owner Access Only'}</span>
        </div>
        <p className="text-sm text-rose-700 dark:text-rose-200">
          {isFr
            ? 'Cette section administrative privée est protégée par RBAC côté serveur. Seul le compte administrateur NEXUS authentifié peut y accéder.'
            : 'This private administrative workspace is server-RBAC protected. Only the authenticated NEXUS Owner account may access it.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          {isFr ? 'Retour au tableau de bord' : 'Back to Dashboard'}
        </button>
      </div>
    );
  }

  const tabs = [
    { id: 'owner-control' as const, label: isFr ? 'NEXUS Control Center' : 'Control Center', icon: Sliders },
    { id: 'owner-revenue' as const, label: isFr ? 'Revenus, Plans & PayPal' : 'Revenue, Plans & PayPal', icon: TrendingUp },
    { id: 'owner-clients' as const, label: isFr ? 'Clients & Orgs' : 'Clients & Orgs', icon: Building2 },
    { id: 'owner-contacts' as const, label: isFr ? 'Demandes contact' : 'Contact Queue', icon: Inbox },
    { id: 'owner-messaging' as const, label: isFr ? 'Messagerie directe' : 'Direct Inbox', icon: MessageSquare },
    { id: 'owner-security' as const, label: isFr ? 'Codes, Notifications & Sécurité' : 'Codes, Alerts & Security', icon: Lock },
    { id: 'owner-auth-diagnostics' as const, label: isFr ? 'Diagnostic Auth & OTP' : 'Auth Diagnostics', icon: Activity },
  ];

  const openThread = async (convId: string) => {
    const detail = await apiRequest<{
      conversation: ConversationRecord;
      messages: MessageRecord[];
    }>(`/api/owner/messaging/conversations/${encodeURIComponent(convId)}`, {
      method: 'GET',
      lang: settings.language,
    });
    if (detail.ok && detail.data) setSelectedConv(detail.data);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            {isFr ? 'NEXUS OWNER CONTROL CENTER · PRIVÉ' : 'NEXUS OWNER CONTROL CENTER · PRIVATE'}
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {tabs.find((x) => x.id === currentPage)?.label}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadOwnerSection()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isFr ? 'Actualiser' : 'Refresh'}</span>
        </button>
      </div>

      {/* Owner Sub-Nav */}
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = currentPage === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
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

      {/* ==================== 0. NEXUS CONTROL CENTER OVERVIEW ==================== */}
      {currentPage === 'owner-control' && (
        <ControlCenterOverviewSection
          lang={settings.language}
          currency={activeCurrency}
          financial={financial}
          adminOverview={adminOverview}
          liveItems={liveItems}
          healthComponents={healthComponents}
          incidents={incidents}
          appConfig={appConfig}
          featureFlags={featureFlags}
          configHistory={configHistory}
          onRefresh={loadOwnerSection}
          onFeedback={setFeedback}
          onPublicConfigSaved={async () => {
            await refreshPublicAppConfig();
          }}
        />
      )}

      {/* ==================== 1. REVENUE, PLANS, PAYPAL & CATALOG ==================== */}
      {currentPage === 'owner-revenue' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-emerald-500/40 bg-white dark:bg-[#0E1729] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? `Encaissé confirmé (${activeCurrency})` : `Confirmed Revenue (${activeCurrency})`}
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatOwnerAmount(financial?.confirmedRevenueFcfa ?? 0)}
              </div>
              {activeCurrency !== 'XOF' && (
                <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {formatFcfa(financial?.confirmedRevenueFcfa ?? 0, settings.language)}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-amber-500/40 bg-white dark:bg-[#0E1729] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'En attente (non compté dans encaissé)' : 'Pending Payments'}
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {formatOwnerAmount(financial?.pendingRevenueFcfa ?? 0)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Remboursé' : 'Refunded'}
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                {formatOwnerAmount(financial?.refundedRevenueFcfa ?? 0)}
              </div>
            </div>
            <div className="rounded-lg border border-rose-500/30 bg-white dark:bg-[#0E1729] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Paiements échoués' : 'Failed Payments'}
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                {financial?.failedPaymentsCount ?? 0}
              </div>
            </div>
          </div>

          {financial && (
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isFr ? 'Répartition des revenus encaissés par source' : 'Confirmed Revenue Breakdown'}
              </h2>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <dt className="text-slate-500">{isFr ? 'Mensuels' : 'Monthly'}</dt>
                  <dd className="mt-1 font-mono font-bold text-sm">
                    {formatOwnerAmount(financial.monthlyRevenueFcfa)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">{isFr ? 'Annuels (-15%)' : 'Annual'}</dt>
                  <dd className="mt-1 font-mono font-bold text-sm">
                    {formatOwnerAmount(financial.annualRevenueFcfa)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">{isFr ? 'Agents supplémentaires' : 'Extra Agents'}</dt>
                  <dd className="mt-1 font-mono font-bold text-sm">
                    {formatOwnerAmount(financial.extraAgentsRevenueFcfa)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">{isFr ? 'Crédits & Services B2B' : 'Credits & B2B Services'}</dt>
                  <dd className="mt-1 font-mono font-bold text-sm">
                    {formatOwnerAmount(financial.creditsAndServicesRevenueFcfa)}
                  </dd>
                </div>
              </dl>
              {adminOverview?.adminPayoutSummary && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3 text-xs text-slate-500">
                  {isFr ? 'Encaissement marchand configuré (côté serveur uniquement, jamais PIN):' : 'Server Merchant Payout:'}{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {adminOverview.adminPayoutSummary.maskedReceivingPhone}
                  </span>
                </div>
              )}
            </section>
          )}

          {/* 10-Stream Service Catalog */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? `Catalogue commercial NEXUS (${catalog.length} offres)` : `NEXUS Commercial Service Catalog (${catalog.length})`}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pe-3">Code</th>
                    <th className="py-2 pe-3">{isFr ? 'Offre' : 'Offer'}</th>
                    <th className="py-2 pe-3">{isFr ? 'Prix FCFA' : 'Price FCFA'}</th>
                    <th className="py-2 text-end">{isFr ? 'Action' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {catalog.map((item) => (
                    <tr key={item.code}>
                      <td className="py-2.5 pe-3 font-mono text-blue-600 dark:text-blue-400">{item.code}</td>
                      <td className="py-2.5 pe-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {isFr ? item.nameFr : item.nameEn}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.revenueType} · {item.billingUnit}
                        </div>
                      </td>
                      <td className="py-2.5 pe-3">
                        <input
                          type="number"
                          min={0}
                          value={editingPrice[item.code] ?? String(item.unitPriceFcfa)}
                          onChange={(e) =>
                            setEditingPrice((p) => ({ ...p, [item.code]: e.target.value }))
                          }
                          className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td className="py-2.5 text-end">
                        <button
                          type="button"
                          onClick={async () => {
                            setFeedback(null);
                            const res = await apiRequest(`/api/owner/catalog/${encodeURIComponent(item.code)}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ unitPriceFcfa: Number(editingPrice[item.code]) }),
                              lang: settings.language,
                            });
                            if (!res.ok) {
                              setFeedback({ type: 'err', text: res.error ?? 'Erreur mise à jour tarif.' });
                            } else {
                              setFeedback({ type: 'ok', text: `${item.code} mis à jour.` });
                              await loadOwnerSection();
                            }
                          }}
                          className="rounded bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-500"
                        >
                          {isFr ? 'Enregistrer' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <PlansAndPayPalSection
            lang={settings.language}
            currency={activeCurrency}
            plans={plans}
            planHistory={planHistory}
            paypalStatus={paypalStatus}
            paypalPayments={(adminOverview?.payments ?? []).filter((p) => p.provider === 'paypal')}
            onRefresh={loadOwnerSection}
            onFeedback={setFeedback}
          />
        </div>
      )}

      {/* ==================== 2. CLIENTS & ORGS ==================== */}
      {currentPage === 'owner-clients' && (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? `Organisations multi-tenants (${allOrgs.length})` : `Organizations (${allOrgs.length})`}
            </h2>
            {allOrgs.length === 0 ? (
              <p className="rounded border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500">
                {isFr
                  ? 'Aucun client ni organisation multi-tenant enregistré pour le moment.'
                  : 'No client organizations registered yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 pe-3">ID / Nom</th>
                      <th className="py-2 pe-3">Secteur & Pays</th>
                      <th className="py-2 pe-3">Membres</th>
                      <th className="py-2">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {allOrgs.map((org) => (
                      <tr key={org.id}>
                        <td className="py-2.5 pe-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{org.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{org.id}</div>
                        </td>
                        <td className="py-2.5 pe-3">{org.sector} · {org.country} ({org.currency})</td>
                        <td className="py-2.5 pe-3 font-mono">{org.membersCount ?? 1}</td>
                        <td className="py-2.5 font-mono text-emerald-600 dark:text-emerald-400">{org.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isFr ? `Clients approuvés pour la messagerie (${approvedClients.length})` : `Approved Clients (${approvedClients.length})`}
            </h2>
            {approvedClients.length === 0 ? (
              <p className="rounded border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500">
                {isFr
                  ? 'Aucun client approuvé pour la messagerie pour le moment.'
                  : 'No approved messaging clients yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {approvedClients.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold">{c.userFullName || c.userId}</div>
                      <div className="font-mono text-slate-500">{c.userEmail} · Statut: {c.status}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/owner/approved-clients/${encodeURIComponent(c.userId)}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ messagingEnabled: !c.messagingEnabled }),
                            lang: settings.language,
                          });
                          await loadOwnerSection();
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {c.messagingEnabled
                          ? isFr ? 'Couper messagerie' : 'Disable Messaging'
                          : isFr ? 'Activer messagerie' : 'Enable Messaging'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/owner/approved-clients/${encodeURIComponent(c.userId)}`, {
                            method: 'PATCH',
                            body: JSON.stringify({
                              status: c.status === 'suspended' ? 'accepted' : 'suspended',
                            }),
                            lang: settings.language,
                          });
                          await loadOwnerSection();
                        }}
                        className="rounded border border-rose-500/40 px-2.5 py-1 text-rose-600 dark:text-rose-400"
                      >
                        {c.status === 'suspended' ? 'Réactiver' : 'Suspendre'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== 3. SELECTIVE CONTACT MODERATION ==================== */}
      {currentPage === 'owner-contacts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'new', 'reviewing', 'accepted', 'refused', 'suspended', 'blocked'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setContactFilter(s)}
                className={`rounded border px-3 py-1 text-xs font-medium ${
                  contactFilter === s
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {contacts.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-8 text-center text-sm text-slate-500">
              {isFr ? 'Aucune demande de contact dans cette catégorie.' : 'No contact requests in this filter.'}
            </div>
          ) : (
            <div className="space-y-3">
              {contacts.map((req) => (
                <article
                  key={req.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-slate-900 dark:text-white">
                        {req.companyName} — {req.fullName}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {req.email} · {req.sector} · {req.country} · {req.estimatedAgents} agent(s)
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {req.status}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">{req.needSummary}</p>
                  <input
                    type="text"
                    value={noteDrafts[req.id] ?? ''}
                    onChange={(e) => setNoteDrafts((n) => ({ ...n, [req.id]: e.target.value }))}
                    placeholder={isFr ? 'Notes internes propriétaire...' : 'Owner internal notes...'}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-1.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/owner/contact-requests/${encodeURIComponent(req.id)}`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            status: 'accepted',
                            internalNotes: noteDrafts[req.id],
                            messagingEnabled: true,
                          }),
                          lang: settings.language,
                        });
                        setFeedback({ type: 'ok', text: `Demande ${req.companyName} acceptée (messagerie activée si compte inscrit).` });
                        await loadOwnerSection();
                      }}
                      className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      {isFr ? 'Accepter & Ouvrir Messagerie' : 'Accept & Unlock Messaging'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/owner/contact-requests/${encodeURIComponent(req.id)}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'refused', internalNotes: noteDrafts[req.id] }),
                          lang: settings.language,
                        });
                        await loadOwnerSection();
                      }}
                      className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
                    >
                      {isFr ? 'Refuser' : 'Refuse'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/owner/contact-requests/${encodeURIComponent(req.id)}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'blocked', internalNotes: noteDrafts[req.id] }),
                          lang: settings.language,
                        });
                        setFeedback({ type: 'ok', text: `Identité ${req.email} ajoutée à la liste de blocage.` });
                        await loadOwnerSection();
                      }}
                      className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
                    >
                      {isFr ? 'Bloquer définitivement' : 'Block Identity'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 4. OWNER MESSAGING INBOX ==================== */}
      {currentPage === 'owner-messaging' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'prospect', 'accepted', 'paying', 'suspended', 'refused'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setConvFilter(c)}
                className={`rounded border px-3 py-1 text-xs font-medium ${
                  convFilter === c
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-2">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => void openThread(conv.id)}
                  className={`w-full text-start rounded-lg border p-3 text-xs ${
                    selectedConv?.conversation.id === conv.id
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]'
                  }`}
                >
                  <div className="font-semibold text-slate-900 dark:text-white truncate">{conv.subject}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {conv.clientFullName} ({conv.clientEmail})
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-blue-600 dark:text-blue-400">
                    {conv.category} · {conv.status}
                  </div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
              {!selectedConv ? (
                <p className="text-sm text-slate-500">
                  {isFr ? 'Sélectionnez une conversation.' : 'Select a conversation.'}
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <h2 className="font-display text-base font-semibold">{selectedConv.conversation.subject}</h2>
                      <div className="font-mono text-xs text-slate-500">
                        {selectedConv.conversation.clientFullName} · {selectedConv.conversation.status}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(
                            `/api/owner/messaging/conversations/${encodeURIComponent(selectedConv.conversation.id)}`,
                            {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status:
                                  selectedConv.conversation.status === 'muted_by_owner'
                                    ? 'open'
                                    : 'muted_by_owner',
                              }),
                              lang: settings.language,
                            }
                          );
                          await loadOwnerSection();
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
                      >
                        {selectedConv.conversation.status === 'muted_by_owner' ? 'Unmute' : 'Mute'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(
                            `/api/owner/messaging/conversations/${encodeURIComponent(selectedConv.conversation.id)}`,
                            { method: 'PATCH', body: JSON.stringify({ status: 'archived' }), lang: settings.language }
                          );
                          await loadOwnerSection();
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
                      >
                        Archive
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {selectedConv.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded p-3 text-xs ${
                          m.isInternalForward
                            ? 'border border-amber-500/40 bg-amber-500/10'
                            : m.senderRole === 'owner'
                              ? 'bg-blue-600/10 ms-6'
                              : 'bg-slate-50 dark:bg-[#070D1A] me-6'
                        }`}
                      >
                        <div className="flex justify-between font-mono text-[10px] text-slate-500 mb-1">
                          <span>
                            {m.senderRole.toUpperCase()}{' '}
                            {m.isInternalForward
                              ? isFr ? '· NOTE INTERNE PRIVÉE' : '· PRIVATE INTERNAL NOTE'
                              : ''}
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
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiRequest(
                        `/api/owner/messaging/conversations/${encodeURIComponent(selectedConv.conversation.id)}/reply`,
                        {
                          method: 'POST',
                          body: JSON.stringify({ body: replyText, isInternalForward }),
                          lang: settings.language,
                        }
                      );
                      setReplyText('');
                      await openThread(selectedConv.conversation.id);
                    }}
                    className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3"
                  >
                    <textarea
                      rows={2}
                      required
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={isFr ? 'Réponse propriétaire...' : 'Owner reply...'}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs"
                    />
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={isInternalForward}
                          onChange={(e) => setIsInternalForward(e.target.checked)}
                        />
                        <span>{isFr ? 'Note / Transfert interne (masqué au client)' : 'Internal forward note (hidden from client)'}</span>
                      </label>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isFr ? 'Envoyer' : 'Send'}</span>
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 5. OWNER SECURITY & ALERTS ==================== */}
      {currentPage === 'owner-security' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-6">
            {/* Private Phone & Reauth */}
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Lock className="h-4 w-4 text-blue-500" aria-hidden="true" />
                <span>{isFr ? 'Téléphone privé de sécurité (masqué & chiffré)' : 'Private Owner Security Phone'}</span>
              </h2>
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <div>
                  {isFr ? 'Numéro enregistré :' : 'Stored masked phone:'}{' '}
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {security?.maskedPhone ?? 'Non configuré'}
                  </span>{' '}
                  {security?.phoneVerified ? '✓ Vérifié OTP' : '· Non vérifié'}
                </div>
                <div className="text-amber-700 dark:text-amber-300">
                  {security ? (isFr ? security.smsHonestStatusFr : security.smsHonestStatusEn) : ''}
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setFeedback(null);
                  const res = await apiRequest<{ security?: OwnerSecuritySummary }>('/api/owner/security/phone', {
                    method: 'POST',
                    body: JSON.stringify({ currentPassword: reauthPassword, phone: phoneInput }),
                    lang: settings.language,
                  });
                  if (!res.ok) {
                    setFeedback({ type: 'err', text: res.error ?? 'Échec modification.' });
                    return;
                  }
                  if (res.data?.security) setSecurity(res.data.security);
                  setReauthPassword('');
                  setPhoneInput('');
                  setFeedback({ type: 'ok', text: isFr ? 'Numéro chiffré enregistré.' : 'Encrypted phone saved.' });
                }}
                className="space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-3"
              >
                <input
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+221771234567"
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-xs"
                />
                <PasswordInput
                  id="owner-phone-reauth"
                  required
                  value={reauthPassword}
                  onChange={setReauthPassword}
                  placeholder={isFr ? 'Mot de passe propriétaire actuel (ré-authentification)' : 'Current owner password'}
                  className="text-xs"
                />
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  {isFr ? 'Mettre à jour avec ré-authentification' : 'Update with Re-auth'}
                </button>
              </form>

              {security?.configured && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setFeedback(null);
                        const res = await apiRequest<{ detail?: string; previewOtp?: string }>(
                          '/api/owner/security/otp/send',
                          { method: 'POST', lang: settings.language }
                        );
                        if (!res.ok) setFeedback({ type: 'err', text: res.error ?? 'Erreur OTP.' });
                        else {
                          setPreviewOtp(res.data?.previewOtp ?? null);
                          setFeedback({ type: 'ok', text: res.data?.detail ?? 'OTP traité.' });
                        }
                      }}
                      className="rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
                    >
                      {isFr ? 'Envoyer code OTP' : 'Send OTP Code'}
                    </button>
                    {previewOtp && (
                      <span className="font-mono text-xs text-blue-600 dark:text-blue-400 self-center">
                        Preview OTP: {previewOtp}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      placeholder="123456"
                      className="w-32 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiRequest<{ security?: OwnerSecuritySummary }>(
                          '/api/owner/security/otp/verify',
                          { method: 'POST', body: JSON.stringify({ code: otpInput }), lang: settings.language }
                        );
                        if (!res.ok) setFeedback({ type: 'err', text: res.error ?? 'OTP invalide.' });
                        else {
                          if (res.data?.security) setSecurity(res.data.security);
                          setOtpInput('');
                          setPreviewOtp(null);
                          setFeedback({ type: 'ok', text: 'Téléphone vérifié par OTP.' });
                        }
                      }}
                      className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      {isFr ? 'Vérifier OTP' : 'Verify OTP'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Backup codes & alert toggles */}
            {security && (
              <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold flex items-center gap-2">
                    <Key className="h-4 w-4 text-blue-500" aria-hidden="true" />
                    <span>{isFr ? 'Règles d’alertes & Codes de secours' : 'Alert Rules & Backup Codes'}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiRequest<{
                        security?: OwnerSecuritySummary;
                        generatedBackupCodes?: string[];
                      }>('/api/owner/security/config', {
                        method: 'PATCH',
                        body: JSON.stringify({ regenerateBackupCodes: true }),
                        lang: settings.language,
                      });
                      if (res.ok && res.data?.generatedBackupCodes) {
                        setBackupCodes(res.data.generatedBackupCodes);
                      }
                    }}
                    className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
                  >
                    {isFr ? 'Générer codes de secours' : 'Generate Backup Codes'}
                  </button>
                </div>

                {backupCodes && (
                  <div className="rounded border border-amber-500/40 bg-amber-500/10 p-3 font-mono text-xs space-y-1">
                    <div className="font-sans font-semibold">
                      {isFr ? 'Codes à usage unique (conservez-les en lieu sûr) :' : 'Single-use backup codes:'}
                    </div>
                    <div className="grid grid-cols-2 gap-1">{backupCodes.map((c) => <div key={c}>{c}</div>)}</div>
                  </div>
                )}

                <div className="space-y-2 text-xs">
                  {(
                    [
                      ['onNewClient', isFr ? 'Nouveau client inscrit' : 'New client signup'],
                      ['onPaymentReceived', isFr ? 'Paiement confirmé' : 'Payment received'],
                      ['onPaymentFailed', isFr ? 'Échec de paiement' : 'Payment failed'],
                      ['onCriticalAgentAction', isFr ? 'Action critique / bloquée agent IA' : 'Critical AI agent action'],
                      ['onNewContactRequest', isFr ? 'Nouvelle demande de contact' : 'New contact request'],
                      ['onSensitiveSecurityEvent', isFr ? 'Événement sécurité sensible' : 'Sensitive security event'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between gap-3">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(security.alerts?.[key])}
                        onChange={async (e) => {
                          const res = await apiRequest<{ security?: OwnerSecuritySummary }>(
                            '/api/owner/security/config',
                            {
                              method: 'PATCH',
                              body: JSON.stringify({ alerts: { [key]: e.target.checked } }),
                              lang: settings.language,
                            }
                          );
                          if (res.ok && res.data?.security) setSecurity(res.data.security);
                        }}
                      />
                    </label>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Notifications Center */}
          <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-4 self-start">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Bell className="h-4 w-4 text-blue-500" aria-hidden="true" />
                <span>{isFr ? `Journal des alertes (${notifications.length})` : `Notifications (${notifications.length})`}</span>
              </h2>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest('/api/owner/notifications/read', {
                    method: 'POST',
                    body: JSON.stringify({}),
                    lang: settings.language,
                  });
                  await loadOwnerSection();
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isFr ? 'Tout marquer lu' : 'Mark all read'}</span>
              </button>
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">{isFr ? 'Aucune notification.' : 'No notifications.'}</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded border p-3 text-xs space-y-1 ${
                      n.readAt
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A]'
                        : 'border-blue-500/40 bg-blue-500/5'
                    }`}
                  >
                    <div className="flex justify-between font-mono text-[10px] text-slate-500">
                      <span>
                        {n.severity.toUpperCase()} · {n.channel} · {n.deliveryStatus}
                      </span>
                      <span>
                        {formatDateWithLocale(n.createdAt, {
                          language: settings.language,
                          timezone: settings.timezone,
                          dateFormat: settings.dateFormat,
                          includeTime: true,
                        })}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">{n.title}</div>
                    <div className="text-slate-600 dark:text-slate-300">{n.body}</div>
                  </div>
                ))
              )}
            </div>
          </section>

          <div className="lg:col-span-12">
            <CodesAndNotificationsSection
              lang={settings.language}
              verificationLogs={verificationLogs}
              centralNotifications={centralNotifications}
              onRefresh={loadOwnerSection}
              onFeedback={setFeedback}
            />
          </div>
        </div>
      )}

      {currentPage === 'owner-auth-diagnostics' && (
        <AuthDiagnosticsSection
          diagnostics={authDiagnostics}
          loading={diagLoading}
          probing={diagProbing}
          onRefresh={loadAuthDiagnostics}
          onFeedback={setFeedback}
        />
      )}
    </div>
  );
};
