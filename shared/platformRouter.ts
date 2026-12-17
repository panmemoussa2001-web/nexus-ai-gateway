import type { AuthEmailHooks, NexusAuthService, SqlDatabase } from './authCore';
import type { NexusSaasService } from './saasService';
import type { PaymentEnvConfig } from './paymentProviders';
import type { FetchLike } from './waveService';
import { NexusClientAccountService } from './clientAccountService';
import { NexusOrganizationService } from './organizationService';
import { NexusIntegrationAndApiService } from './integrationAndApiService';
import { NexusGovernanceService } from './governanceService';
import { NexusOwnerSecurityService, type SmsEnvConfig } from './ownerSecurityService';
import { NexusContactAndMessagingService } from './contactAndMessagingService';
import {
  getPublicAppConfig,
  NexusControlCenterService,
  safeRecordCentralNotification,
} from './controlCenterService';
import {
  computeAnnualSubscriptionQuote,
  NexusMonetizationService,
} from './monetizationService';
import {
  SUPPORTED_LANGUAGE_CODES,
  normalizeLanguage,
} from './i18n';
import type {
  ActionCategory,
  ApiKeyScope,
  ContactRequestStatus,
  ConversationCategory,
  CurrencyCode,
  DateFormatCode,
  IntegrationCategory,
  Language,
  OrgRole,
  PaymentMethodCode,
  PaymentProviderCode,
  PlanCode,
  PolicyConfig,
} from '../src/types/nexus';

export interface PlatformRouterContext {
  db: SqlDatabase;
  authService: NexusAuthService;
  saasService: NexusSaasService;
  sessionSecret: string;
  allowPreviewCodes?: boolean;
  emailHooks?: AuthEmailHooks;
  paymentEnv?: PaymentEnvConfig;
  smsEnv?: SmsEnvConfig;
  fetchFn?: FetchLike;
  baseHeaders: Headers;
  extractSessionToken: (request: Request) => string | null;
  extractIpHint: (request: Request) => string;
  requestOrigin: string;
  runtimeName?: 'cloudflare_workers' | 'node_express';
}

export async function handlePlatformApiRoute(
  request: Request,
  ctx: PlatformRouterContext
): Promise<Response | null> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  const isPlatformPrefix =
    pathname === '/api/app-config' ||
    pathname === '/api/dashboard/summary' ||
    pathname.startsWith('/api/account') ||
    pathname.startsWith('/api/orgs') ||
    pathname.startsWith('/api/governance') ||
    pathname.startsWith('/api/integrations') ||
    pathname.startsWith('/api/api-keys') ||
    pathname.startsWith('/api/v1') ||
    pathname.startsWith('/api/contact-requests') ||
    pathname.startsWith('/api/messaging') ||
    pathname.startsWith('/api/owner') ||
    pathname.startsWith('/api/monetization') ||
    pathname.startsWith('/api/subscriptions');

  if (!isPlatformPrefix) {
    return null;
  }

  const json = (data: unknown, status = 200): Response => {
    return new Response(JSON.stringify(data), { status, headers: ctx.baseHeaders });
  };

  const readJson = async (): Promise<Record<string, unknown>> => {
    try {
      return ((await request.json()) as Record<string, unknown>) ?? {};
    } catch {
      return {};
    }
  };

  const requireSession = async () => {
    const token = ctx.extractSessionToken(request);
    const session = await ctx.authService.getAuthenticatedSession(token);
    if (!session) {
      return {
        ok: false as const,
        response: json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' }, 401),
      };
    }
    return { ok: true as const, session };
  };

  const orgService = new NexusOrganizationService(ctx.db, {
    allowPreviewTokens: ctx.allowPreviewCodes,
  });
  const integrationService = new NexusIntegrationAndApiService(ctx.db, {
    sessionSecret: ctx.sessionSecret,
    fetchFn: ctx.fetchFn,
  });
  const ownerSecurityService = new NexusOwnerSecurityService(ctx.db, {
    sessionSecret: ctx.sessionSecret,
    smsEnv: ctx.smsEnv,
    fetchFn: ctx.fetchFn,
  });
  const governanceService = new NexusGovernanceService(ctx.db, {
    integrationService,
    orgService,
    onCriticalEvent: async (evt) => {
      await ownerSecurityService.emitOwnerAlert({
        ruleKey: 'critical_agent_action',
        severity: 'critical',
        title: `Action IA critique (${evt.decision}) — ${evt.agentName}`,
        body: `Requête ${evt.requestId} : ${evt.requestedAction} (niveau ${evt.riskLevel}).`,
      });
    },
  });
  const contactMessagingService = new NexusContactAndMessagingService(ctx.db, {
    onNewContactAlert: async (reqItem) => {
      await ownerSecurityService.emitOwnerAlert({
        ruleKey: 'new_contact_request',
        severity: 'info',
        title: `Nouvelle demande de contact entreprise — ${reqItem.companyName}`,
        body: `${reqItem.fullName} (${reqItem.email}) · Secteur: ${reqItem.sector} · Pays: ${reqItem.country} · ${reqItem.estimatedAgents} agent(s).`,
      });
    },
  });
  const monetizationService = new NexusMonetizationService(ctx.db, ctx.saasService, {
    paymentEnv: ctx.paymentEnv,
    fetchFn: ctx.fetchFn,
  });
  const controlCenterService = new NexusControlCenterService(ctx.db, {
    smsEnv: ctx.smsEnv,
    paymentEnv: ctx.paymentEnv,
    fetchFn: ctx.fetchFn,
    runtimeName: ctx.runtimeName ?? 'node_express',
    sessionSecretConfigured: ctx.sessionSecret.trim().length >= 16,
    allowPreviewCodes: ctx.allowPreviewCodes,
  });

  const clientAccountService = new NexusClientAccountService(ctx.db, {
    allowPreviewCodes: ctx.allowPreviewCodes,
    emailHooks: ctx.emailHooks,
  });

  // ==================== PUBLIC DYNAMIC APP CONFIG ====================
  if (pathname === '/api/app-config' && method === 'GET') {
    const config = await getPublicAppConfig(ctx.db);
    return json({ config });
  }

  // ==================== AUTHENTICATED CLIENT ACCOUNT & SECURITY ====================
  if (pathname === '/api/account/profile' && method === 'GET') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const res = await clientAccountService.getFullProfile(authRes.session.user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ profile: res.profile });
  }

  if (pathname === '/api/account/profile' && method === 'PATCH') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const body = await readJson();
    const res = await clientAccountService.updateProfile(authRes.session.user.id, {
      fullName: typeof body.fullName === 'string' ? body.fullName : undefined,
      organization: typeof body.organization === 'string' ? body.organization : undefined,
      country: typeof body.country === 'string' ? body.country : undefined,
      sector: typeof body.sector === 'string' ? body.sector : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      avatarData: typeof body.avatarData === 'string' ? body.avatarData : undefined,
      securityNotificationsEnabled:
        typeof body.securityNotificationsEnabled === 'boolean'
          ? body.securityNotificationsEnabled
          : undefined,
      preferredLanguage:
        typeof body.preferredLanguage === 'string'
          ? (normalizeLanguage(body.preferredLanguage) as Language)
          : undefined,
      timezone: typeof body.timezone === 'string' ? body.timezone : undefined,
      dateFormat: typeof body.dateFormat === 'string' ? (body.dateFormat as DateFormatCode) : undefined,
      preferredCurrency:
        typeof body.preferredCurrency === 'string'
          ? (body.preferredCurrency as CurrencyCode)
          : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    const updatedSession = await ctx.authService.getAuthenticatedSession(
      ctx.extractSessionToken(request)
    );
    return json({ profile: res.profile, user: updatedSession?.user ?? authRes.session.user });
  }

  if (pathname === '/api/account/language' && method === 'PATCH') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const body = await readJson();
    const rawLang =
      typeof body.preferredLanguage === 'string'
        ? body.preferredLanguage
        : typeof body.language === 'string'
          ? body.language
          : undefined;
    if (
      rawLang !== undefined &&
      !(SUPPORTED_LANGUAGE_CODES as readonly string[]).includes(rawLang.trim().toLowerCase().split(/[-_]/)[0])
    ) {
      return json(
        {
          error: 'Langue non supportée.',
          code: 'UNSUPPORTED_LANGUAGE',
          supportedLanguages: SUPPORTED_LANGUAGE_CODES,
        },
        400
      );
    }
    const res = await clientAccountService.updateLocalePreferences(authRes.session.user.id, {
      preferredLanguage: rawLang,
      timezone: typeof body.timezone === 'string' ? body.timezone : undefined,
      dateFormat: typeof body.dateFormat === 'string' ? body.dateFormat : undefined,
      preferredCurrency:
        typeof body.preferredCurrency === 'string'
          ? body.preferredCurrency
          : typeof body.currency === 'string'
            ? body.currency
            : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ ok: true, profile: res.profile });
  }

  if (pathname === '/api/account/email-change/request' && method === 'POST') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const body = await readJson();
    const res = await clientAccountService.requestEmailChange(authRes.session.user.id, {
      newEmail: String(body.newEmail ?? ''),
      currentPassword: String(body.currentPassword ?? ''),
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/account/email-change/confirm' && method === 'POST') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const body = await readJson();
    const res = await clientAccountService.confirmEmailChange(
      authRes.session.user.id,
      String(body.code ?? '')
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    const updatedSession = await ctx.authService.getAuthenticatedSession(
      ctx.extractSessionToken(request)
    );
    return json({ ok: true, profile: res.profile, user: updatedSession?.user ?? authRes.session.user });
  }

  if (pathname === '/api/account/password' && method === 'POST') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const body = await readJson();
    const res = await clientAccountService.changePasswordAuthenticated(
      authRes.session.user.id,
      authRes.session.sessionId,
      {
        currentPassword: String(body.currentPassword ?? ''),
        newPassword: String(body.newPassword ?? ''),
        confirmPassword:
          body.confirmPassword !== undefined ? String(body.confirmPassword) : undefined,
        revokeOthers: body.revokeOthers !== false,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/account/sessions/revoke-others' && method === 'POST') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const res = await clientAccountService.revokeOtherSessions(
      authRes.session.user.id,
      authRes.session.sessionId
    );
    return json(res);
  }

  if (pathname === '/api/account/login-history' && method === 'GET') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const entries = await clientAccountService.listLoginHistory(authRes.session.user.id, 40);
    return json({ entries });
  }

  if (pathname === '/api/account/export' && method === 'GET') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const res = await clientAccountService.exportClientData(authRes.session.user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ exportData: res.bundle });
  }

  if (pathname === '/api/account/deletion-request' && method === 'POST') {
    const authRes = await requireSession();
    if (!authRes.ok) return authRes.response;
    const body = await readJson();
    const res = await clientAccountService.requestAccountDeletion(authRes.session.user.id, {
      currentPassword: String(body.currentPassword ?? ''),
      reason: typeof body.reason === 'string' ? body.reason : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  // ==================== PUBLIC API V1 (API KEY AUTH) ====================
  if (pathname.startsWith('/api/v1/')) {
    const extractApiKey = (): string | null => {
      const headerKey = request.headers.get('x-nexus-api-key');
      if (headerKey?.trim()) return headerKey.trim();
      const auth = request.headers.get('authorization');
      if (auth?.startsWith('Bearer nxk_live_')) return auth.slice(7).trim();
      return null;
    };

    const rawApiKey = extractApiKey();

    if (pathname === '/api/v1/health' && method === 'GET') {
      const auth = await integrationService.authenticateApiKey(rawApiKey, 'agents:read');
      if (!auth.ok) return json({ error: auth.error, code: auth.code }, auth.status);
      return json({
        ok: true,
        apiVersion: 'v1',
        keyPrefix: auth.key.keyPrefix,
        organizationId: auth.organizationId,
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === '/api/v1/agents' && method === 'GET') {
      const auth = await integrationService.authenticateApiKey(rawApiKey, 'agents:read');
      if (!auth.ok) return json({ error: auth.error, code: auth.code }, auth.status);
      const agents = await ctx.saasService.listClientAgents(auth.userId);
      return json({ agents });
    }

    if ((pathname === '/api/v1/actions' || pathname === '/api/v1/authorize') && method === 'POST') {
      const auth = await integrationService.authenticateApiKey(rawApiKey, 'actions:execute');
      if (!auth.ok) return json({ error: auth.error, code: auth.code }, auth.status);
      const body = await readJson();
      const requestedAgentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
      if (auth.key.agentId && requestedAgentId && requestedAgentId !== auth.key.agentId) {
        return json(
          {
            error: 'Cette clé API est liée à un autre agent IA.',
            code: 'AGENT_KEY_MISMATCH',
          },
          403
        );
      }
      const effectiveAgentId = requestedAgentId || auth.key.agentId || '';
      const res = await governanceService.submitGatewayAction(
        auth.userId,
        auth.userId,
        `apikey:${auth.key.keyPrefix}`,
        {
          organizationId: auth.organizationId,
          agentId: effectiveAgentId,
          requestedAction: String(body.requestedAction ?? body.action ?? ''),
          category: String(body.category ?? 'unclassified') as ActionCategory,
          amount: Number(body.amount ?? 0),
          currency: typeof body.currency === 'string' ? body.currency : 'XOF',
          description: String(body.description ?? ''),
          integrationId: typeof body.integrationId === 'string' ? body.integrationId : null,
          payload: body.payload && typeof body.payload === 'object' ? (body.payload as Record<string, unknown>) : {},
        }
      );
      if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
      return json(
        {
          ...res,
          decision: res.action.decision,
        },
        res.approvalRequest ? 202 : 200
      );
    }

    if (pathname === '/api/v1/approvals' && method === 'GET') {
      const auth = await integrationService.authenticateApiKey(rawApiKey, 'approvals:read');
      if (!auth.ok) return json({ error: auth.error, code: auth.code }, auth.status);
      const approvals = await governanceService.listGovernanceApprovals(auth.userId);
      return json({ approvals });
    }

    const v1ApprovalMatch = pathname.match(/^\/api\/v1\/approvals\/([^/]+)\/decision$/);
    if (v1ApprovalMatch && method === 'POST') {
      const auth = await integrationService.authenticateApiKey(rawApiKey, 'approvals:write');
      if (!auth.ok) return json({ error: auth.error, code: auth.code }, auth.status);
      const body = await readJson();
      const decision = body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : null;
      if (!decision) return json({ error: 'Décision invalide (approved | rejected).', code: 'INVALID_DECISION' }, 400);
      const res = await governanceService.reviewApprovalRequest(
        auth.userId,
        auth.userId,
        `apikey:${auth.key.keyPrefix}`,
        decodeURIComponent(v1ApprovalMatch[1]),
        decision,
        typeof body.comment === 'string' ? body.comment : undefined
      );
      if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
      return json(res);
    }

    if (pathname === '/api/v1/audit-events' && method === 'GET') {
      const auth = await integrationService.authenticateApiKey(rawApiKey, 'audit:read');
      if (!auth.ok) return json({ error: auth.error, code: auth.code }, auth.status);
      const events = await governanceService.listAuditEvents(auth.userId, {
        decision: url.searchParams.get('decision') ?? undefined,
        riskLevel: url.searchParams.get('riskLevel') ?? undefined,
      });
      return json({ events });
    }

    if (pathname === '/api/v1/integrations' && method === 'GET') {
      const auth = await integrationService.authenticateApiKey(rawApiKey, 'integrations:read');
      if (!auth.ok) return json({ error: auth.error, code: auth.code }, auth.status);
      const integrations = await integrationService.listIntegrations(auth.userId, auth.organizationId);
      return json({ integrations });
    }

    return json({ error: 'Endpoint API v1 introuvable.', code: 'NOT_FOUND' }, 404);
  }

  // ==================== PUBLIC SELECTIVE CONTACT REQUEST ====================
  if (pathname === '/api/contact-requests' && method === 'POST') {
    const token = ctx.extractSessionToken(request);
    const maybeSession = token ? await ctx.authService.getAuthenticatedSession(token) : null;
    const body = await readJson();
    const res = await contactMessagingService.submitContactRequest({
      userId: maybeSession?.user.id ?? null,
      fullName: String(body.fullName ?? ''),
      email: String(body.email ?? ''),
      companyName: String(body.companyName ?? ''),
      sector: String(body.sector ?? 'technology'),
      country: String(body.country ?? 'SN'),
      needSummary: String(body.needSummary ?? ''),
      estimatedAgents: Number(body.estimatedAgents ?? 1),
      ipHint: ctx.extractIpHint(request),
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ contactRequest: res.contactRequest }, 201);
  }

  // ==================== PUBLIC SERVICE CATALOG & QUOTE ====================
  if (pathname === '/api/monetization/catalog' && method === 'GET') {
    const catalog = await monetizationService.listServiceCatalog(false);
    return json({ catalog });
  }

  if (pathname === '/api/monetization/annual-quote' && method === 'GET') {
    const planCode = url.searchParams.get('plan') === 'PRO' ? 'PRO' : 'STARTER';
    const extraAgents = Number(url.searchParams.get('extraAgents') ?? 0);
    const plan = await ctx.saasService.getPlanByCode(planCode);
    const quote = computeAnnualSubscriptionQuote({
      monthlyPriceFcfa: plan?.monthlyPriceFcfa ?? (planCode === 'PRO' ? 10000 : 5000),
      extraAgentsCount: extraAgents,
      extraAgentPriceFcfa: plan?.extraAgentPriceFcfa ?? 2000,
      discountPct: 15,
    });
    return json({ planCode, extraAgents, quote });
  }

  // ==================== AUTHENTICATED ROUTES BELOW ====================
  const authCheck = await requireSession();
  if (!authCheck.ok) return authCheck.response;
  const { user } = authCheck.session;

  // --- Live User-Isolated Dashboard Summary ---
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const [
      saasAgents,
      workspace,
      govActions,
      govApprovals,
      auditEvents,
      apiKeys,
      organizations,
      billingOverview,
    ] = await Promise.all([
      ctx.saasService.listClientAgents(user.id).catch(() => []),
      ctx.authService.getWorkspace(user.id).catch(() => null),
      governanceService.listGatewayActions(user.id).catch(() => []),
      governanceService.listGovernanceApprovals(user.id).catch(() => []),
      governanceService.listAuditEvents(user.id).catch(() => []),
      integrationService.listApiKeys(user.id).catch(() => []),
      orgService.listUserOrganizations(user.id).catch(() => []),
      ctx.saasService.getBillingOverview(user.id, ctx.requestOrigin).catch(() => null),
    ]);

    const wsAgents = workspace?.agents ?? [];
    const wsLogs = workspace?.auditLogs ?? [];
    const wsApprovals = workspace?.approvals ?? [];

    const totalActions = govActions.length + wsLogs.length;
    const allowedActions =
      govActions.filter((a) => a.decision === 'ALLOW').length +
      wsLogs.filter((l) => l.decision === 'ALLOW').length;
    const blockedActions =
      govActions.filter((a) => a.decision === 'BLOCK').length +
      wsLogs.filter((l) => l.decision === 'BLOCK').length;
    const pendingApprovalsCount =
      govApprovals.filter((a) => a.status === 'pending').length +
      wsApprovals.filter((a) => a.status === 'pending').length;

    const activeSaasAgents = saasAgents.filter((a) => a.status === 'active').length;
    const activeWsAgents = wsAgents.filter((a) => a.status === 'enabled').length;

    const recentActions = [
      ...govActions.slice(0, 8).map((a) => ({
        id: a.id,
        requestId: a.requestId,
        agentName: a.agentName,
        requestedAction: a.requestedAction,
        category: a.category,
        decision: a.decision,
        riskLevel: a.riskLevel,
        createdAt: a.createdAt,
      })),
      ...wsLogs.slice(0, 8).map((l) => ({
        id: l.id,
        requestId: l.requestId,
        agentName: l.agentName,
        requestedAction: l.requestedAction,
        category: l.category,
        decision: l.decision,
        riskLevel: l.decision === 'BLOCK' ? ('high' as const) : ('low' as const),
        createdAt: l.timestamp,
      })),
    ]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 10);

    return json({
      summary: {
        agentsCount: saasAgents.length > 0 ? saasAgents.length : wsAgents.length,
        activeAgentsCount: saasAgents.length > 0 ? activeSaasAgents : activeWsAgents,
        totalActions,
        allowedActions,
        blockedActions,
        pendingApprovalsCount,
        apiKeysCount: apiKeys.filter((k) => k.status === 'active').length,
        organizationsCount: organizations.length,
        auditEventsCount: auditEvents.length + wsLogs.length,
        activePlanCode: billingOverview?.subscription?.planCode ?? null,
        subscriptionStatus: billingOverview?.subscription?.status ?? 'none',
        recentActions,
        generatedAt: new Date().toISOString(),
      },
    });
  }

  // --- Organizations & Teams ---
  if (pathname === '/api/orgs' && method === 'GET') {
    const organizations = await orgService.listUserOrganizations(user.id);
    return json({ organizations });
  }

  if (pathname === '/api/orgs' && method === 'POST') {
    const body = await readJson();
    const res = await orgService.createOrganization(user.id, {
      name: String(body.name ?? ''),
      sector: typeof body.sector === 'string' ? body.sector : undefined,
      country: typeof body.country === 'string' ? body.country : undefined,
      currency: typeof body.currency === 'string' ? body.currency : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ organization: res.organization }, 201);
  }

  if (pathname === '/api/orgs/invitations/accept' && method === 'POST') {
    const body = await readJson();
    const res = await orgService.acceptInvitation(user.id, user.email, String(body.token ?? ''));
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  const orgMembersMatch = pathname.match(/^\/api\/orgs\/([^/]+)\/members$/);
  if (orgMembersMatch && method === 'GET') {
    const res = await orgService.listMembersAndInvitations(decodeURIComponent(orgMembersMatch[1]), user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  const orgInviteMatch = pathname.match(/^\/api\/orgs\/([^/]+)\/invitations$/);
  if (orgInviteMatch && method === 'POST') {
    const body = await readJson();
    const res = await orgService.inviteMember(decodeURIComponent(orgInviteMatch[1]), user.id, {
      email: String(body.email ?? ''),
      role: String(body.role ?? 'viewer') as Exclude<OrgRole, 'owner'>,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ invitation: res.invitation }, 201);
  }

  const orgMemberPatchMatch = pathname.match(/^\/api\/orgs\/([^/]+)\/members\/([^/]+)$/);
  if (orgMemberPatchMatch && method === 'PATCH') {
    const body = await readJson();
    const res = await orgService.updateMemberRoleOrStatus(
      decodeURIComponent(orgMemberPatchMatch[1]),
      user.id,
      decodeURIComponent(orgMemberPatchMatch[2]),
      {
        role: typeof body.role === 'string' ? (body.role as OrgRole) : undefined,
        status: body.status === 'active' || body.status === 'suspended' ? body.status : undefined,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ ok: true });
  }

  // --- Governance Engine, Policy Versioning & Immutable Audit ---
  if (pathname === '/api/governance/policies' && method === 'GET') {
    const orgId = url.searchParams.get('organizationId');
    const versions = await governanceService.listPolicyVersions(user.id, orgId);
    return json({ versions });
  }

  if (pathname === '/api/governance/policies' && method === 'POST') {
    const body = await readJson();
    const res = await governanceService.createPolicyVersion(user.id, user.id, user.email, {
      organizationId: typeof body.organizationId === 'string' ? body.organizationId : null,
      name: String(body.name ?? ''),
      policy: body.policy as PolicyConfig,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      activate: body.activate !== false,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ version: res.version }, 201);
  }

  const activatePolMatch = pathname.match(/^\/api\/governance\/policies\/([^/]+)\/activate$/);
  if (activatePolMatch && method === 'POST') {
    const res = await governanceService.activatePolicyVersion(
      user.id,
      user.id,
      user.email,
      decodeURIComponent(activatePolMatch[1])
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ version: res.version });
  }

  if (pathname === '/api/governance/policies/dry-run' && method === 'POST') {
    const body = await readJson();
    const res = await governanceService.dryRunPolicyTest(user.id, {
      agentId: String(body.agentId ?? ''),
      requestedAction: String(body.requestedAction ?? ''),
      category: String(body.category ?? 'unclassified') as ActionCategory,
      amount: Number(body.amount ?? 0),
      description: String(body.description ?? ''),
      draftPolicy: body.draftPolicy as PolicyConfig | undefined,
      policyVersionId: typeof body.policyVersionId === 'string' ? body.policyVersionId : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/governance/actions' && method === 'GET') {
    const actions = await governanceService.listGatewayActions(user.id);
    return json({ actions });
  }

  if (pathname === '/api/governance/actions' && method === 'POST') {
    if (user.role !== 'admin' && !user.permissions.canSimulate) {
      return json({ error: 'Permission Simulateur désactivée.', code: 'PERMISSION_DENIED' }, 403);
    }
    const body = await readJson();
    const res = await governanceService.submitGatewayAction(user.id, user.id, user.email, {
      organizationId: typeof body.organizationId === 'string' ? body.organizationId : null,
      agentId: String(body.agentId ?? ''),
      requestedAction: String(body.requestedAction ?? ''),
      category: String(body.category ?? 'unclassified') as ActionCategory,
      amount: Number(body.amount ?? 0),
      currency: typeof body.currency === 'string' ? body.currency : 'XOF',
      description: String(body.description ?? ''),
      integrationId: typeof body.integrationId === 'string' ? body.integrationId : null,
      payload: body.payload && typeof body.payload === 'object' ? (body.payload as Record<string, unknown>) : {},
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res, 201);
  }

  if (pathname === '/api/governance/approvals' && method === 'GET') {
    const approvals = await governanceService.listGovernanceApprovals(user.id);
    return json({ approvals });
  }

  const govApproveMatch = pathname.match(/^\/api\/governance\/approvals\/([^/]+)\/decision$/);
  if (govApproveMatch && method === 'POST') {
    if (user.role !== 'admin' && !user.permissions.canReviewApprovals) {
      return json({ error: 'Permission Validations humaines désactivée.', code: 'PERMISSION_DENIED' }, 403);
    }
    const body = await readJson();
    const decision = body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : null;
    if (!decision) return json({ error: 'Décision invalide.', code: 'INVALID_DECISION' }, 400);
    const res = await governanceService.reviewApprovalRequest(
      user.id,
      user.id,
      user.email,
      decodeURIComponent(govApproveMatch[1]),
      decision,
      typeof body.comment === 'string' ? body.comment : undefined
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/governance/audit-events' && method === 'GET') {
    const events = await governanceService.listAuditEvents(user.id, {
      decision: url.searchParams.get('decision') ?? undefined,
      riskLevel: url.searchParams.get('riskLevel') ?? undefined,
      source: url.searchParams.get('source') ?? undefined,
    });
    return json({ events });
  }

  if (pathname === '/api/governance/audit-events/verify' && method === 'GET') {
    const integrity = await governanceService.verifyAuditChain(user.id);
    return json(integrity);
  }

  if (pathname === '/api/governance/audit-events/export.csv' && method === 'GET') {
    const csv = await governanceService.exportAuditEventsCsv(user.id);
    const headers = new Headers(ctx.baseHeaders);
    headers.set('Content-Type', 'text/csv; charset=utf-8');
    headers.set('Content-Disposition', 'attachment; filename="nexus-audit-events.csv"');
    return new Response(csv, { status: 200, headers });
  }

  // --- Integrations & Public API Keys ---
  if (pathname === '/api/integrations' && method === 'GET') {
    const integrations = await integrationService.listIntegrations(
      user.id,
      url.searchParams.get('organizationId')
    );
    return json({ integrations });
  }

  if (pathname === '/api/integrations' && method === 'POST') {
    const body = await readJson();
    const res = await integrationService.createIntegration(user.id, {
      organizationId: typeof body.organizationId === 'string' ? body.organizationId : null,
      name: String(body.name ?? ''),
      category: String(body.category ?? 'custom_api') as IntegrationCategory,
      providerLabel: typeof body.providerLabel === 'string' ? body.providerLabel : undefined,
      baseUrl: String(body.baseUrl ?? ''),
      authType: typeof body.authType === 'string' ? (body.authType as never) : 'bearer',
      apiSecret: typeof body.apiSecret === 'string' ? body.apiSecret : undefined,
      rateLimitPerMin: body.rateLimitPerMin !== undefined ? Number(body.rateLimitPerMin) : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res, 201);
  }

  if (pathname === '/api/integrations/logs' && method === 'GET') {
    const logs = await integrationService.listIntegrationLogs(
      user.id,
      url.searchParams.get('integrationId') ?? undefined
    );
    return json({ logs });
  }

  const intTestMatch = pathname.match(/^\/api\/integrations\/([^/]+)\/test$/);
  if (intTestMatch && method === 'POST') {
    const res = await integrationService.testIntegration(user.id, decodeURIComponent(intTestMatch[1]));
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  const intItemMatch = pathname.match(/^\/api\/integrations\/([^/]+)$/);
  if (intItemMatch && method === 'PATCH') {
    const body = await readJson();
    const res = await integrationService.updateIntegration(user.id, decodeURIComponent(intItemMatch[1]), {
      name: typeof body.name === 'string' ? body.name : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      status: body.status === 'active' || body.status === 'disabled' ? body.status : undefined,
      apiSecret: typeof body.apiSecret === 'string' ? body.apiSecret : undefined,
      rotateWebhookSecret: Boolean(body.rotateWebhookSecret),
      rateLimitPerMin: body.rateLimitPerMin !== undefined ? Number(body.rateLimitPerMin) : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (intItemMatch && method === 'DELETE') {
    const res = await integrationService.deleteIntegration(user.id, decodeURIComponent(intItemMatch[1]));
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ ok: true });
  }

  if (pathname === '/api/api-keys' && method === 'GET') {
    const agentId = url.searchParams.get('agentId');
    const apiKeys = await integrationService.listApiKeys(user.id, agentId);
    return json({ apiKeys });
  }

  if (pathname === '/api/api-keys' && method === 'POST') {
    const body = await readJson();
    const res = await integrationService.createApiKey(user.id, {
      organizationId: typeof body.organizationId === 'string' ? body.organizationId : null,
      agentId: typeof body.agentId === 'string' && body.agentId.trim() ? body.agentId.trim() : null,
      name: String(body.name ?? ''),
      scopes: Array.isArray(body.scopes) ? (body.scopes as ApiKeyScope[]) : undefined,
      rateLimitPerMin: body.rateLimitPerMin !== undefined ? Number(body.rateLimitPerMin) : undefined,
      expiresInDays: body.expiresInDays !== undefined ? Number(body.expiresInDays) : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res, 201);
  }

  const apiKeyDelMatch = pathname.match(/^\/api\/api-keys\/([^/]+)$/);
  if (apiKeyDelMatch && method === 'DELETE') {
    const res = await integrationService.revokeApiKey(user.id, decodeURIComponent(apiKeyDelMatch[1]));
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ ok: true });
  }

  // --- Client Messaging & Usage & Subscription Cancel ---
  if (pathname === '/api/messaging/access' && method === 'GET') {
    const access = await contactMessagingService.getClientMessagingAccess(user.id, user.email);
    return json({ access });
  }

  if (pathname === '/api/messaging/conversations' && method === 'GET') {
    const conversations = await contactMessagingService.listClientConversations(user.id);
    return json({ conversations });
  }

  if (pathname === '/api/messaging/conversations' && method === 'POST') {
    const body = await readJson();
    const res = await contactMessagingService.createClientConversation(user.id, user.email, {
      subject: String(body.subject ?? ''),
      body: String(body.body ?? ''),
      organizationId: typeof body.organizationId === 'string' ? body.organizationId : null,
      attachments: body.attachments,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res, 201);
  }

  const clientMsgPostMatch = pathname.match(/^\/api\/messaging\/conversations\/([^/]+)\/messages$/);
  if (clientMsgPostMatch && method === 'POST') {
    const body = await readJson();
    const res = await contactMessagingService.sendClientMessage(
      user.id,
      user.email,
      decodeURIComponent(clientMsgPostMatch[1]),
      { body: String(body.body ?? ''), attachments: body.attachments }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res, 201);
  }

  if (pathname === '/api/monetization/usage' && method === 'GET') {
    const usage = await monetizationService.listUsageAndCredits(user.id);
    return json(usage);
  }

  if (pathname === '/api/monetization/checkout' && method === 'POST') {
    const body = await readJson();
    const res = await monetizationService.createCatalogOrAnnualCheckout(user.id, {
      kind: body.kind === 'annual_subscription' ? 'annual_subscription' : 'catalog_service',
      planCode: typeof body.planCode === 'string' ? (body.planCode as PlanCode) : undefined,
      serviceCode: typeof body.serviceCode === 'string' ? body.serviceCode : undefined,
      extraAgentsCount: Number(body.extraAgentsCount ?? 0),
      quantity: Number(body.quantity ?? 1),
      paymentMethod: typeof body.paymentMethod === 'string' ? (body.paymentMethod as PaymentMethodCode) : undefined,
      preferredProvider:
        typeof body.preferredProvider === 'string' ? (body.preferredProvider as PaymentProviderCode) : undefined,
      paypalCurrency:
        typeof body.paypalCurrency === 'string' ? body.paypalCurrency : undefined,
      originUrl: ctx.requestOrigin,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res, 201);
  }

  if (pathname === '/api/subscriptions/cancel' && method === 'POST') {
    const body = await readJson();
    const res = await monetizationService.setSubscriptionCancellation(user.id, body.cancelAtPeriodEnd !== false);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  // ==================== OWNER EXCLUSIVE SPACE (`/api/owner/*`) ====================
  if (pathname === '/api/owner/orgs' && method === 'GET') {
    const res = await orgService.listAllOrganizationsAdmin(user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ organizations: res.organizations });
  }

  if (pathname === '/api/owner/security' && method === 'GET') {
    const res = await ownerSecurityService.getSecuritySummary(user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ security: res.security });
  }

  if (pathname === '/api/owner/security/phone' && method === 'POST') {
    const body = await readJson();
    const res = await ownerSecurityService.updatePhoneWithReauth(user.id, {
      currentPassword: String(body.currentPassword ?? ''),
      phone: String(body.phone ?? ''),
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ security: res.security });
  }

  if (pathname === '/api/owner/security/otp/send' && method === 'POST') {
    const res = await ownerSecurityService.sendPhoneOtp(user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/security/otp/verify' && method === 'POST') {
    const body = await readJson();
    const res = await ownerSecurityService.verifyPhoneOtp(user.id, String(body.code ?? ''));
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ security: res.security });
  }

  if (pathname === '/api/owner/security/config' && method === 'PATCH') {
    const body = await readJson();
    const res = await ownerSecurityService.updateSecurityConfig(user.id, {
      secondaryMethod: typeof body.secondaryMethod === 'string' ? (body.secondaryMethod as never) : undefined,
      alerts: body.alerts && typeof body.alerts === 'object' ? (body.alerts as never) : undefined,
      regenerateBackupCodes: Boolean(body.regenerateBackupCodes),
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/notifications' && method === 'GET') {
    const res = await ownerSecurityService.listNotifications(user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ notifications: res.notifications });
  }

  if (pathname === '/api/owner/notifications/read' && method === 'POST') {
    const body = await readJson();
    const res = await ownerSecurityService.markNotificationsRead(
      user.id,
      typeof body.notificationId === 'string' ? body.notificationId : undefined
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ ok: true });
  }

  if (pathname === '/api/owner/contact-requests' && method === 'GET') {
    const statusFilter = (url.searchParams.get('status') ?? 'ALL') as ContactRequestStatus | 'ALL';
    const res = await contactMessagingService.listOwnerContactRequests(user.id, statusFilter);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ requests: res.requests });
  }

  const ownerContactMatch = pathname.match(/^\/api\/owner\/contact-requests\/([^/]+)$/);
  if (ownerContactMatch && method === 'PATCH') {
    const body = await readJson();
    const res = await contactMessagingService.reviewContactRequest(
      user.id,
      decodeURIComponent(ownerContactMatch[1]),
      {
        status: String(body.status ?? 'reviewing') as ContactRequestStatus,
        internalNotes: typeof body.internalNotes === 'string' ? body.internalNotes : undefined,
        messagingEnabled: typeof body.messagingEnabled === 'boolean' ? body.messagingEnabled : undefined,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ contactRequest: res.contactRequest });
  }

  if (pathname === '/api/owner/approved-clients' && method === 'GET') {
    const res = await contactMessagingService.listApprovedClients(user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ clients: res.clients });
  }

  const ownerApprovedMatch = pathname.match(/^\/api\/owner\/approved-clients\/([^/]+)$/);
  if (ownerApprovedMatch && method === 'PATCH') {
    const body = await readJson();
    const res = await contactMessagingService.setApprovedClientAccess(
      user.id,
      decodeURIComponent(ownerApprovedMatch[1]),
      {
        status: typeof body.status === 'string' ? (body.status as never) : undefined,
        messagingEnabled: typeof body.messagingEnabled === 'boolean' ? body.messagingEnabled : undefined,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ client: res.client });
  }

  if (pathname === '/api/owner/messaging/conversations' && method === 'GET') {
    const res = await contactMessagingService.listOwnerConversations(user.id, {
      category: (url.searchParams.get('category') ?? 'ALL') as ConversationCategory | 'ALL',
      status: (url.searchParams.get('status') ?? 'ALL') as never,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ conversations: res.conversations });
  }

  const ownerConvDetailMatch = pathname.match(/^\/api\/owner\/messaging\/conversations\/([^/]+)$/);
  if (ownerConvDetailMatch && method === 'GET') {
    const res = await contactMessagingService.getOwnerConversationMessages(
      user.id,
      decodeURIComponent(ownerConvDetailMatch[1])
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (ownerConvDetailMatch && method === 'PATCH') {
    const body = await readJson();
    const res = await contactMessagingService.updateConversationStatus(
      user.id,
      decodeURIComponent(ownerConvDetailMatch[1]),
      {
        status: typeof body.status === 'string' ? (body.status as never) : undefined,
        category: typeof body.category === 'string' ? (body.category as ConversationCategory) : undefined,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ conversation: res.conversation });
  }

  const ownerConvReplyMatch = pathname.match(/^\/api\/owner\/messaging\/conversations\/([^/]+)\/reply$/);
  if (ownerConvReplyMatch && method === 'POST') {
    const body = await readJson();
    const res = await contactMessagingService.replyAsOwner(
      user.id,
      decodeURIComponent(ownerConvReplyMatch[1]),
      {
        body: String(body.body ?? ''),
        attachments: body.attachments,
        isInternalForward: Boolean(body.isInternalForward),
        assignedStaffUserId: typeof body.assignedStaffUserId === 'string' ? body.assignedStaffUserId : undefined,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res, 201);
  }

  if (pathname === '/api/owner/financial-summary' && method === 'GET') {
    const res = await monetizationService.getOwnerFinancialSummary(user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ ...res, financial: res.breakdown });
  }

  const ownerCatalogMatch = pathname.match(/^\/api\/owner\/catalog\/([^/]+)$/);
  if (ownerCatalogMatch && method === 'PATCH') {
    const body = await readJson();
    const res = await monetizationService.updateServiceCatalogItem(
      user.id,
      decodeURIComponent(ownerCatalogMatch[1]),
      {
        unitPriceFcfa: body.unitPriceFcfa !== undefined ? Number(body.unitPriceFcfa) : undefined,
        nameFr: typeof body.nameFr === 'string' ? body.nameFr : undefined,
        nameEn: typeof body.nameEn === 'string' ? body.nameEn : undefined,
        descriptionFr: typeof body.descriptionFr === 'string' ? body.descriptionFr : undefined,
        descriptionEn: typeof body.descriptionEn === 'string' ? body.descriptionEn : undefined,
        isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    await safeRecordCentralNotification(ctx.db, {
      category: 'finances',
      eventType: 'catalog_item_updated',
      severity: 'info',
      actorUserId: user.id,
      title: `Offre catalogue modifiée : ${res.item.code}`,
      body: `Tarif mis à jour : ${res.item.unitPriceFcfa.toLocaleString('fr-FR')} FCFA (${res.item.billingUnit}).`,
    });
    return json({ item: res.item });
  }

  // --- Control Center: Live Activity, Codes & Delivery Test, Central Notifications, Config, Health, Incidents, Plans, PayPal ---
  if (pathname === '/api/owner/live-activity' && method === 'GET') {
    const res = await controlCenterService.getLiveActivity(user.id, {
      category: url.searchParams.get('category') ?? undefined,
      userId: url.searchParams.get('userId') ?? undefined,
      organizationId: url.searchParams.get('organizationId') ?? undefined,
      priority: url.searchParams.get('priority') ?? undefined,
      dateFrom: url.searchParams.get('dateFrom') ?? undefined,
      dateTo: url.searchParams.get('dateTo') ?? undefined,
      limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ items: res.items });
  }

  if (pathname === '/api/owner/verification-logs' && method === 'GET') {
    const res = await controlCenterService.listVerificationLogs(user.id, {
      status: url.searchParams.get('status') ?? undefined,
      codeType: url.searchParams.get('codeType') ?? undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ logs: res.logs });
  }

  if (pathname === '/api/owner/verification-logs/test' && method === 'POST') {
    const body = await readJson();
    const channel = body.channel === 'sms' ? 'sms' : 'email';
    const res = await controlCenterService.testVerificationDelivery(user.id, {
      channel,
      recipient: String(body.recipient ?? ''),
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/auth-diagnostics' && method === 'GET') {
    const probeParam = url.searchParams.get('probe');
    const probeExternal = probeParam === '1' || probeParam === 'true';
    const res = await controlCenterService.getAuthServicesDiagnostics(user.id, { probeExternal });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ diagnostics: res.diagnostics });
  }

  if (pathname === '/api/owner/auth-diagnostics/test' && method === 'POST') {
    const body = await readJson();
    const channel = body.channel === 'sms' ? 'sms' : 'email';
    const res = await controlCenterService.testVerificationDelivery(user.id, {
      channel,
      recipient: String(body.recipient ?? ''),
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/central-notifications' && method === 'GET') {
    const res = await controlCenterService.listCentralNotifications(user.id, {
      category: url.searchParams.get('category') ?? undefined,
      deliveryStatus: url.searchParams.get('deliveryStatus') ?? undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ events: res.events });
  }

  if (pathname === '/api/owner/app-config' && method === 'GET') {
    const res = await controlCenterService.getOwnerAppConfig(user.id);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/app-config' && method === 'PATCH') {
    const body = await readJson();
    const res = await controlCenterService.updateOwnerAppConfig(user.id, {
      appName: typeof body.appName === 'string' ? body.appName : undefined,
      tagline: typeof body.tagline === 'string' ? body.tagline : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      defaultLanguage:
        typeof body.defaultLanguage === 'string'
          ? normalizeLanguage(body.defaultLanguage)
          : undefined,
      maintenanceMode: typeof body.maintenanceMode === 'boolean' ? body.maintenanceMode : undefined,
      maintenanceMessage:
        typeof body.maintenanceMessage === 'string' ? body.maintenanceMessage : undefined,
      publicContactEnabled:
        typeof body.publicContactEnabled === 'boolean' ? body.publicContactEnabled : undefined,
      tosNotice: typeof body.tosNotice === 'string' ? body.tosNotice : undefined,
      privacyNotice: typeof body.privacyNotice === 'string' ? body.privacyNotice : undefined,
      flags: body.flags && typeof body.flags === 'object' ? (body.flags as Record<string, boolean>) : undefined,
      changeSummary: typeof body.changeSummary === 'string' ? body.changeSummary : undefined,
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/platform-health' && method === 'GET') {
    const res = await controlCenterService.getPlatformHealth(user.id, ctx.requestOrigin);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/incidents' && method === 'POST') {
    const body = await readJson();
    const severity =
      body.severity === 'critical' ? 'critical' : body.severity === 'info' ? 'info' : 'warning';
    const res = await controlCenterService.createIncident(user.id, {
      component: String(body.component ?? 'backend_api'),
      severity,
      title: String(body.title ?? ''),
      detail: String(body.detail ?? ''),
    });
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ incident: res.incident }, 201);
  }

  const incidentPatchMatch = pathname.match(/^\/api\/owner\/incidents\/([^/]+)$/);
  if (incidentPatchMatch && method === 'PATCH') {
    const body = await readJson();
    const res = await controlCenterService.updateIncident(
      user.id,
      decodeURIComponent(incidentPatchMatch[1]),
      {
        status:
          body.status === 'open' || body.status === 'investigating' || body.status === 'resolved'
            ? body.status
            : undefined,
        resolutionNotes:
          typeof body.resolutionNotes === 'string' ? body.resolutionNotes : undefined,
      }
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json({ incident: res.incident });
  }

  if (pathname === '/api/owner/plans' && method === 'GET') {
    const res = await controlCenterService.listPlansAndHistory(user.id, ctx.saasService);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  const ownerPlanPatchMatch = pathname.match(/^\/api\/owner\/plans\/([^/]+)$/);
  if (ownerPlanPatchMatch && method === 'PATCH') {
    const body = await readJson();
    const planCode = decodeURIComponent(ownerPlanPatchMatch[1]) as PlanCode;
    const res = await controlCenterService.updatePlanNonRetroactive(
      user.id,
      planCode,
      {
        monthlyPriceFcfa:
          body.monthlyPriceFcfa !== undefined ? Number(body.monthlyPriceFcfa) : undefined,
        includedAgents: body.includedAgents !== undefined ? Number(body.includedAgents) : undefined,
        extraAgentPriceFcfa:
          body.extraAgentPriceFcfa !== undefined ? Number(body.extraAgentPriceFcfa) : undefined,
        descriptionFr: typeof body.descriptionFr === 'string' ? body.descriptionFr : undefined,
        descriptionEn: typeof body.descriptionEn === 'string' ? body.descriptionEn : undefined,
        isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
      },
      ctx.saasService
    );
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/paypal/status' && method === 'GET') {
    const res = await controlCenterService.getOwnerPayPalStatus(user.id, ctx.requestOrigin);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  if (pathname === '/api/owner/paypal/verify' && method === 'POST') {
    const res = await controlCenterService.verifyOwnerPayPalConnection(user.id, ctx.requestOrigin);
    if (!res.ok) return json({ error: res.error, code: res.code }, res.status);
    return json(res);
  }

  return null;
}
