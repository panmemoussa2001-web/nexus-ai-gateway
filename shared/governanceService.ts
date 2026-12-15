import { sha256Hex, type ServiceError, type SqlDatabase } from './authCore';
import { evaluateAction } from '../src/engine/policyEngine';
import type { NexusIntegrationAndApiService } from './integrationAndApiService';
import type { NexusOrganizationService } from './organizationService';
import type {
  ActionCategory,
  ActionExecutionStatus,
  AgentPermissionOverride,
  DecisionType,
  DemoAgent,
  EvaluationResult,
  GatewayActionRecord,
  GovernanceApprovalRecord,
  ImmutableAuditEvent,
  PolicyConfig,
  PolicyVersionRecord,
  RiskLevel,
  RuleId,
} from '../src/types/nexus';

interface PolicyVersionRow {
  id: string;
  organization_id: string | null;
  user_id: string;
  version_number: number;
  name: string;
  status: 'draft' | 'active' | 'archived';
  max_transaction_amount: number;
  prohibited_categories_json: string;
  approval_required_categories_json: string;
  allowed_categories_json: string;
  agent_permissions_json: string;
  notes: string;
  created_by_user_id: string;
  created_at: string;
  activated_at: string | null;
}

interface GatewayActionRow {
  id: string;
  request_id: string;
  organization_id: string | null;
  user_id: string;
  agent_id: string;
  agent_name: string;
  requested_action: string;
  category: ActionCategory;
  amount: number;
  currency: string;
  risk_level: RiskLevel;
  integration_id: string | null;
  payload_json: string;
  description: string;
  decision: DecisionType;
  triggered_rule: RuleId;
  policy_version_id: string | null;
  execution_status: ActionExecutionStatus;
  execution_detail: string;
  executed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface GovApprovalRow {
  id: string;
  request_id: string;
  action_id: string;
  organization_id: string | null;
  user_id: string;
  agent_id: string;
  agent_name: string;
  requested_action: string;
  category: ActionCategory;
  amount: number;
  risk_level: RiskLevel;
  description: string;
  reason_fr: string;
  reason_en: string;
  triggered_rule: RuleId;
  status: 'pending' | 'approved' | 'rejected';
  reviewer_user_id: string | null;
  reviewer_comment: string;
  executed_once: number;
  reviewed_at: string | null;
  created_at: string;
}

interface AuditEventRow {
  id: string;
  event_seq: number;
  organization_id: string | null;
  user_id: string;
  actor_user_id: string | null;
  actor_email: string;
  source: ImmutableAuditEvent['source'];
  request_id: string | null;
  agent_id: string | null;
  agent_name: string | null;
  requested_action: string | null;
  category: string | null;
  amount: number;
  risk_level: RiskLevel;
  decision: string | null;
  triggered_rule: string | null;
  execution_status: string | null;
  summary_fr: string;
  summary_en: string;
  prev_hash: string;
  event_hash: string;
  created_at: string;
}

const DEFAULT_FALLBACK_POLICY: PolicyConfig = {
  maxTransactionAmount: 5000,
  prohibitedCategories: ['data_deletion', 'confidential_access'],
  approvalRequiredCategories: ['external_communication', 'financial_transaction'],
  allowedCategories: ['read_reporting', 'system_monitoring'],
  agentPermissions: {},
};

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function genId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

function mapPolicyVersion(r: PolicyVersionRow): PolicyVersionRecord {
  return {
    id: r.id,
    organizationId: r.organization_id,
    userId: r.user_id,
    versionNumber: Number(r.version_number),
    name: r.name,
    status: r.status,
    maxTransactionAmount: Number(r.max_transaction_amount),
    prohibitedCategories: safeJson<ActionCategory[]>(r.prohibited_categories_json, []),
    approvalRequiredCategories: safeJson<ActionCategory[]>(r.approval_required_categories_json, []),
    allowedCategories: safeJson<ActionCategory[]>(r.allowed_categories_json, []),
    agentPermissions: safeJson<Record<string, AgentPermissionOverride>>(r.agent_permissions_json, {}),
    notes: r.notes,
    createdByUserId: r.created_by_user_id,
    createdAt: r.created_at,
    activatedAt: r.activated_at,
  };
}

function mapActionRow(r: GatewayActionRow): GatewayActionRecord {
  return {
    id: r.id,
    requestId: r.request_id,
    organizationId: r.organization_id,
    userId: r.user_id,
    agentId: r.agent_id,
    agentName: r.agent_name,
    requestedAction: r.requested_action,
    category: r.category,
    amount: Number(r.amount),
    currency: r.currency,
    riskLevel: r.risk_level,
    integrationId: r.integration_id,
    description: r.description,
    decision: r.decision,
    triggeredRule: r.triggered_rule,
    policyVersionId: r.policy_version_id,
    executionStatus: r.execution_status,
    executionDetail: r.execution_detail,
    executedAt: r.executed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapGovApprovalRow(r: GovApprovalRow): GovernanceApprovalRecord {
  return {
    id: r.id,
    requestId: r.request_id,
    actionId: r.action_id,
    organizationId: r.organization_id,
    userId: r.user_id,
    agentId: r.agent_id,
    agentName: r.agent_name,
    requestedAction: r.requested_action,
    category: r.category,
    amount: Number(r.amount),
    riskLevel: r.risk_level,
    description: r.description,
    reasonFr: r.reason_fr,
    reasonEn: r.reason_en,
    triggeredRule: r.triggered_rule,
    status: r.status,
    reviewerUserId: r.reviewer_user_id,
    reviewerComment: r.reviewer_comment,
    executedOnce: Boolean(r.executed_once),
    reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
  };
}

function mapAuditEventRow(r: AuditEventRow): ImmutableAuditEvent {
  return {
    id: r.id,
    eventSeq: Number(r.event_seq),
    organizationId: r.organization_id,
    userId: r.user_id,
    actorUserId: r.actor_user_id,
    actorEmail: r.actor_email,
    source: r.source,
    requestId: r.request_id,
    agentId: r.agent_id,
    agentName: r.agent_name,
    requestedAction: r.requested_action,
    category: r.category,
    amount: Number(r.amount),
    riskLevel: r.risk_level,
    decision: r.decision,
    triggeredRule: r.triggered_rule,
    executionStatus: r.execution_status,
    summaryFr: r.summary_fr,
    summaryEn: r.summary_en,
    prevHash: r.prev_hash,
    eventHash: r.event_hash,
    createdAt: r.created_at,
  };
}

export function computeRiskLevel(
  category: ActionCategory,
  amount: number,
  maxAmount: number,
  decision: DecisionType
): RiskLevel {
  if (category === 'data_deletion' || category === 'confidential_access') return 'critical';
  if (amount > maxAmount && amount > 0) return 'critical';
  if (category === 'financial_transaction' || decision === 'BLOCK') return 'high';
  if (decision === 'HUMAN APPROVAL REQUIRED' || category === 'external_communication' || category === 'unclassified') {
    return 'medium';
  }
  return 'low';
}

function csvSafeCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export interface GovernanceServiceOptions {
  integrationService?: NexusIntegrationAndApiService;
  orgService?: NexusOrganizationService;
  onCriticalEvent?: (params: {
    userId: string;
    requestId: string;
    agentName: string;
    requestedAction: string;
    riskLevel: RiskLevel;
    decision: DecisionType;
  }) => Promise<void>;
}

export class NexusGovernanceService {
  private readonly db: SqlDatabase;
  private readonly options: GovernanceServiceOptions;

  constructor(db: SqlDatabase, options: GovernanceServiceOptions = {}) {
    this.db = db;
    this.options = options;
  }

  async appendAuditEvent(input: {
    organizationId?: string | null;
    userId: string;
    actorUserId?: string | null;
    actorEmail?: string;
    source: ImmutableAuditEvent['source'];
    requestId?: string | null;
    agentId?: string | null;
    agentName?: string | null;
    requestedAction?: string | null;
    category?: string | null;
    amount?: number;
    riskLevel?: RiskLevel;
    decision?: string | null;
    triggeredRule?: string | null;
    executionStatus?: string | null;
    summaryFr: string;
    summaryEn: string;
  }): Promise<ImmutableAuditEvent> {
    const last = await this.db.get<{ event_seq: number; event_hash: string }>(
      `SELECT event_seq, event_hash FROM audit_events WHERE user_id = ? ORDER BY event_seq DESC LIMIT 1`,
      [input.userId]
    );
    const nextSeq = Number(last?.event_seq ?? 0) + 1;
    const prevHash = last?.event_hash || 'GENESIS';
    const createdAt = new Date().toISOString();
    const id = genId('NX-AUD');

    const canonicalPayload = [
      input.userId,
      nextSeq,
      prevHash,
      input.source,
      input.requestId ?? '',
      input.decision ?? '',
      input.executionStatus ?? '',
      input.summaryFr,
      createdAt,
    ].join('|');
    const eventHash = await sha256Hex(canonicalPayload);

    await this.db.run(
      `INSERT INTO audit_events (
         id, event_seq, organization_id, user_id, actor_user_id, actor_email, source,
         request_id, agent_id, agent_name, requested_action, category, amount, risk_level,
         decision, triggered_rule, execution_status, summary_fr, summary_en,
         prev_hash, event_hash, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        nextSeq,
        input.organizationId ?? null,
        input.userId,
        input.actorUserId ?? input.userId,
        input.actorEmail ?? '',
        input.source,
        input.requestId ?? null,
        input.agentId ?? null,
        input.agentName ?? null,
        input.requestedAction ?? null,
        input.category ?? null,
        Number(input.amount ?? 0),
        input.riskLevel ?? 'low',
        input.decision ?? null,
        input.triggeredRule ?? null,
        input.executionStatus ?? null,
        input.summaryFr,
        input.summaryEn,
        prevHash,
        eventHash,
        createdAt,
      ]
    );

    const row = await this.db.get<AuditEventRow>('SELECT * FROM audit_events WHERE id = ?', [id]);
    return mapAuditEventRow(row!);
  }

  async verifyAuditChain(userId: string): Promise<{ valid: boolean; totalEvents: number; brokenAtSeq?: number }> {
    const rows = await this.db.all<AuditEventRow>(
      `SELECT * FROM audit_events WHERE user_id = ? ORDER BY event_seq ASC`,
      [userId]
    );
    let expectedPrev = 'GENESIS';
    for (const row of rows) {
      if (row.prev_hash !== expectedPrev) {
        return { valid: false, totalEvents: rows.length, brokenAtSeq: row.event_seq };
      }
      const canonical = [
        row.user_id,
        row.event_seq,
        row.prev_hash,
        row.source,
        row.request_id ?? '',
        row.decision ?? '',
        row.execution_status ?? '',
        row.summary_fr,
        row.created_at,
      ].join('|');
      const recomputed = await sha256Hex(canonical);
      if (recomputed !== row.event_hash) {
        return { valid: false, totalEvents: rows.length, brokenAtSeq: row.event_seq };
      }
      expectedPrev = row.event_hash;
    }
    return { valid: true, totalEvents: rows.length };
  }

  private async resolveActivePolicy(
    userId: string,
    organizationId?: string | null
  ): Promise<{ policy: PolicyConfig; policyVersionId: string | null }> {
    const versionRow = organizationId
      ? await this.db.get<PolicyVersionRow>(
          `SELECT * FROM policy_versions WHERE user_id = ? AND organization_id = ? AND status = 'active'
           ORDER BY version_number DESC LIMIT 1`,
          [userId, organizationId]
        )
      : await this.db.get<PolicyVersionRow>(
          `SELECT * FROM policy_versions WHERE user_id = ? AND status = 'active'
           ORDER BY version_number DESC LIMIT 1`,
          [userId]
        );

    if (versionRow) {
      const mapped = mapPolicyVersion(versionRow);
      return {
        policyVersionId: mapped.id,
        policy: {
          maxTransactionAmount: mapped.maxTransactionAmount,
          prohibitedCategories: mapped.prohibitedCategories,
          approvalRequiredCategories: mapped.approvalRequiredCategories,
          allowedCategories: mapped.allowedCategories,
          agentPermissions: mapped.agentPermissions,
        },
      };
    }

    const wsRow = await this.db.get<{ policy_json: string }>(
      `SELECT policy_json FROM workspaces WHERE user_id = ?`,
      [userId]
    );
    if (wsRow) {
      const parsed = safeJson<PolicyConfig | null>(wsRow.policy_json, null);
      if (parsed) return { policyVersionId: null, policy: parsed };
    }

    return { policyVersionId: null, policy: { ...DEFAULT_FALLBACK_POLICY } };
  }

  private async resolveAgentsList(userId: string): Promise<DemoAgent[]> {
    const saasAgents = await this.db.all<{
      id: string;
      name: string;
      description: string;
      category: DemoAgent['category'];
      status: string;
      created_at: string;
    }>(`SELECT id, name, description, category, status, created_at FROM agents WHERE user_id = ? AND status != 'deleted'`, [
      userId,
    ]);

    const wsRow = await this.db.get<{ agents_json: string }>(
      `SELECT agents_json FROM workspaces WHERE user_id = ?`,
      [userId]
    );
    const wsAgents = safeJson<DemoAgent[]>(wsRow?.agents_json, []);

    const byId = new Map<string, DemoAgent>();
    for (const w of wsAgents) {
      byId.set(w.id, w);
    }
    for (const s of saasAgents) {
      if (s.status === 'pending_payment') continue;
      byId.set(s.id, {
        id: s.id,
        name: s.name,
        purpose: s.description,
        category: s.category,
        status: s.status === 'active' ? 'enabled' : 'disabled',
        createdAt: s.created_at,
      });
    }
    return Array.from(byId.values());
  }

  // ==================== POLICY VERSIONING & DRY-RUN TEST ====================

  async listPolicyVersions(userId: string, organizationId?: string | null): Promise<PolicyVersionRecord[]> {
    const rows = organizationId
      ? await this.db.all<PolicyVersionRow>(
          `SELECT * FROM policy_versions WHERE user_id = ? AND (organization_id = ? OR organization_id IS NULL)
           ORDER BY version_number DESC`,
          [userId, organizationId]
        )
      : await this.db.all<PolicyVersionRow>(
          `SELECT * FROM policy_versions WHERE user_id = ? ORDER BY version_number DESC`,
          [userId]
        );
    return rows.map(mapPolicyVersion);
  }

  async createPolicyVersion(
    ownerUserId: string,
    actorUserId: string,
    actorEmail: string,
    input: {
      organizationId?: string | null;
      name: string;
      policy: PolicyConfig;
      notes?: string;
      activate?: boolean;
    }
  ): Promise<{ ok: true; version: PolicyVersionRecord } | ServiceError> {
    if (input.organizationId && this.options.orgService) {
      const check = await this.options.orgService.requireMembership(
        input.organizationId,
        actorUserId,
        'policy:edit'
      );
      if (!check.ok) return check;
    }

    const name = input.name.trim();
    if (name.length < 2 || name.length > 100) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_POLICY_NAME',
        error: 'Le nom de version de politique doit contenir entre 2 et 100 caractères.',
      };
    }

    const maxRow = await this.db.get<{ max_v: number }>(
      `SELECT COALESCE(MAX(version_number), 0) AS max_v FROM policy_versions WHERE user_id = ?`,
      [ownerUserId]
    );
    const nextVersion = Number(maxRow?.max_v ?? 0) + 1;
    const id = genId('NX-POL');
    const nowIso = new Date().toISOString();
    const shouldActivate = input.activate !== false;

    if (shouldActivate) {
      await this.db.run(
        `UPDATE policy_versions SET status = 'archived' WHERE user_id = ? AND status = 'active'`,
        [ownerUserId]
      );
    }

    await this.db.run(
      `INSERT INTO policy_versions (
         id, organization_id, user_id, version_number, name, status,
         max_transaction_amount, prohibited_categories_json, approval_required_categories_json,
         allowed_categories_json, agent_permissions_json, notes, created_by_user_id, created_at, activated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.organizationId ?? null,
        ownerUserId,
        nextVersion,
        name,
        shouldActivate ? 'active' : 'draft',
        Math.max(0, Number(input.policy.maxTransactionAmount ?? 5000)),
        JSON.stringify(input.policy.prohibitedCategories ?? []),
        JSON.stringify(input.policy.approvalRequiredCategories ?? []),
        JSON.stringify(input.policy.allowedCategories ?? []),
        JSON.stringify(input.policy.agentPermissions ?? {}),
        (input.notes ?? '').slice(0, 500),
        actorUserId,
        nowIso,
        shouldActivate ? nowIso : null,
      ]
    );

    if (shouldActivate) {
      await this.db.run(`UPDATE workspaces SET policy_json = ?, updated_at = ? WHERE user_id = ?`, [
        JSON.stringify(input.policy),
        nowIso,
        ownerUserId,
      ]);
      await this.appendAuditEvent({
        organizationId: input.organizationId ?? null,
        userId: ownerUserId,
        actorUserId,
        actorEmail,
        source: 'policy_change',
        summaryFr: `Politique v${nextVersion} (« ${name} ») activée (plafond ${input.policy.maxTransactionAmount}).`,
        summaryEn: `Policy v${nextVersion} ("${name}") activated (ceiling ${input.policy.maxTransactionAmount}).`,
      });
    }

    const created = await this.db.get<PolicyVersionRow>('SELECT * FROM policy_versions WHERE id = ?', [id]);
    return { ok: true, version: mapPolicyVersion(created!) };
  }

  async activatePolicyVersion(
    ownerUserId: string,
    actorUserId: string,
    actorEmail: string,
    versionId: string
  ): Promise<{ ok: true; version: PolicyVersionRecord } | ServiceError> {
    const row = await this.db.get<PolicyVersionRow>(
      `SELECT * FROM policy_versions WHERE id = ? AND user_id = ?`,
      [versionId, ownerUserId]
    );
    if (!row) {
      return { ok: false, status: 404, code: 'POLICY_NOT_FOUND', error: 'Version de politique introuvable.' };
    }
    if (row.organization_id && this.options.orgService) {
      const check = await this.options.orgService.requireMembership(
        row.organization_id,
        actorUserId,
        'policy:edit'
      );
      if (!check.ok) return check;
    }

    const nowIso = new Date().toISOString();
    await this.db.run(
      `UPDATE policy_versions SET status = 'archived' WHERE user_id = ? AND status = 'active'`,
      [ownerUserId]
    );
    await this.db.run(
      `UPDATE policy_versions SET status = 'active', activated_at = ? WHERE id = ?`,
      [nowIso, versionId]
    );

    const mapped = mapPolicyVersion((await this.db.get<PolicyVersionRow>('SELECT * FROM policy_versions WHERE id = ?', [versionId]))!);
    const policyObj: PolicyConfig = {
      maxTransactionAmount: mapped.maxTransactionAmount,
      prohibitedCategories: mapped.prohibitedCategories,
      approvalRequiredCategories: mapped.approvalRequiredCategories,
      allowedCategories: mapped.allowedCategories,
      agentPermissions: mapped.agentPermissions,
    };
    await this.db.run(`UPDATE workspaces SET policy_json = ?, updated_at = ? WHERE user_id = ?`, [
      JSON.stringify(policyObj),
      nowIso,
      ownerUserId,
    ]);

    await this.appendAuditEvent({
      organizationId: mapped.organizationId,
      userId: ownerUserId,
      actorUserId,
      actorEmail,
      source: 'policy_change',
      summaryFr: `Politique v${mapped.versionNumber} (« ${mapped.name} ») restaurée et activée.`,
      summaryEn: `Policy v${mapped.versionNumber} ("${mapped.name}") restored and activated.`,
    });

    return { ok: true, version: mapped };
  }

  async dryRunPolicyTest(
    userId: string,
    input: {
      agentId: string;
      requestedAction: string;
      category: ActionCategory;
      amount: number;
      description: string;
      draftPolicy?: PolicyConfig;
      policyVersionId?: string;
    }
  ): Promise<{ ok: true; evaluation: EvaluationResult; riskLevel: RiskLevel; dryRun: true } | ServiceError> {
    const agents = await this.resolveAgentsList(userId);
    let policy: PolicyConfig;
    if (input.draftPolicy) {
      policy = input.draftPolicy;
    } else if (input.policyVersionId) {
      const vRow = await this.db.get<PolicyVersionRow>(
        `SELECT * FROM policy_versions WHERE id = ? AND user_id = ?`,
        [input.policyVersionId, userId]
      );
      if (!vRow) {
        return { ok: false, status: 404, code: 'POLICY_NOT_FOUND', error: 'Version de politique introuvable.' };
      }
      const mapped = mapPolicyVersion(vRow);
      policy = {
        maxTransactionAmount: mapped.maxTransactionAmount,
        prohibitedCategories: mapped.prohibitedCategories,
        approvalRequiredCategories: mapped.approvalRequiredCategories,
        allowedCategories: mapped.allowedCategories,
        agentPermissions: mapped.agentPermissions,
      };
    } else {
      policy = (await this.resolveActivePolicy(userId)).policy;
    }

    const evaluation = evaluateAction(
      {
        agentId: input.agentId,
        requestedAction: input.requestedAction,
        category: input.category,
        amount: Number(input.amount ?? 0),
        description: input.description,
      },
      agents,
      policy,
      { requestId: `DRYRUN-${Date.now().toString(36).toUpperCase()}` }
    );
    const riskLevel = computeRiskLevel(
      evaluation.category,
      evaluation.amount,
      policy.maxTransactionAmount,
      evaluation.decision
    );
    return { ok: true, evaluation, riskLevel, dryRun: true };
  }

  // ==================== REAL 9-STEP SERVER EXECUTION PIPELINE ====================

  async submitGatewayAction(
    ownerUserId: string,
    actorUserId: string,
    actorEmail: string,
    input: {
      organizationId?: string | null;
      agentId: string;
      requestedAction: string;
      category: ActionCategory;
      amount?: number;
      currency?: string;
      description: string;
      integrationId?: string | null;
      payload?: Record<string, unknown>;
    }
  ): Promise<
    | {
        ok: true;
        action: GatewayActionRecord;
        evaluation: ReturnType<typeof evaluateAction>;
        approvalRequest?: GovernanceApprovalRecord;
        auditEvent: ImmutableAuditEvent;
      }
    | ServiceError
  > {
    if (input.organizationId && this.options.orgService) {
      const check = await this.options.orgService.requireMembership(
        input.organizationId,
        actorUserId,
        'action:execute'
      );
      if (!check.ok) return check;
    }

    // Step 1-2: Validate input & verify agent belongs to tenant
    const agents = await this.resolveAgentsList(ownerUserId);
    const targetAgent = agents.find((a) => a.id === input.agentId);
    if (!targetAgent) {
      return {
        ok: false,
        status: 404,
        code: 'AGENT_NOT_FOUND',
        error: 'Agent IA introuvable dans cet espace.',
      };
    }

    // Check SaaS subscription status if agent is a SaaS billed agent suspended for non-payment
    const saasRow = await this.db.get<{ status: string; billing_state: string }>(
      `SELECT status, billing_state FROM agents WHERE id = ? AND user_id = ?`,
      [targetAgent.id, ownerUserId]
    );
    if (saasRow && (saasRow.status === 'pending_payment' || saasRow.billing_state === 'suspended_unpaid')) {
      return {
        ok: false,
        status: 402,
        code: 'AGENT_SUSPENDED_UNPAID',
        error: 'Cet agent IA est suspendu pour impayé ou en attente de paiement.',
      };
    }

    const { policy, policyVersionId } = await this.resolveActivePolicy(
      ownerUserId,
      input.organizationId
    );
    const amount = Number(input.amount ?? 0);
    if (!Number.isFinite(amount) || amount < 0) {
      return { ok: false, status: 400, code: 'INVALID_AMOUNT', error: 'Le montant doit être positif ou nul.' };
    }

    // Step 3-4: Deterministic policy evaluation
    const requestId = `NX-REQ-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const evaluation = evaluateAction(
      {
        agentId: targetAgent.id,
        requestedAction: input.requestedAction,
        category: input.category,
        amount,
        description: input.description,
      },
      agents,
      policy,
      { requestId, timestamp: nowIso }
    );

    const riskLevel = computeRiskLevel(
      evaluation.category,
      evaluation.amount,
      policy.maxTransactionAmount,
      evaluation.decision
    );

    let executionStatus: ActionExecutionStatus = 'not_executed';
    let executionDetail = '';
    let executedAt: string | null = null;
    const actionId = genId('NX-ACT');

    if (evaluation.decision === 'BLOCK') {
      executionStatus = 'blocked';
      executionDetail = evaluation.explanationFr;
    } else if (evaluation.decision === 'HUMAN APPROVAL REQUIRED') {
      executionStatus = 'awaiting_approval';
      executionDetail = 'Exécution bloquée côté serveur : validation humaine requise avant toute exécution.';
    } else {
      // Decision is ALLOW -> Step 8: real connector dispatch if integrationId supplied, else honest local authorization
      if (input.integrationId && this.options.integrationService) {
        const dispatch = await this.options.integrationService.dispatchSignedRequest({
          userId: ownerUserId,
          integrationId: input.integrationId,
          direction: 'outbound',
          actionRequestId: requestId,
          payload: {
            requestId,
            agentId: targetAgent.id,
            agentName: targetAgent.name,
            requestedAction: evaluation.requestedAction,
            category: evaluation.category,
            amount: evaluation.amount,
            description: evaluation.description,
            ...(input.payload ?? {}),
          },
        });
        if (dispatch.ok) {
          executionStatus = 'executed_connector';
          executionDetail = dispatch.detail;
          executedAt = nowIso;
        } else {
          executionStatus = 'execution_failed';
          executionDetail = dispatch.detail;
        }
      } else {
        executionStatus = 'executed_no_connector';
        executionDetail = 'Autorisé par politique — aucun connecteur HTTP externe attaché.';
        executedAt = nowIso;
      }
    }

    await this.db.run(
      `INSERT INTO gateway_actions (
         id, request_id, organization_id, user_id, agent_id, agent_name, requested_action,
         category, amount, currency, risk_level, integration_id, payload_json, description,
         decision, triggered_rule, policy_version_id, execution_status, execution_detail,
         executed_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        actionId,
        requestId,
        input.organizationId ?? null,
        ownerUserId,
        targetAgent.id,
        targetAgent.name,
        evaluation.requestedAction,
        evaluation.category,
        evaluation.amount,
        (input.currency ?? 'XOF').slice(0, 8),
        riskLevel,
        input.integrationId ?? null,
        JSON.stringify(input.payload ?? {}),
        evaluation.description,
        evaluation.decision,
        evaluation.triggeredRule,
        policyVersionId,
        executionStatus,
        executionDetail,
        executedAt,
        nowIso,
        nowIso,
      ]
    );

    let approvalRequest: GovernanceApprovalRecord | undefined;
    if (evaluation.decision === 'HUMAN APPROVAL REQUIRED') {
      const appId = genId('NX-APR');
      await this.db.run(
        `INSERT INTO governance_approval_requests (
           id, request_id, action_id, organization_id, user_id, agent_id, agent_name,
           requested_action, category, amount, risk_level, description, reason_fr, reason_en,
           triggered_rule, status, reviewer_comment, executed_once, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', 0, ?)`,
        [
          appId,
          requestId,
          actionId,
          input.organizationId ?? null,
          ownerUserId,
          targetAgent.id,
          targetAgent.name,
          evaluation.requestedAction,
          evaluation.category,
          evaluation.amount,
          riskLevel,
          evaluation.description,
          evaluation.explanationFr,
          evaluation.explanationEn,
          evaluation.triggeredRule,
          nowIso,
        ]
      );
      const appRow = await this.db.get<GovApprovalRow>(
        'SELECT * FROM governance_approval_requests WHERE id = ?',
        [appId]
      );
      if (appRow) approvalRequest = mapGovApprovalRow(appRow);
    }

    // Usage metering record (additive & non-blocking if table exists)
    try {
      await this.db.run(
        `INSERT INTO usage_records (id, organization_id, user_id, metric_type, credits_delta, amount_fcfa, reference_id, note, created_at)
         VALUES (?, ?, ?, 'action_evaluation', -1, 0, ?, ?, ?)`,
        [genId('NX-USG'), input.organizationId ?? null, ownerUserId, requestId, evaluation.requestedAction, nowIso]
      );
    } catch {
      // Safe fallback
    }

    // Step 9: Append immutable hash-chained audit log
    const auditEvent = await this.appendAuditEvent({
      organizationId: input.organizationId ?? null,
      userId: ownerUserId,
      actorUserId,
      actorEmail,
      source: 'gateway_action',
      requestId,
      agentId: targetAgent.id,
      agentName: targetAgent.name,
      requestedAction: evaluation.requestedAction,
      category: evaluation.category,
      amount: evaluation.amount,
      riskLevel,
      decision: evaluation.decision,
      triggeredRule: evaluation.triggeredRule,
      executionStatus,
      summaryFr: `[${evaluation.decision}] ${targetAgent.name} — ${evaluation.requestedAction} (${executionStatus})`,
      summaryEn: `[${evaluation.decision}] ${targetAgent.name} — ${evaluation.requestedAction} (${executionStatus})`,
    });

    if ((riskLevel === 'critical' || evaluation.decision === 'BLOCK') && this.options.onCriticalEvent) {
      await this.options.onCriticalEvent({
        userId: ownerUserId,
        requestId,
        agentName: targetAgent.name,
        requestedAction: evaluation.requestedAction,
        riskLevel,
        decision: evaluation.decision,
      });
    }

    const actionRow = await this.db.get<GatewayActionRow>('SELECT * FROM gateway_actions WHERE id = ?', [
      actionId,
    ]);
    return {
      ok: true,
      action: mapActionRow(actionRow!),
      evaluation,
      ...(approvalRequest ? { approvalRequest } : {}),
      auditEvent,
    };
  }

  async reviewApprovalRequest(
    ownerUserId: string,
    reviewerUserId: string,
    reviewerEmail: string,
    requestId: string,
    decision: 'approved' | 'rejected',
    comment?: string
  ): Promise<
    | { ok: true; approval: GovernanceApprovalRecord; action: GatewayActionRecord; auditEvent: ImmutableAuditEvent }
    | ServiceError
  > {
    const reqRow = await this.db.get<GovApprovalRow>(
      `SELECT * FROM governance_approval_requests WHERE request_id = ? AND user_id = ?`,
      [requestId, ownerUserId]
    );
    if (!reqRow) {
      return {
        ok: false,
        status: 404,
        code: 'APPROVAL_NOT_FOUND',
        error: 'Demande d’approbation introuvable.',
      };
    }

    if (reqRow.organization_id && this.options.orgService) {
      const check = await this.options.orgService.requireMembership(
        reqRow.organization_id,
        reviewerUserId,
        'approval:review'
      );
      if (!check.ok) return check;
    }

    const nowIso = new Date().toISOString();
    const cleanComment = (comment ?? '').trim().slice(0, 500);

    // Atomic single-execution guard: only transitions from pending + executed_once = 0
    const lockRes = await this.db.run(
      `UPDATE governance_approval_requests
       SET status = ?, reviewer_user_id = ?, reviewer_comment = ?, executed_once = 1, reviewed_at = ?
       WHERE request_id = ? AND user_id = ? AND status = 'pending' AND executed_once = 0`,
      [decision, reviewerUserId, cleanComment, nowIso, requestId, ownerUserId]
    );

    if (lockRes.changes === 0) {
      return {
        ok: false,
        status: 409,
        code: 'APPROVAL_ALREADY_PROCESSED',
        error: 'Cette demande a déjà été traitée et ne peut pas être exécutée deux fois.',
      };
    }

    const actionRow = await this.db.get<GatewayActionRow>(
      'SELECT * FROM gateway_actions WHERE id = ?',
      [reqRow.action_id]
    );

    let executionStatus: ActionExecutionStatus = 'rejected';
    let executionDetail = 'Action rejetée par réviseur humain.';
    let executedAt: string | null = null;

    if (decision === 'approved') {
      if (actionRow?.integration_id && this.options.integrationService) {
        const dispatch = await this.options.integrationService.dispatchSignedRequest({
          userId: ownerUserId,
          integrationId: actionRow.integration_id,
          direction: 'outbound',
          actionRequestId: requestId,
          payload: {
            requestId,
            approvedBy: reviewerEmail,
            reviewerComment: cleanComment,
            agentId: reqRow.agent_id,
            agentName: reqRow.agent_name,
            requestedAction: reqRow.requested_action,
            category: reqRow.category,
            amount: reqRow.amount,
            ...safeJson<Record<string, unknown>>(actionRow.payload_json, {}),
          },
        });
        executionStatus = dispatch.ok ? 'executed_connector' : 'execution_failed';
        executionDetail = dispatch.detail;
        executedAt = dispatch.ok ? nowIso : null;
      } else {
        executionStatus = 'executed_no_connector';
        executionDetail = 'Approuvé par opérateur humain — aucun connecteur HTTP externe attaché.';
        executedAt = nowIso;
      }
    }

    await this.db.run(
      `UPDATE gateway_actions
       SET execution_status = ?, execution_detail = ?, executed_at = ?, updated_at = ?
       WHERE id = ?`,
      [executionStatus, executionDetail, executedAt, nowIso, reqRow.action_id]
    );

    const auditEvent = await this.appendAuditEvent({
      organizationId: reqRow.organization_id,
      userId: ownerUserId,
      actorUserId: reviewerUserId,
      actorEmail: reviewerEmail,
      source: 'human_decision',
      requestId,
      agentId: reqRow.agent_id,
      agentName: reqRow.agent_name,
      requestedAction: reqRow.requested_action,
      category: reqRow.category,
      amount: reqRow.amount,
      riskLevel: reqRow.risk_level,
      decision: decision === 'approved' ? 'ALLOW' : 'BLOCK',
      triggeredRule: decision === 'approved' ? 'HUMAN_APPROVED' : 'HUMAN_REJECTED',
      executionStatus,
      summaryFr: `Décision humaine (${decision}) par ${reviewerEmail || reviewerUserId}${cleanComment ? ` : ${cleanComment}` : ''} -> ${executionStatus}`,
      summaryEn: `Human decision (${decision}) by ${reviewerEmail || reviewerUserId}${cleanComment ? `: ${cleanComment}` : ''} -> ${executionStatus}`,
    });

    const refreshedApproval = await this.db.get<GovApprovalRow>(
      'SELECT * FROM governance_approval_requests WHERE id = ?',
      [reqRow.id]
    );
    const refreshedAction = await this.db.get<GatewayActionRow>(
      'SELECT * FROM gateway_actions WHERE id = ?',
      [reqRow.action_id]
    );
    return {
      ok: true,
      approval: mapGovApprovalRow(refreshedApproval!),
      action: mapActionRow(refreshedAction!),
      auditEvent,
    };
  }

  async listGatewayActions(userId: string, limit = 100): Promise<GatewayActionRecord[]> {
    const rows = await this.db.all<GatewayActionRow>(
      `SELECT * FROM gateway_actions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
      [userId, Math.max(1, Math.min(200, limit))]
    );
    return rows.map(mapActionRow);
  }

  async listGovernanceApprovals(userId: string): Promise<GovernanceApprovalRecord[]> {
    const rows = await this.db.all<GovApprovalRow>(
      `SELECT * FROM governance_approval_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`,
      [userId]
    );
    return rows.map(mapGovApprovalRow);
  }

  async listAuditEvents(
    userId: string,
    filters: { decision?: string; riskLevel?: string; source?: string; limit?: number } = {}
  ): Promise<ImmutableAuditEvent[]> {
    const conditions = ['user_id = ?'];
    const params: unknown[] = [userId];
    if (filters.decision && filters.decision !== 'ALL') {
      conditions.push('decision = ?');
      params.push(filters.decision);
    }
    if (filters.riskLevel && filters.riskLevel !== 'ALL') {
      conditions.push('risk_level = ?');
      params.push(filters.riskLevel);
    }
    if (filters.source && filters.source !== 'ALL') {
      conditions.push('source = ?');
      params.push(filters.source);
    }
    const limit = Math.max(1, Math.min(500, Number(filters.limit ?? 150)));
    params.push(limit);

    const rows = await this.db.all<AuditEventRow>(
      `SELECT * FROM audit_events WHERE ${conditions.join(' AND ')} ORDER BY event_seq DESC LIMIT ?`,
      params
    );
    return rows.map(mapAuditEventRow);
  }

  async exportAuditEventsCsv(userId: string): Promise<string> {
    const events = await this.listAuditEvents(userId, { limit: 500 });
    const header = [
      'Seq',
      'ID',
      'CreatedAt',
      'Source',
      'RequestId',
      'Agent',
      'Action',
      'Category',
      'Amount',
      'RiskLevel',
      'Decision',
      'Rule',
      'ExecutionStatus',
      'Summary',
      'EventHash',
    ].join(',');
    const lines = events.map((e) =>
      [
        e.eventSeq,
        e.id,
        e.createdAt,
        e.source,
        e.requestId ?? '',
        e.agentName ?? '',
        e.requestedAction ?? '',
        e.category ?? '',
        e.amount,
        e.riskLevel,
        e.decision ?? '',
        e.triggeredRule ?? '',
        e.executionStatus ?? '',
        e.summaryFr,
        e.eventHash,
      ]
        .map(csvSafeCell)
        .join(',')
    );
    return [header, ...lines].join('\n');
  }
}
