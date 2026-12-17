import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_POLICY, DEFAULT_SETTINGS } from '../data/seedData';
import {
  applyHumanDecision,
  evaluateAction,
  generateAgentId,
  generateRequestId,
  getNextAuditId,
  getNextRequestSequence,
} from '../engine/policyEngine';
import { TRANSLATIONS, TranslationPack } from '../i18n/translations';
import { getUiCopy } from '../i18n/uiCopy';
import {
  getLanguageDirection,
  normalizeCurrency,
  normalizeDateFormat,
  normalizeLanguage,
  normalizeTimezone,
} from '../../shared/i18n';
import type { RbacProfileKey } from '../../shared/rbac';
import {
  apiRequest,
  BackendHealthStatus,
  checkBackendHealth,
  setInMemorySessionToken,
} from '../lib/apiClient';
import {
  ActiveSessionInfo,
  AdminAuditEntry,
  AdminClientDetails,
  AdminSaasOverview,
  AdminStatusInfo,
  AdminUserSummary,
  AgentCategory,
  AgentRulesConfig,
  AppSettings,
  AuditLogEntry,
  AuthUser,
  BillingOverview,
  BillingPlan,
  DemoAgent,
  EvaluationResult,
  HumanApprovalRequest,
  InvoiceRecord,
  MultiProviderReadiness,
  OrganizationRecord,
  PageId,
  PaymentMethodCode,
  PaymentProviderCode,
  PaymentRecord,
  PlanCode,
  PolicyConfig,
  PublicAppConfig,
  SaasClientAgent,
  SimulationInput,
  UserPermissions,
  UserRole,
  UserStatus,
  WaveReadiness,
  WorkspaceMode,
} from '../types/nexus';
import { DEFAULT_PLAN_CATALOG, type ExtraAgentQuote } from '../../shared/billing';

const DEMO_STORAGE_KEY = 'nexus_ai_gateway_demo_v1';
const VISITOR_LANGUAGE_STORAGE_KEY = 'nexus_preferred_language_v1';

interface PersistedWorkspace {
  agents: DemoAgent[];
  policy: PolicyConfig;
  approvals: HumanApprovalRequest[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
}

function readStoredVisitorLanguage(): AppSettings['language'] {
  try {
    const raw = localStorage.getItem(VISITOR_LANGUAGE_STORAGE_KEY);
    if (raw) {
      return normalizeLanguage(raw, DEFAULT_SETTINGS.language);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SETTINGS.language;
}

function writeStoredVisitorLanguage(lang: AppSettings['language']) {
  try {
    localStorage.setItem(VISITOR_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

function loadDemoState(): PersistedWorkspace {
  const visitorLang = readStoredVisitorLanguage();
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      if (
        Array.isArray(parsed.agents) &&
        parsed.policy &&
        Array.isArray(parsed.approvals) &&
        Array.isArray(parsed.auditLogs) &&
        parsed.settings
      ) {
        return {
          agents: parsed.agents,
          policy: parsed.policy,
          approvals: parsed.approvals,
          auditLogs: parsed.auditLogs,
          settings: {
            ...DEFAULT_SETTINGS,
            ...parsed.settings,
            language: normalizeLanguage(parsed.settings.language ?? visitorLang, visitorLang),
          },
        };
      }
    }
  } catch {
    // Fall back to deterministic seed state
  }
  return {
    agents: [],
    policy: DEFAULT_POLICY,
    approvals: [],
    auditLogs: [],
    settings: {
      ...DEFAULT_SETTINGS,
      language: visitorLang,
    },
  };
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  requiresEmailVerification?: boolean;
  verificationChannel?: 'email';
  verificationExpiresAt?: string;
  delivered?: boolean;
  deliveryDetail?: string;
  emailDelivery?: 'resend' | 'brevo' | 'none';
}

export interface DashboardSummary {
  agentsCount: number;
  activeAgentsCount: number;
  totalActions: number;
  allowedActions: number;
  blockedActions: number;
  pendingApprovalsCount: number;
  apiKeysCount: number;
  organizationsCount: number;
  auditEventsCount: number;
  activePlanCode: PlanCode | null;
  subscriptionStatus: string;
  recentActions: Array<{
    id: string;
    requestId: string;
    agentName: string;
    requestedAction: string;
    category: string;
    decision: string;
    riskLevel: string;
    createdAt: string;
  }>;
  generatedAt: string;
}

interface NexusContextValue {
  currentPage: PageId;
  navigate: (page: PageId) => void;
  user: AuthUser | null;
  authReady: boolean;
  backendHealth: BackendHealthStatus | null;
  publicAppConfig: PublicAppConfig | null;
  adminStatus: AdminStatusInfo | null;
  dashboardSummary: DashboardSummary | null;
  refreshDashboardSummary: () => Promise<DashboardSummary | null>;
  refreshBackendHealth: () => Promise<BackendHealthStatus>;
  refreshPublicAppConfig: () => Promise<PublicAppConfig | null>;
  workspaceMode: WorkspaceMode;
  switchMode: (mode: WorkspaceMode) => void;
  organizations: OrganizationRecord[];
  activeOrganizationId: string | null;
  setActiveOrganizationId: (orgId: string | null) => void;
  refreshOrganizations: () => Promise<OrganizationRecord[]>;
  pendingVerification: {
    email: string;
    phone: string;
    channel: 'email' | 'sms';
    expiresAt: string | null;
  };
  setPendingVerification: React.Dispatch<
    React.SetStateAction<{
      email: string;
      phone: string;
      channel: 'email' | 'sms';
      expiresAt: string | null;
    }>
  >;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<AuthActionResult>;
  register: (input: {
    fullName: string;
    email: string;
    phone?: string;
    verificationChannel?: 'email';
    organization?: string;
    country?: string;
    sector?: string;
    termsAccepted?: boolean;
    password: string;
    confirmPassword?: string;
  }) => Promise<AuthActionResult>;
  verifyEmail: (email: string, code: string) => Promise<AuthActionResult>;
  resendVerification: (email: string, channel?: 'email') => Promise<AuthActionResult>;
  forgotPassword: (email: string) => Promise<AuthActionResult>;
  resetPassword: (input: {
    email: string;
    code: string;
    newPassword: string;
    confirmPassword?: string;
  }) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  updateProfile: (input: { fullName: string; organization?: string }) => Promise<AuthActionResult>;
  syncAuthenticatedUser: (nextUser: AuthUser) => void;
  listSessions: () => Promise<{ ok: boolean; sessions?: ActiveSessionInfo[]; error?: string }>;
  revokeSession: (sessionId: string) => Promise<AuthActionResult>;
  claimAdmin: (adminSecret?: string) => Promise<AuthActionResult>;
  listAdminUsers: () => Promise<{ ok: boolean; users?: AdminUserSummary[]; error?: string }>;
  setUserAccountStatus: (userId: string, status: UserStatus) => Promise<AuthActionResult>;
  updateUserAccess: (
    userId: string,
    input: { role?: UserRole; permissions?: Partial<UserPermissions>; rbacProfile?: RbacProfileKey }
  ) => Promise<AuthActionResult>;
  listAdminAuditLogs: () => Promise<{ ok: boolean; logs?: AdminAuditEntry[]; error?: string }>;
  plansCatalog: BillingPlan[];
  publicWaveReadiness: WaveReadiness | null;
  publicMultiProviderReadiness: MultiProviderReadiness | null;
  billingOverview: BillingOverview | null;
  billingLoading: boolean;
  refreshBillingOverview: () => Promise<BillingOverview | null>;
  startWaveCheckout: (input: {
    kind: 'subscription' | 'upgrade' | 'renewal' | 'extra_agent';
    planCode?: PlanCode;
    paymentMethod?: PaymentMethodCode;
    preferredProvider?: PaymentProviderCode;
    paypalCurrency?: string;
    extraAgentsCount?: number;
    agentDraft?: {
      name: string;
      description: string;
      category: AgentCategory;
      rules?: Partial<AgentRulesConfig>;
    };
  }) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    payment?: PaymentRecord;
    invoice?: InvoiceRecord;
    provider?: PaymentProviderCode;
    paymentMethod?: PaymentMethodCode;
    waveConfigured?: boolean;
    waveReadiness?: WaveReadiness;
    multiProviderReadiness?: MultiProviderReadiness;
    configMessage?: string;
  }>;
  verifyWavePayment: (paymentId: string) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    payment?: PaymentRecord;
    message?: string;
  }>;
  capturePayPalPayment: (lookup: {
    paymentId?: string;
    orderReference?: string;
    providerOrderId?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    payment?: PaymentRecord;
    alreadyProcessed?: boolean;
    message?: string;
  }>;
  cancelPayPalPayment: (lookup: {
    paymentId?: string;
    orderReference?: string;
    providerOrderId?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    payment?: PaymentRecord;
    message?: string;
  }>;
  createSaasAgent: (input: {
    name: string;
    description: string;
    category: AgentCategory;
    rules?: Partial<AgentRulesConfig>;
  }) => Promise<{
    ok: boolean;
    agent?: SaasClientAgent;
    error?: string;
    code?: string;
    quote?: ExtraAgentQuote;
  }>;
  updateSaasAgent: (
    agentId: string,
    input: {
      name?: string;
      description?: string;
      category?: AgentCategory;
      status?: 'active' | 'suspended';
      rules?: Partial<AgentRulesConfig>;
    }
  ) => Promise<{ ok: boolean; agent?: SaasClientAgent; error?: string; code?: string }>;
  deleteSaasAgent: (agentId: string) => Promise<{ ok: boolean; error?: string; code?: string }>;
  getAdminSaasOverview: () => Promise<{ ok: boolean; overview?: AdminSaasOverview; error?: string }>;
  getAdminClientDetails: (
    userId: string
  ) => Promise<{ ok: boolean; details?: AdminClientDetails; error?: string }>;
  updatePlanByAdmin: (
    planCode: PlanCode,
    input: {
      monthlyPriceFcfa?: number;
      includedAgents?: number;
      extraAgentPriceFcfa?: number;
      descriptionFr?: string;
      descriptionEn?: string;
      isActive?: boolean;
    }
  ) => Promise<{ ok: boolean; plan?: BillingPlan; error?: string }>;
  refundPaymentByAdmin: (
    paymentId: string,
    reason?: string
  ) => Promise<{ ok: boolean; payment?: PaymentRecord; error?: string }>;
  agents: DemoAgent[];
  policy: PolicyConfig;
  approvals: HumanApprovalRequest[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
  t: TranslationPack;
  canPerform: (permission: keyof UserPermissions) => boolean;
  workspaceSyncError: string | null;
  registerAgent: (input: { name: string; purpose: string; category: AgentCategory }) => DemoAgent | null;
  toggleAgentStatus: (agentId: string) => void;
  updatePolicy: (nextPolicy: PolicyConfig) => void;
  resetDefaultPolicy: () => void;
  simulateAction: (input: SimulationInput) => EvaluationResult | null;
  approveRequest: (requestId: string) => void;
  rejectRequest: (requestId: string) => void;
  updateSettings: (nextSettings: Partial<AppSettings>) => void;
  updateLocalePreferences: (input: {
    language?: AppSettings['language'];
    timezone?: string;
    dateFormat?: AppSettings['dateFormat'];
    currency?: AppSettings['currency'];
  }) => Promise<void>;
  resetDemoData: () => void;
}

const NexusContext = createContext<NexusContextValue | null>(null);

export const NexusProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialDemo = useMemo(() => loadDemoState(), []);

  const [demoState, setDemoState] = useState<PersistedWorkspace>(initialDemo);
  const [accountState, setAccountState] = useState<PersistedWorkspace | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus | null>(null);
  const [publicAppConfig, setPublicAppConfig] = useState<PublicAppConfig | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminStatusInfo | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('demo');
  const [workspaceSyncError, setWorkspaceSyncError] = useState<string | null>(null);
  const [plansCatalog, setPlansCatalog] = useState<BillingPlan[]>([
    DEFAULT_PLAN_CATALOG.STARTER,
    DEFAULT_PLAN_CATALOG.PRO,
  ]);
  const [publicWaveReadiness, setPublicWaveReadiness] = useState<WaveReadiness | null>(null);
  const [publicMultiProviderReadiness, setPublicMultiProviderReadiness] =
    useState<MultiProviderReadiness | null>(null);
  const [billingOverview, setBillingOverview] = useState<BillingOverview | null>(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [pendingVerification, setPendingVerification] = useState<{
    email: string;
    phone: string;
    channel: 'email' | 'sms';
    expiresAt: string | null;
  }>({
    email: '',
    phone: '',
    channel: 'email',
    expiresAt: null,
  });

  const skipNextAccountSyncRef = useRef(false);

  const [currentPage, setCurrentPage] = useState<PageId>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return 'dashboard';
      }
      const pageParam = params.get('page');
      const validPages: PageId[] = [
        'landing',
        'presentation',
        'features',
        'dashboard',
        'subscriptions',
        'billing',
        'agents',
        'policies',
        'simulator',
        'approvals',
        'audit',
        'analytics',
        'settings',
        'documentation',
        'about',
        'account',
        'register',
        'login',
        'verify-code',
        'forgot-password',
        'organizations',
        'integrations',
        'api',
        'messaging',
        'owner-control',
        'owner-revenue',
        'owner-clients',
        'owner-contacts',
        'owner-messaging',
        'owner-security',
        'owner-auth-diagnostics',
      ];
      if (pageParam === 'pricing') return 'subscriptions';
      if (pageParam && validPages.includes(pageParam as PageId)) {
        return pageParam as PageId;
      }
      const pathSlug = window.location.pathname.replace(/^\/+|\/+$/g, '');
      if (pathSlug === 'pricing') return 'subscriptions';
      if (pathSlug && validPages.includes(pathSlug as PageId)) {
        return pathSlug as PageId;
      }
    }
    return 'landing';
  });

  const activeWorkspace: PersistedWorkspace =
    workspaceMode === 'account' && user && accountState ? accountState : demoState;
  const activeLanguage = normalizeLanguage(activeWorkspace.settings.language, 'fr');
  const activeLanguageRef = useRef(activeLanguage);
  activeLanguageRef.current = activeLanguage;

  const refreshDashboardSummary = useCallback(async (): Promise<DashboardSummary | null> => {
    const res = await apiRequest<{ summary?: DashboardSummary }>('/api/dashboard/summary', {
      method: 'GET',
      lang: activeLanguageRef.current,
    });
    if (res.ok && res.data?.summary) {
      setDashboardSummary(res.data.summary);
      return res.data.summary;
    }
    return null;
  }, []);

  const fetchAccountWorkspace = useCallback(async () => {
    const wsRes = await apiRequest<{ workspace?: PersistedWorkspace }>('/api/workspace', {
      method: 'GET',
      lang: activeLanguageRef.current,
    });
    if (wsRes.ok && wsRes.data?.workspace) {
      skipNextAccountSyncRef.current = true;
      const wsSettings = wsRes.data.workspace.settings ?? DEFAULT_SETTINGS;
      const resolvedLang = normalizeLanguage(wsSettings.language, activeLanguageRef.current);
      writeStoredVisitorLanguage(resolvedLang);
      setDemoState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          language: resolvedLang,
        },
      }));
      setAccountState({
        agents: wsRes.data.workspace.agents ?? [],
        policy: wsRes.data.workspace.policy ?? DEFAULT_POLICY,
        approvals: wsRes.data.workspace.approvals ?? [],
        auditLogs: wsRes.data.workspace.auditLogs ?? [],
        settings: {
          ...DEFAULT_SETTINGS,
          ...wsSettings,
          language: resolvedLang,
          timezone: normalizeTimezone(wsSettings.timezone, DEFAULT_SETTINGS.timezone),
          dateFormat: normalizeDateFormat(wsSettings.dateFormat, DEFAULT_SETTINGS.dateFormat),
          currency: normalizeCurrency(wsSettings.currency, DEFAULT_SETTINGS.currency),
        },
      });
    }
  }, []);

  const refreshOrganizations = useCallback(async (): Promise<OrganizationRecord[]> => {
    const res = await apiRequest<{ organizations?: OrganizationRecord[] }>('/api/orgs', {
      method: 'GET',
      lang: activeLanguageRef.current,
    });
    if (res.ok && res.data?.organizations) {
      setOrganizations(res.data.organizations);
      setActiveOrganizationId((prev) =>
        prev && res.data!.organizations!.some((o) => o.id === prev)
          ? prev
          : res.data!.organizations![0]?.id ?? null
      );
      return res.data.organizations;
    }
    return [];
  }, []);

  const refreshBillingOverview = useCallback(async (): Promise<BillingOverview | null> => {
    setBillingLoading(true);
    const res = await apiRequest<{ overview?: BillingOverview }>('/api/billing/overview', {
      method: 'GET',
      lang: activeLanguageRef.current,
    });
    setBillingLoading(false);
    if (res.ok && res.data?.overview) {
      setBillingOverview(res.data.overview);
      if (res.data.overview.plans?.length) {
        setPlansCatalog(res.data.overview.plans);
      }
      setPublicWaveReadiness(res.data.overview.waveReadiness);
      if (res.data.overview.multiProviderReadiness) {
        setPublicMultiProviderReadiness(res.data.overview.multiProviderReadiness);
      }
      return res.data.overview;
    }
    return null;
  }, []);

  const refreshPublicAppConfig = useCallback(async (): Promise<PublicAppConfig | null> => {
    const res = await apiRequest<{ config?: PublicAppConfig }>('/api/app-config', {
      method: 'GET',
      lang: activeLanguageRef.current,
    });
    if (res.ok && res.data?.config) {
      setPublicAppConfig(res.data.config);
      return res.data.config;
    }
    return null;
  }, []);

  const refreshBackendHealth = useCallback(async (): Promise<BackendHealthStatus> => {
    const lang = activeLanguageRef.current;
    const health = await checkBackendHealth(lang);
    setBackendHealth(health);
    const [adminRes, plansRes, cfgRes] = await Promise.all([
      apiRequest<AdminStatusInfo>('/api/auth/admin-status', {
        method: 'GET',
        lang,
      }),
      apiRequest<{
        plans?: BillingPlan[];
        waveReadiness?: WaveReadiness;
        multiProviderReadiness?: MultiProviderReadiness;
      }>('/api/plans', {
        method: 'GET',
        lang,
      }),
      apiRequest<{ config?: PublicAppConfig }>('/api/app-config', {
        method: 'GET',
        lang,
      }),
    ]);
    if (adminRes.ok && adminRes.data) {
      setAdminStatus(adminRes.data);
    }
    if (plansRes.ok && plansRes.data?.plans?.length) {
      setPlansCatalog(plansRes.data.plans);
      if (plansRes.data.waveReadiness) {
        setPublicWaveReadiness(plansRes.data.waveReadiness);
      }
      if (plansRes.data.multiProviderReadiness) {
        setPublicMultiProviderReadiness(plansRes.data.multiProviderReadiness);
      }
    }
    if (cfgRes.ok && cfgRes.data?.config) {
      setPublicAppConfig(cfgRes.data.config);
    }
    return health;
  }, []);

  // Bootstrap authentication state and backend connectivity once on initial mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const bootLang = activeLanguageRef.current;
        const [health, meRes, adminRes, plansRes, cfgRes] = await Promise.all([
          checkBackendHealth(bootLang),
          apiRequest<{ user: AuthUser | null }>('/api/auth/me', { method: 'GET', lang: bootLang }),
          apiRequest<AdminStatusInfo>('/api/auth/admin-status', { method: 'GET', lang: bootLang }),
          apiRequest<{
            plans?: BillingPlan[];
            waveReadiness?: WaveReadiness;
            multiProviderReadiness?: MultiProviderReadiness;
          }>('/api/plans', {
            method: 'GET',
            lang: bootLang,
          }),
          apiRequest<{ config?: PublicAppConfig }>('/api/app-config', {
            method: 'GET',
            lang: bootLang,
          }),
        ]);
        if (!active) return;
        setBackendHealth(health);
        if (cfgRes.ok && cfgRes.data?.config) {
          setPublicAppConfig(cfgRes.data.config);
        }
        if (adminRes.ok && adminRes.data) {
          setAdminStatus(adminRes.data);
        }
        if (plansRes.ok && plansRes.data?.plans?.length) {
          setPlansCatalog(plansRes.data.plans);
          if (plansRes.data.waveReadiness) {
            setPublicWaveReadiness(plansRes.data.waveReadiness);
          }
          if (plansRes.data.multiProviderReadiness) {
            setPublicMultiProviderReadiness(plansRes.data.multiProviderReadiness);
          }
        }
        if (meRes.ok && meRes.data?.user) {
          setUser(meRes.data.user);
          await Promise.all([
            fetchAccountWorkspace(),
            refreshBillingOverview(),
            refreshOrganizations(),
            refreshDashboardSummary(),
          ]);
          if (active) setWorkspaceMode('account');
        }
      } finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchAccountWorkspace, refreshBillingOverview, refreshOrganizations, refreshDashboardSummary]);

  // Persist Demo Mode changes strictly to browser localStorage
  useEffect(() => {
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoState));
    } catch {
      // Ignore storage errors
    }
  }, [demoState]);

  // Persist Personal Account workspace changes to backend API
  useEffect(() => {
    if (!user || workspaceMode !== 'account' || !accountState) return;
    if (skipNextAccountSyncRef.current) {
      skipNextAccountSyncRef.current = false;
      return;
    }

    apiRequest('/api/workspace', {
      method: 'PUT',
      keepalive: true,
      body: JSON.stringify(accountState),
      lang: activeLanguage,
    })
      .then((res) => {
        if (!res.ok) {
          setWorkspaceSyncError(res.error ?? null);
        } else {
          setWorkspaceSyncError(null);
        }
      })
      .catch(() => {
        setWorkspaceSyncError(getUiCopy(activeLanguage).networkSyncError);
      });
  }, [accountState, user, workspaceMode, activeLanguage]);

  const setActiveWorkspace = useCallback(
    (updater: (prev: PersistedWorkspace) => PersistedWorkspace) => {
      if (workspaceMode === 'account' && user) {
        setAccountState((prev) =>
          updater(
            prev ?? {
              agents: [],
              policy: DEFAULT_POLICY,
              approvals: [],
              auditLogs: [],
              settings: DEFAULT_SETTINGS,
            }
          )
        );
      } else {
        setDemoState((prev) => updater(prev));
      }
    },
    [workspaceMode, user]
  );

  // Sync theme, html lang, html dir (RTL/LTR), and document title
  useEffect(() => {
    const root = document.documentElement;
    if (activeWorkspace.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const normalizedLang = normalizeLanguage(activeWorkspace.settings.language, 'fr');
    root.lang = normalizedLang;
    root.dir = getLanguageDirection(normalizedLang);
    document.title = `${activeWorkspace.settings.appName} — ${
      TRANSLATIONS[normalizedLang].tagline
    }`;
  }, [
    activeWorkspace.settings.theme,
    activeWorkspace.settings.language,
    activeWorkspace.settings.appName,
  ]);

  const navigate = (page: PageId) => {
    setCurrentPage(page);
    if (typeof window !== 'undefined') {
      const nextUrl = page === 'landing' ? '/' : `?page=${encodeURIComponent(page)}`;
      window.history.replaceState(null, '', nextUrl);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const switchMode = (mode: WorkspaceMode) => {
    if (mode === 'account' && !user) {
      navigate('account');
      return;
    }
    setWorkspaceMode(mode);
  };

  const login = async (
    email: string,
    password: string,
    rememberMe = false
  ): Promise<AuthActionResult> => {
    const res = await apiRequest<{ user?: AuthUser; sessionToken?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, rememberMe }),
      lang: activeLanguage,
    });

    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error, code: res.code };
    }

    if (res.data.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
    }
    setUser(res.data.user);
    await Promise.all([
      fetchAccountWorkspace(),
      refreshBillingOverview(),
      refreshBackendHealth(),
      refreshOrganizations(),
      refreshDashboardSummary(),
    ]);
    setWorkspaceMode('account');
    return { ok: true };
  };

  const register = async (input: {
    fullName: string;
    email: string;
    phone?: string;
    verificationChannel?: 'email';
    organization?: string;
    country?: string;
    sector?: string;
    termsAccepted?: boolean;
    password: string;
    confirmPassword?: string;
  }): Promise<AuthActionResult> => {
    const res = await apiRequest<{
      user?: AuthUser;
      requiresEmailVerification?: boolean;
      verificationChannel?: 'email';
      verificationExpiresAt?: string;
      delivered?: boolean;
      deliveryDetail?: string;
      emailDelivery?: 'resend' | 'brevo' | 'none';
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ ...input, verificationChannel: 'email' }),
      lang: activeLanguage,
    });

    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error, code: res.code };
    }

    setPendingVerification({
      email: input.email.trim(),
      phone: (input.phone ?? '').trim(),
      channel: 'email',
      expiresAt: res.data.verificationExpiresAt ?? new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    });

    return {
      ok: true,
      requiresEmailVerification: Boolean(res.data.requiresEmailVerification ?? true),
      verificationChannel: 'email',
      verificationExpiresAt: res.data.verificationExpiresAt,
      delivered: res.data.delivered,
      deliveryDetail: res.data.deliveryDetail,
      emailDelivery: res.data.emailDelivery,
    };
  };

  const verifyEmail = async (email: string, code: string): Promise<AuthActionResult> => {
    const res = await apiRequest<{ user?: AuthUser; sessionToken?: string }>(
      '/api/auth/verify-email',
      {
        method: 'POST',
        body: JSON.stringify({ email, code }),
        lang: activeLanguage,
      }
    );

    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error, code: res.code };
    }

    if (res.data.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
    }
    setUser(res.data.user);
    await Promise.all([
      fetchAccountWorkspace(),
      refreshBillingOverview(),
      refreshBackendHealth(),
      refreshOrganizations(),
      refreshDashboardSummary(),
    ]);
    setWorkspaceMode('account');
    return { ok: true };
  };

  const resendVerification = async (
    email: string,
    _channel?: 'email'
  ): Promise<AuthActionResult> => {
    const res = await apiRequest<{
      ok?: boolean;
      verificationChannel?: 'email';
      verificationExpiresAt?: string;
      delivered?: boolean;
      deliveryDetail?: string;
      emailDelivery?: 'resend' | 'brevo' | 'none';
    }>('/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email, channel: 'email' }),
      lang: activeLanguage,
    });

    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }

    setPendingVerification((prev) => ({
      ...prev,
      email: email.trim() || prev.email,
      channel: 'email',
      expiresAt:
        res.data?.verificationExpiresAt ?? new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    }));

    return {
      ok: true,
      verificationChannel: 'email',
      verificationExpiresAt: res.data?.verificationExpiresAt,
      delivered: res.data?.delivered,
      deliveryDetail: res.data?.deliveryDetail,
      emailDelivery: res.data?.emailDelivery,
    };
  };

  const forgotPassword = async (email: string): Promise<AuthActionResult> => {
    const res = await apiRequest<{
      ok?: boolean;
      emailDelivery?: 'resend' | 'brevo' | 'none';
    }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
      lang: activeLanguage,
    });

    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }

    return {
      ok: true,
      emailDelivery: res.data?.emailDelivery,
    };
  };

  const resetPassword = async (input: {
    email: string;
    code: string;
    newPassword: string;
    confirmPassword?: string;
  }): Promise<AuthActionResult> => {
    const res = await apiRequest<{ ok?: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(input),
      lang: activeLanguage,
    });

    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }

    setInMemorySessionToken(null);
    setUser(null);
    setAccountState(null);
    setDashboardSummary(null);
    setWorkspaceMode('demo');
    return { ok: true };
  };

  const updateProfile = async (input: {
    fullName: string;
    organization?: string;
  }): Promise<AuthActionResult> => {
    const res = await apiRequest<{ user?: AuthUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
      lang: activeLanguage,
    });
    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error, code: res.code };
    }
    setUser(res.data.user);
    return { ok: true };
  };

  const syncAuthenticatedUser = (nextUser: AuthUser) => {
    setUser(nextUser);
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST', lang: activeLanguage });
    setInMemorySessionToken(null);
    setUser(null);
    setAccountState(null);
    setBillingOverview(null);
    setDashboardSummary(null);
    setOrganizations([]);
    setActiveOrganizationId(null);
    setWorkspaceMode('demo');
  };

  const listSessions = async () => {
    const res = await apiRequest<{ sessions?: ActiveSessionInfo[] }>('/api/auth/sessions', {
      method: 'GET',
      lang: activeLanguage,
    });
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, sessions: res.data?.sessions ?? [] };
  };

  const revokeSession = async (sessionId: string): Promise<AuthActionResult> => {
    const res = await apiRequest(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      lang: activeLanguage,
    });
    if (!res.ok) return { ok: false, error: res.error, code: res.code };
    return { ok: true };
  };

  const claimAdmin = async (adminSecret?: string): Promise<AuthActionResult> => {
    const res = await apiRequest<{ user?: AuthUser }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ adminSecret }),
      lang: activeLanguage,
    });
    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error, code: res.code };
    }
    setUser(res.data.user);
    await refreshBackendHealth();
    return { ok: true };
  };

  const listAdminUsers = async () => {
    const res = await apiRequest<{ users?: AdminUserSummary[] }>('/api/admin/users', {
      method: 'GET',
      lang: activeLanguage,
    });
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, users: res.data?.users ?? [] };
  };

  const setUserAccountStatus = async (
    userId: string,
    status: UserStatus
  ): Promise<AuthActionResult> => {
    const res = await apiRequest<{ user?: AuthUser }>(
      `/api/admin/users/${encodeURIComponent(userId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
        lang: activeLanguage,
      }
    );
    if (!res.ok) return { ok: false, error: res.error, code: res.code };
    return { ok: true };
  };

  const updateUserAccess = async (
    userId: string,
    input: { role?: UserRole; permissions?: Partial<UserPermissions>; rbacProfile?: RbacProfileKey }
  ): Promise<AuthActionResult> => {
    const res = await apiRequest<{ user?: AuthUser }>(
      `/api/admin/users/${encodeURIComponent(userId)}/access`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
        lang: activeLanguage,
      }
    );
    if (!res.ok) return { ok: false, error: res.error, code: res.code };
    return { ok: true };
  };

  const listAdminAuditLogs = async () => {
    const res = await apiRequest<{ logs?: AdminAuditEntry[] }>('/api/admin/audit-logs', {
      method: 'GET',
      lang: activeLanguage,
    });
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, logs: res.data?.logs ?? [] };
  };

  const startWaveCheckout = async (input: {
    kind: 'subscription' | 'upgrade' | 'renewal' | 'extra_agent';
    planCode?: PlanCode;
    paymentMethod?: PaymentMethodCode;
    preferredProvider?: PaymentProviderCode;
    paypalCurrency?: string;
    extraAgentsCount?: number;
    agentDraft?: {
      name: string;
      description: string;
      category: AgentCategory;
      rules?: Partial<AgentRulesConfig>;
    };
  }) => {
    const res = await apiRequest<{
      payment?: PaymentRecord;
      invoice?: InvoiceRecord;
      provider?: PaymentProviderCode;
      paymentMethod?: PaymentMethodCode;
      waveConfigured?: boolean;
      waveReadiness?: WaveReadiness;
      multiProviderReadiness?: MultiProviderReadiness;
      configMessage?: string;
    }>('/api/payments/checkout', {
      method: 'POST',
      body: JSON.stringify(input),
      lang: activeLanguage,
    });
    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }
    if (res.data?.multiProviderReadiness) {
      setPublicMultiProviderReadiness(res.data.multiProviderReadiness);
    }
    await Promise.all([refreshBillingOverview(), fetchAccountWorkspace()]);
    return {
      ok: true,
      payment: res.data?.payment,
      invoice: res.data?.invoice,
      provider: res.data?.provider,
      paymentMethod: res.data?.paymentMethod,
      waveConfigured: res.data?.waveConfigured,
      waveReadiness: res.data?.waveReadiness,
      multiProviderReadiness: res.data?.multiProviderReadiness,
      configMessage: res.data?.configMessage,
    };
  };

  const verifyWavePayment = async (paymentId: string) => {
    const res = await apiRequest<{ payment?: PaymentRecord; message?: string }>(
      `/api/payments/${encodeURIComponent(paymentId)}/verify`,
      { method: 'POST', lang: activeLanguage }
    );
    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }
    await Promise.all([refreshBillingOverview(), fetchAccountWorkspace()]);
    return { ok: true, payment: res.data?.payment, message: res.data?.message };
  };

  const capturePayPalPayment = async (lookup: {
    paymentId?: string;
    orderReference?: string;
    providerOrderId?: string;
  }) => {
    const res = await apiRequest<{
      payment?: PaymentRecord;
      alreadyProcessed?: boolean;
      message?: string;
    }>('/api/payments/paypal/capture', {
      method: 'POST',
      body: JSON.stringify(lookup),
      lang: activeLanguage,
    });
    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }
    await Promise.all([refreshBillingOverview(), fetchAccountWorkspace()]);
    return {
      ok: true,
      payment: res.data?.payment,
      alreadyProcessed: res.data?.alreadyProcessed,
      message: res.data?.message,
    };
  };

  const cancelPayPalPayment = async (lookup: {
    paymentId?: string;
    orderReference?: string;
    providerOrderId?: string;
  }) => {
    const res = await apiRequest<{ payment?: PaymentRecord; message?: string }>(
      '/api/payments/paypal/cancel',
      {
        method: 'POST',
        body: JSON.stringify(lookup),
        lang: activeLanguage,
      }
    );
    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }
    await refreshBillingOverview();
    return { ok: true, payment: res.data?.payment, message: res.data?.message };
  };

  const createSaasAgent = async (input: {
    name: string;
    description: string;
    category: AgentCategory;
    rules?: Partial<AgentRulesConfig>;
  }) => {
    const res = await apiRequest<{ agent?: SaasClientAgent; quote?: ExtraAgentQuote }>(
      '/api/client/agents',
      {
        method: 'POST',
        body: JSON.stringify(input),
        lang: activeLanguage,
      }
    );
    if (!res.ok || !res.data?.agent) {
      return {
        ok: false,
        error: res.error,
        code: res.code,
        quote: res.data?.quote,
      };
    }
    await Promise.all([refreshBillingOverview(), fetchAccountWorkspace()]);
    return { ok: true, agent: res.data.agent };
  };

  const updateSaasAgent = async (
    agentId: string,
    input: {
      name?: string;
      description?: string;
      category?: AgentCategory;
      status?: 'active' | 'suspended';
      rules?: Partial<AgentRulesConfig>;
    }
  ) => {
    const res = await apiRequest<{ agent?: SaasClientAgent }>(
      `/api/client/agents/${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
        lang: activeLanguage,
      }
    );
    if (!res.ok || !res.data?.agent) {
      return { ok: false, error: res.error, code: res.code };
    }
    await Promise.all([refreshBillingOverview(), fetchAccountWorkspace()]);
    return { ok: true, agent: res.data.agent };
  };

  const deleteSaasAgent = async (agentId: string) => {
    const res = await apiRequest<{ ok?: boolean }>(
      `/api/client/agents/${encodeURIComponent(agentId)}`,
      { method: 'DELETE', lang: activeLanguage }
    );
    if (!res.ok) {
      return { ok: false, error: res.error, code: res.code };
    }
    await Promise.all([refreshBillingOverview(), fetchAccountWorkspace()]);
    return { ok: true };
  };

  const getAdminSaasOverview = async () => {
    const res = await apiRequest<{ overview?: AdminSaasOverview }>('/api/admin/saas-overview', {
      method: 'GET',
      lang: activeLanguage,
    });
    if (!res.ok || !res.data?.overview) {
      return { ok: false, error: res.error };
    }
    return { ok: true, overview: res.data.overview };
  };

  const getAdminClientDetails = async (userId: string) => {
    const res = await apiRequest<{ details?: AdminClientDetails }>(
      `/api/admin/users/${encodeURIComponent(userId)}/details`,
      { method: 'GET', lang: activeLanguage }
    );
    if (!res.ok || !res.data?.details) {
      return { ok: false, error: res.error };
    }
    return { ok: true, details: res.data.details };
  };

  const updatePlanByAdmin = async (
    planCode: PlanCode,
    input: {
      monthlyPriceFcfa?: number;
      includedAgents?: number;
      extraAgentPriceFcfa?: number;
      descriptionFr?: string;
      descriptionEn?: string;
      isActive?: boolean;
    }
  ) => {
    const res = await apiRequest<{ plan?: BillingPlan }>(
      `/api/admin/plans/${encodeURIComponent(planCode)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
        lang: activeLanguage,
      }
    );
    if (!res.ok || !res.data?.plan) {
      return { ok: false, error: res.error };
    }
    await refreshBackendHealth();
    return { ok: true, plan: res.data.plan };
  };

  const refundPaymentByAdmin = async (paymentId: string, reason?: string) => {
    const res = await apiRequest<{ payment?: PaymentRecord }>(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
        lang: activeLanguage,
      }
    );
    if (!res.ok || !res.data?.payment) {
      return { ok: false, error: res.error };
    }
    return { ok: true, payment: res.data.payment };
  };

  const canPerform = useCallback(
    (permission: keyof UserPermissions): boolean => {
      if (workspaceMode !== 'account' || !user) return true;
      if (user.role === 'admin') return true;
      return user.permissions?.[permission] !== false;
    },
    [workspaceMode, user]
  );

  const registerAgent = (input: {
    name: string;
    purpose: string;
    category: AgentCategory;
  }): DemoAgent | null => {
    if (!canPerform('canManageAgents')) return null;
    const newAgent: DemoAgent = {
      id: generateAgentId(activeWorkspace.agents.map((a) => a.id)),
      name: input.name.trim(),
      purpose: input.purpose.trim(),
      category: input.category,
      status: 'enabled',
      createdAt: new Date().toISOString(),
    };
    setActiveWorkspace((prev) => ({
      ...prev,
      agents: [newAgent, ...prev.agents],
      policy: {
        ...prev.policy,
        agentPermissions: {
          ...prev.policy.agentPermissions,
          [newAgent.id]: 'inherit',
        },
      },
    }));
    return newAgent;
  };

  const toggleAgentStatus = (agentId: string) => {
    if (!canPerform('canManageAgents')) return;
    setActiveWorkspace((prev) => ({
      ...prev,
      agents: prev.agents.map((a) =>
        a.id === agentId
          ? { ...a, status: a.status === 'enabled' ? 'disabled' : 'enabled' }
          : a
      ),
    }));
  };

  const updatePolicy = (nextPolicy: PolicyConfig) => {
    if (!canPerform('canEditPolicies')) return;
    setActiveWorkspace((prev) => ({ ...prev, policy: nextPolicy }));
  };

  const resetDefaultPolicy = () => {
    if (!canPerform('canEditPolicies')) return;
    setActiveWorkspace((prev) => ({ ...prev, policy: DEFAULT_POLICY }));
  };

  const simulateAction = (input: SimulationInput): EvaluationResult | null => {
    if (!canPerform('canSimulate')) return null;
    const nextSeq = getNextRequestSequence(activeWorkspace.auditLogs.map((l) => l.requestId));
    const requestId = generateRequestId(nextSeq);
    const result = evaluateAction(input, activeWorkspace.agents, activeWorkspace.policy, {
      requestId,
      timestamp: new Date().toISOString(),
    });

    const newLog: AuditLogEntry = {
      id: getNextAuditId(activeWorkspace.auditLogs.map((l) => l.id)),
      requestId: result.requestId,
      agentId: result.agentId,
      agentName: result.agentName,
      requestedAction: result.requestedAction,
      category: result.category,
      amount: result.amount,
      decision: result.decision,
      triggeredRule: result.triggeredRule,
      ruleLabel: result.ruleLabel,
      explanationEn: result.explanationEn,
      explanationFr: result.explanationFr,
      timestamp: result.timestamp,
      eventType: 'simulation',
    };

    setActiveWorkspace((prev) => {
      const nextApprovals =
        result.decision === 'HUMAN APPROVAL REQUIRED'
          ? [
              {
                requestId: result.requestId,
                agentId: result.agentId,
                agentName: result.agentName,
                requestedAction: result.requestedAction,
                category: result.category,
                amount: result.amount,
                description: result.description || 'Incomplete payload submitted for review.',
                reasonEn: result.explanationEn,
                reasonFr: result.explanationFr,
                triggeredRule: result.triggeredRule,
                createdAt: result.timestamp,
                status: 'pending' as const,
              },
              ...prev.approvals,
            ]
          : prev.approvals;

      return {
        ...prev,
        auditLogs: [newLog, ...prev.auditLogs],
        approvals: nextApprovals,
      };
    });

    return result;
  };

  const approveRequest = (requestId: string) => {
    if (!canPerform('canReviewApprovals')) return;
    setActiveWorkspace((prev) => {
      const next = applyHumanDecision(prev.approvals, prev.auditLogs, requestId, 'approved');
      if (!next.changed) return prev;
      return {
        ...prev,
        approvals: next.approvals,
        auditLogs: next.auditLogs,
      };
    });
  };

  const rejectRequest = (requestId: string) => {
    if (!canPerform('canReviewApprovals')) return;
    setActiveWorkspace((prev) => {
      const next = applyHumanDecision(prev.approvals, prev.auditLogs, requestId, 'rejected');
      if (!next.changed) return prev;
      return {
        ...prev,
        approvals: next.approvals,
        auditLogs: next.auditLogs,
      };
    });
  };

  const updateSettings = (nextSettings: Partial<AppSettings>) => {
    const resolvedNextLang = nextSettings.language
      ? normalizeLanguage(nextSettings.language, activeLanguageRef.current)
      : undefined;
    if (resolvedNextLang) {
      writeStoredVisitorLanguage(resolvedNextLang);
      setDemoState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          language: resolvedNextLang,
        },
      }));
    }
    setActiveWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...nextSettings,
        language: normalizeLanguage(nextSettings.language ?? prev.settings.language, 'fr'),
      },
    }));
  };

  const updateLocalePreferences = async (input: {
    language?: AppSettings['language'];
    timezone?: string;
    dateFormat?: AppSettings['dateFormat'];
    currency?: AppSettings['currency'];
  }) => {
    const nextLanguage = input.language
      ? normalizeLanguage(input.language, activeLanguage)
      : activeLanguage;
    const nextTimezone = input.timezone
      ? normalizeTimezone(input.timezone, activeWorkspace.settings.timezone ?? 'Africa/Dakar')
      : activeWorkspace.settings.timezone;
    const nextDateFormat = input.dateFormat
      ? normalizeDateFormat(input.dateFormat, activeWorkspace.settings.dateFormat ?? 'DD/MM/YYYY')
      : activeWorkspace.settings.dateFormat;
    const nextCurrency = input.currency
      ? normalizeCurrency(input.currency, activeWorkspace.settings.currency ?? 'XOF')
      : activeWorkspace.settings.currency;

    writeStoredVisitorLanguage(nextLanguage);
    setDemoState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        language: nextLanguage,
        timezone: nextTimezone,
        dateFormat: nextDateFormat,
        currency: nextCurrency,
      },
    }));

    updateSettings({
      language: nextLanguage,
      timezone: nextTimezone,
      dateFormat: nextDateFormat,
      currency: nextCurrency,
    });

    if (user && workspaceMode === 'account') {
      await apiRequest('/api/account/language', {
        method: 'PATCH',
        body: JSON.stringify({
          language: nextLanguage,
          timezone: nextTimezone,
          dateFormat: nextDateFormat,
          currency: nextCurrency,
        }),
        lang: nextLanguage,
      });
    }
  };

  const resetDemoData = () => {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    setDemoState({
      agents: [],
      policy: DEFAULT_POLICY,
      approvals: [],
      auditLogs: [],
      settings: DEFAULT_SETTINGS,
    });
  };

  const t = TRANSLATIONS[activeLanguage];

  return (
    <NexusContext.Provider
      value={{
        currentPage,
        navigate,
        user,
        authReady,
        backendHealth,
        publicAppConfig,
        adminStatus,
        dashboardSummary,
        refreshDashboardSummary,
        refreshBackendHealth,
        refreshPublicAppConfig,
        workspaceMode,
        switchMode,
        organizations,
        activeOrganizationId,
        setActiveOrganizationId,
        refreshOrganizations,
        pendingVerification,
        setPendingVerification,
        login,
        register,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        logout,
        updateProfile,
        syncAuthenticatedUser,
        listSessions,
        revokeSession,
        claimAdmin,
        listAdminUsers,
        setUserAccountStatus,
        updateUserAccess,
        listAdminAuditLogs,
        plansCatalog,
        publicWaveReadiness,
        publicMultiProviderReadiness,
        billingOverview,
        billingLoading,
        refreshBillingOverview,
        startWaveCheckout,
        verifyWavePayment,
        capturePayPalPayment,
        cancelPayPalPayment,
        createSaasAgent,
        updateSaasAgent,
        deleteSaasAgent,
        getAdminSaasOverview,
        getAdminClientDetails,
        updatePlanByAdmin,
        refundPaymentByAdmin,
        agents: activeWorkspace.agents,
        policy: activeWorkspace.policy,
        approvals: activeWorkspace.approvals,
        auditLogs: activeWorkspace.auditLogs,
        settings: activeWorkspace.settings,
        t,
        canPerform,
        workspaceSyncError,
        registerAgent,
        toggleAgentStatus,
        updatePolicy,
        resetDefaultPolicy,
        simulateAction,
        approveRequest,
        rejectRequest,
        updateSettings,
        updateLocalePreferences,
        resetDemoData,
      }}
    >
      {children}
    </NexusContext.Provider>
  );
};

export function useNexus(): NexusContextValue {
  const ctx = useContext(NexusContext);
  if (!ctx) {
    throw new Error('useNexus must be used within NexusProvider');
  }
  return ctx;
}
