import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_POLICY,
  DEFAULT_SETTINGS,
  SEED_AGENTS,
  SEED_APPROVALS,
  SEED_AUDIT_LOGS,
} from '../data/seedData';
import {
  applyHumanDecision,
  evaluateAction,
  generateAgentId,
  generateRequestId,
  getNextAuditId,
  getNextRequestSequence,
} from '../engine/policyEngine';
import { TRANSLATIONS, TranslationPack } from '../i18n/translations';
import {
  apiRequest,
  BackendHealthStatus,
  checkBackendHealth,
  setInMemorySessionToken,
} from '../lib/apiClient';
import {
  ActiveSessionInfo,
  AdminAuditEntry,
  AdminStatusInfo,
  AdminUserSummary,
  AgentCategory,
  AppSettings,
  AuditLogEntry,
  AuthUser,
  DemoAgent,
  EvaluationResult,
  HumanApprovalRequest,
  PageId,
  PolicyConfig,
  SimulationInput,
  UserPermissions,
  UserRole,
  UserStatus,
  WorkspaceMode,
} from '../types/nexus';

const DEMO_STORAGE_KEY = 'nexus_ai_gateway_demo_v1';

interface PersistedWorkspace {
  agents: DemoAgent[];
  policy: PolicyConfig;
  approvals: HumanApprovalRequest[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
}

function loadDemoState(): PersistedWorkspace {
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
          settings: parsed.settings,
        };
      }
    }
  } catch {
    // Fall back to deterministic seed state
  }
  return {
    agents: SEED_AGENTS,
    policy: DEFAULT_POLICY,
    approvals: SEED_APPROVALS,
    auditLogs: SEED_AUDIT_LOGS,
    settings: DEFAULT_SETTINGS,
  };
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  code?: string;
  requiresEmailVerification?: boolean;
  emailDelivery?: 'resend' | 'preview';
  previewCode?: string;
}

interface NexusContextValue {
  currentPage: PageId;
  navigate: (page: PageId) => void;
  user: AuthUser | null;
  authReady: boolean;
  backendHealth: BackendHealthStatus | null;
  adminStatus: AdminStatusInfo | null;
  refreshBackendHealth: () => Promise<BackendHealthStatus>;
  workspaceMode: WorkspaceMode;
  switchMode: (mode: WorkspaceMode) => void;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<AuthActionResult>;
  register: (input: {
    fullName: string;
    email: string;
    organization?: string;
    password: string;
    confirmPassword?: string;
  }) => Promise<AuthActionResult>;
  verifyEmail: (email: string, code: string) => Promise<AuthActionResult>;
  resendVerification: (email: string) => Promise<AuthActionResult>;
  forgotPassword: (email: string) => Promise<AuthActionResult>;
  resetPassword: (input: {
    email: string;
    code: string;
    newPassword: string;
    confirmPassword?: string;
  }) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  updateProfile: (input: { fullName: string; organization?: string }) => Promise<AuthActionResult>;
  listSessions: () => Promise<{ ok: boolean; sessions?: ActiveSessionInfo[]; error?: string }>;
  revokeSession: (sessionId: string) => Promise<AuthActionResult>;
  claimAdmin: (adminSecret?: string) => Promise<AuthActionResult>;
  listAdminUsers: () => Promise<{ ok: boolean; users?: AdminUserSummary[]; error?: string }>;
  setUserAccountStatus: (userId: string, status: UserStatus) => Promise<AuthActionResult>;
  updateUserAccess: (
    userId: string,
    input: { role?: UserRole; permissions?: Partial<UserPermissions> }
  ) => Promise<AuthActionResult>;
  listAdminAuditLogs: () => Promise<{ ok: boolean; logs?: AdminAuditEntry[]; error?: string }>;
  loadStarterTemplatesInAccount: () => void;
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
  const [adminStatus, setAdminStatus] = useState<AdminStatusInfo | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('demo');
  const [workspaceSyncError, setWorkspaceSyncError] = useState<string | null>(null);

  const skipNextAccountSyncRef = useRef(false);

  const [currentPage, setCurrentPage] = useState<PageId>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return 'dashboard';
      }
      const pageParam = params.get('page') as PageId | null;
      const validPages: PageId[] = [
        'landing',
        'dashboard',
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
      ];
      if (pageParam && validPages.includes(pageParam)) {
        return pageParam;
      }
    }
    return 'landing';
  });

  const activeWorkspace: PersistedWorkspace =
    workspaceMode === 'account' && user && accountState ? accountState : demoState;
  const activeLanguage = activeWorkspace.settings.language;

  const fetchAccountWorkspace = useCallback(async () => {
    const wsRes = await apiRequest<{ workspace?: PersistedWorkspace }>('/api/workspace', {
      method: 'GET',
      lang: activeLanguage,
    });
    if (wsRes.ok && wsRes.data?.workspace) {
      skipNextAccountSyncRef.current = true;
      setAccountState({
        agents: wsRes.data.workspace.agents ?? [],
        policy: wsRes.data.workspace.policy ?? DEFAULT_POLICY,
        approvals: wsRes.data.workspace.approvals ?? [],
        auditLogs: wsRes.data.workspace.auditLogs ?? [],
        settings: wsRes.data.workspace.settings ?? DEFAULT_SETTINGS,
      });
    }
  }, [activeLanguage]);

  const refreshBackendHealth = useCallback(async (): Promise<BackendHealthStatus> => {
    const health = await checkBackendHealth(activeLanguage);
    setBackendHealth(health);
    const adminRes = await apiRequest<AdminStatusInfo>('/api/auth/admin-status', {
      method: 'GET',
      lang: activeLanguage,
    });
    if (adminRes.ok && adminRes.data) {
      setAdminStatus(adminRes.data);
    }
    return health;
  }, [activeLanguage]);

  // Bootstrap authentication state and backend connectivity on load
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [health, meRes, adminRes] = await Promise.all([
          checkBackendHealth('fr'),
          apiRequest<{ user: AuthUser | null }>('/api/auth/me', { method: 'GET', lang: 'fr' }),
          apiRequest<AdminStatusInfo>('/api/auth/admin-status', { method: 'GET', lang: 'fr' }),
        ]);
        if (!active) return;
        setBackendHealth(health);
        if (adminRes.ok && adminRes.data) {
          setAdminStatus(adminRes.data);
        }
        if (meRes.ok && meRes.data?.user) {
          setUser(meRes.data.user);
          await fetchAccountWorkspace();
          if (active) setWorkspaceMode('account');
        }
      } finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchAccountWorkspace]);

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
        setWorkspaceSyncError(
          activeLanguage === 'fr'
            ? 'Erreur réseau lors de la synchronisation de votre espace.'
            : 'Network error while syncing your workspace.'
        );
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

  // Sync theme, html lang, and document title
  useEffect(() => {
    const root = document.documentElement;
    if (activeWorkspace.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = activeWorkspace.settings.language;
    document.title = `${activeWorkspace.settings.appName} — ${
      TRANSLATIONS[activeWorkspace.settings.language].tagline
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
    await fetchAccountWorkspace();
    await refreshBackendHealth();
    setWorkspaceMode('account');
    return { ok: true };
  };

  const register = async (input: {
    fullName: string;
    email: string;
    organization?: string;
    password: string;
    confirmPassword?: string;
  }): Promise<AuthActionResult> => {
    const res = await apiRequest<{
      user?: AuthUser;
      requiresEmailVerification?: boolean;
      emailDelivery?: 'resend' | 'preview';
      verificationPreviewCode?: string;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
      lang: activeLanguage,
    });

    if (!res.ok || !res.data?.user) {
      return { ok: false, error: res.error, code: res.code };
    }

    return {
      ok: true,
      requiresEmailVerification: Boolean(res.data.requiresEmailVerification ?? true),
      emailDelivery: res.data.emailDelivery,
      previewCode: res.data.verificationPreviewCode,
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
    await fetchAccountWorkspace();
    await refreshBackendHealth();
    setWorkspaceMode('account');
    return { ok: true };
  };

  const resendVerification = async (email: string): Promise<AuthActionResult> => {
    const res = await apiRequest<{
      ok?: boolean;
      emailDelivery?: 'resend' | 'preview';
      verificationPreviewCode?: string;
    }>('/api/auth/resend-verification', {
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
      previewCode: res.data?.verificationPreviewCode,
    };
  };

  const forgotPassword = async (email: string): Promise<AuthActionResult> => {
    const res = await apiRequest<{
      ok?: boolean;
      emailDelivery?: 'resend' | 'preview';
      resetPreviewCode?: string;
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
      previewCode: res.data?.resetPreviewCode,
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

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST', lang: activeLanguage });
    setInMemorySessionToken(null);
    setUser(null);
    setAccountState(null);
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
    input: { role?: UserRole; permissions?: Partial<UserPermissions> }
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

  const loadStarterTemplatesInAccount = () => {
    if (workspaceMode !== 'account' || !user) return;
    setActiveWorkspace((prev) => ({
      ...prev,
      agents: SEED_AGENTS,
      policy: DEFAULT_POLICY,
      approvals: SEED_APPROVALS,
      auditLogs: SEED_AUDIT_LOGS,
    }));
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
    setActiveWorkspace((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...nextSettings },
    }));
  };

  const resetDemoData = () => {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    setDemoState({
      agents: SEED_AGENTS,
      policy: DEFAULT_POLICY,
      approvals: SEED_APPROVALS,
      auditLogs: SEED_AUDIT_LOGS,
      settings: DEFAULT_SETTINGS,
    });
  };

  const t = TRANSLATIONS[activeWorkspace.settings.language];

  return (
    <NexusContext.Provider
      value={{
        currentPage,
        navigate,
        user,
        authReady,
        backendHealth,
        adminStatus,
        refreshBackendHealth,
        workspaceMode,
        switchMode,
        login,
        register,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        logout,
        updateProfile,
        listSessions,
        revokeSession,
        claimAdmin,
        listAdminUsers,
        setUserAccountStatus,
        updateUserAccess,
        listAdminAuditLogs,
        loadStarterTemplatesInAccount,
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
