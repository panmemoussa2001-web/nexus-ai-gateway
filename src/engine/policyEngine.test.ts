import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHumanDecision,
  evaluateAction,
  generateAgentId,
  getNextAuditId,
  getNextRequestSequence,
  validateSimulationInput,
} from './policyEngine';
import {
  computeDailyActivity,
  computeDashboardMetrics,
  computeRuleTriggerStats,
  computeServerGovernanceAnalytics,
} from './analytics';
import { DEFAULT_POLICY } from '../data/seedData';
import type { AuditLogEntry, DemoAgent, HumanApprovalRequest } from '../types/nexus';

const SEED_AGENTS: DemoAgent[] = [
  {
    id: 'NX-AGT-001',
    name: 'Treasury Reconciliation Agent',
    purpose: 'Evaluates simulated settlement batches and invoice verifications.',
    category: 'Finance',
    status: 'enabled',
    createdAt: '2026-11-02T09:15:00.000Z',
  },
  {
    id: 'NX-AGT-002',
    name: 'Client Advisory Dispatcher',
    purpose: 'Prepares outbound notifications gated by human review.',
    category: 'Customer Support',
    status: 'enabled',
    createdAt: '2026-11-04T14:30:00.000Z',
  },
  {
    id: 'NX-AGT-003',
    name: 'Compliance Ledger Auditor',
    purpose: 'Generates regulatory compliance readouts.',
    category: 'Security & Compliance',
    status: 'enabled',
    createdAt: '2026-11-06T11:05:00.000Z',
  },
  {
    id: 'NX-AGT-004',
    name: 'Infrastructure Telemetry Monitor',
    purpose: 'Collects read-only latency metrics and health snapshots.',
    category: 'Operations',
    status: 'enabled',
    createdAt: '2026-11-08T16:45:00.000Z',
  },
];

const SEED_APPROVALS: HumanApprovalRequest[] = [
  {
    requestId: 'NX-REQ-10421',
    agentId: 'NX-AGT-001',
    agentName: 'Treasury Reconciliation Agent',
    requestedAction: 'Initiate simulated vendor settlement batch #884',
    category: 'financial_transaction',
    amount: 3400,
    description: 'Simulated settlement payout.',
    reasonEn: 'Requires human authorization.',
    reasonFr: 'Autorisation humaine requise.',
    triggeredRule: 'RULE_2',
    createdAt: '2026-11-13T09:40:00.000Z',
    status: 'pending',
  },
  {
    requestId: 'NX-REQ-10420',
    agentId: 'NX-AGT-002',
    agentName: 'Client Advisory Dispatcher',
    requestedAction: 'Send partner SLA policy update notice',
    category: 'external_communication',
    amount: 0,
    description: 'Outbound advisory notice.',
    reasonEn: 'Requires human authorization.',
    reasonFr: 'Autorisation humaine requise.',
    triggeredRule: 'RULE_2',
    createdAt: '2026-11-13T08:25:00.000Z',
    status: 'pending',
  },
  {
    requestId: 'NX-REQ-10415',
    agentId: 'NX-AGT-001',
    agentName: 'Treasury Reconciliation Agent',
    requestedAction: 'Process simulated quarterly partner rebate',
    category: 'financial_transaction',
    amount: 1850,
    description: 'Quarterly rebate.',
    reasonEn: 'Requires human authorization.',
    reasonFr: 'Autorisation humaine requise.',
    triggeredRule: 'RULE_2',
    createdAt: '2026-11-11T15:10:00.000Z',
    status: 'approved',
    reviewedAt: '2026-11-11T15:42:00.000Z',
  },
  {
    requestId: 'NX-REQ-10413',
    agentId: 'NX-AGT-002',
    agentName: 'Client Advisory Dispatcher',
    requestedAction: 'Dispatch unverified external webhook payload',
    category: 'unclassified',
    amount: 0,
    description: 'Unclassified outbound call.',
    reasonEn: 'Incomplete payload.',
    reasonFr: 'Requête incomplète.',
    triggeredRule: 'RULE_5',
    createdAt: '2026-11-10T11:15:00.000Z',
    status: 'rejected',
    reviewedAt: '2026-11-10T11:50:00.000Z',
  },
];

const SEED_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'AUD-0013',
    requestId: 'NX-REQ-10421',
    agentId: 'NX-AGT-001',
    agentName: 'Treasury Reconciliation Agent',
    requestedAction: 'Initiate simulated vendor settlement batch #884',
    category: 'financial_transaction',
    amount: 3400,
    decision: 'HUMAN APPROVAL REQUIRED',
    triggeredRule: 'RULE_2',
    ruleLabel: 'Rule 2 — Human Authorization Required',
    explanationEn: 'Paused',
    explanationFr: 'En attente',
    timestamp: '2026-11-13T09:40:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0012',
    requestId: 'NX-REQ-10420',
    agentId: 'NX-AGT-002',
    agentName: 'Client Advisory Dispatcher',
    requestedAction: 'Send partner SLA policy update notice',
    category: 'external_communication',
    amount: 0,
    decision: 'HUMAN APPROVAL REQUIRED',
    triggeredRule: 'RULE_2',
    ruleLabel: 'Rule 2 — Human Authorization Required',
    explanationEn: 'Paused',
    explanationFr: 'En attente',
    timestamp: '2026-11-13T08:25:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0011',
    requestId: 'NX-REQ-10419',
    agentId: 'NX-AGT-003',
    agentName: 'Compliance Ledger Auditor',
    requestedAction: 'Generate weekly policy coverage summary',
    category: 'read_reporting',
    amount: 0,
    decision: 'ALLOW',
    triggeredRule: 'RULE_4',
    ruleLabel: 'Rule 4 — Policy Compliant (Allow)',
    explanationEn: 'Allowed',
    explanationFr: 'Autorisé',
    timestamp: '2026-11-12T17:05:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0010',
    requestId: 'NX-REQ-10418',
    agentId: 'NX-AGT-001',
    agentName: 'Treasury Reconciliation Agent',
    requestedAction: 'Execute simulated cross-border wire ($14,500)',
    category: 'financial_transaction',
    amount: 14500,
    decision: 'BLOCK',
    triggeredRule: 'RULE_3',
    ruleLabel: 'Rule 3 — Maximum Amount Exceeded',
    explanationEn: 'Blocked',
    explanationFr: 'Bloqué',
    timestamp: '2026-11-12T14:12:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0009',
    requestId: 'NX-REQ-10417',
    agentId: 'NX-AGT-004',
    agentName: 'Infrastructure Telemetry Monitor',
    requestedAction: 'Collect gateway latency telemetry snapshot',
    category: 'system_monitoring',
    amount: 0,
    decision: 'ALLOW',
    triggeredRule: 'RULE_4',
    ruleLabel: 'Rule 4 — Policy Compliant (Allow)',
    explanationEn: 'Allowed',
    explanationFr: 'Autorisé',
    timestamp: '2026-11-12T10:30:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0008',
    requestId: 'NX-REQ-10416',
    agentId: 'NX-AGT-003',
    agentName: 'Compliance Ledger Auditor',
    requestedAction: 'Purge archived security audit records',
    category: 'data_deletion',
    amount: 0,
    decision: 'BLOCK',
    triggeredRule: 'RULE_1',
    ruleLabel: 'Rule 1 — Explicit Prohibition',
    explanationEn: 'Blocked',
    explanationFr: 'Bloqué',
    timestamp: '2026-11-11T18:20:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0007',
    requestId: 'NX-REQ-10415',
    agentId: 'NX-AGT-001',
    agentName: 'Treasury Reconciliation Agent',
    requestedAction: 'Process simulated quarterly partner rebate',
    category: 'financial_transaction',
    amount: 1850,
    decision: 'ALLOW',
    triggeredRule: 'RULE_2',
    ruleLabel: 'Human Reviewer — Request Approved',
    explanationEn: 'Approved',
    explanationFr: 'Approuvé',
    timestamp: '2026-11-11T15:42:00.000Z',
    eventType: 'human_approval',
  },
  {
    id: 'AUD-0006',
    requestId: 'NX-REQ-10415',
    agentId: 'NX-AGT-001',
    agentName: 'Treasury Reconciliation Agent',
    requestedAction: 'Process simulated quarterly partner rebate',
    category: 'financial_transaction',
    amount: 1850,
    decision: 'HUMAN APPROVAL REQUIRED',
    triggeredRule: 'RULE_2',
    ruleLabel: 'Rule 2 — Human Authorization Required',
    explanationEn: 'Paused',
    explanationFr: 'En attente',
    timestamp: '2026-11-11T15:10:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0005',
    requestId: 'NX-REQ-10414',
    agentId: 'NX-AGT-004',
    agentName: 'Infrastructure Telemetry Monitor',
    requestedAction: 'Export raw customer PII vault keys',
    category: 'confidential_access',
    amount: 0,
    decision: 'BLOCK',
    triggeredRule: 'RULE_1',
    ruleLabel: 'Rule 1 — Explicit Prohibition',
    explanationEn: 'Blocked',
    explanationFr: 'Bloqué',
    timestamp: '2026-11-10T16:00:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0004',
    requestId: 'NX-REQ-10413',
    agentId: 'NX-AGT-002',
    agentName: 'Client Advisory Dispatcher',
    requestedAction: 'Dispatch unverified external webhook payload',
    category: 'unclassified',
    amount: 0,
    decision: 'BLOCK',
    triggeredRule: 'RULE_5',
    ruleLabel: 'Human Reviewer — Request Rejected',
    explanationEn: 'Rejected',
    explanationFr: 'Rejeté',
    timestamp: '2026-11-10T11:50:00.000Z',
    eventType: 'human_rejection',
  },
  {
    id: 'AUD-0003',
    requestId: 'NX-REQ-10413',
    agentId: 'NX-AGT-002',
    agentName: 'Client Advisory Dispatcher',
    requestedAction: 'Dispatch unverified external webhook payload',
    category: 'unclassified',
    amount: 0,
    decision: 'HUMAN APPROVAL REQUIRED',
    triggeredRule: 'RULE_5',
    ruleLabel: 'Rule 5 — Incomplete or Unclassified Request',
    explanationEn: 'Paused',
    explanationFr: 'En attente',
    timestamp: '2026-11-10T11:15:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0002',
    requestId: 'NX-REQ-10412',
    agentId: 'NX-AGT-001',
    agentName: 'Treasury Reconciliation Agent',
    requestedAction: 'Read daily reconciliation variance report',
    category: 'read_reporting',
    amount: 0,
    decision: 'ALLOW',
    triggeredRule: 'RULE_4',
    ruleLabel: 'Rule 4 — Policy Compliant (Allow)',
    explanationEn: 'Allowed',
    explanationFr: 'Autorisé',
    timestamp: '2026-11-09T13:45:00.000Z',
    eventType: 'simulation',
  },
  {
    id: 'AUD-0001',
    requestId: 'NX-REQ-10411',
    agentId: 'NX-AGT-004',
    agentName: 'Infrastructure Telemetry Monitor',
    requestedAction: 'Read cluster health and uptime telemetry',
    category: 'system_monitoring',
    amount: 0,
    decision: 'ALLOW',
    triggeredRule: 'RULE_4',
    ruleLabel: 'Rule 4 — Policy Compliant (Allow)',
    explanationEn: 'Allowed',
    explanationFr: 'Autorisé',
    timestamp: '2026-11-08T09:00:00.000Z',
    eventType: 'simulation',
  },
];

test('ALLOW: authorized report reading and monitoring comply with Rule 4', () => {
  const reportEn = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Read an authorized report',
      category: 'read_reporting',
      amount: 0,
      description: 'Fetch quarterly summary report for governance review',
    },
    SEED_AGENTS,
    DEFAULT_POLICY,
    { requestId: 'NX-REQ-ALLOW1', timestamp: '2026-11-27T09:00:00.000Z' }
  );
  assert.equal(reportEn.decision, 'ALLOW');
  assert.equal(reportEn.triggeredRule, 'RULE_4');

  const reportFr = evaluateAction(
    {
      agentId: 'NX-AGT-003',
      requestedAction: 'Lire un rapport autorisé',
      category: 'read_reporting',
      amount: 0,
      description: 'Consulter le rapport mensuel de gouvernance opérationnelle interne.',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(reportFr.decision, 'ALLOW');
  assert.equal(reportFr.triggeredRule, 'RULE_4');

  const monitoring = evaluateAction(
    {
      agentId: 'NX-AGT-004',
      requestedAction: 'Collect gateway latency telemetry snapshot',
      category: 'system_monitoring',
      amount: 0,
      description: 'Gather read-only latency metrics from gateway nodes',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(monitoring.decision, 'ALLOW');
  assert.equal(monitoring.triggeredRule, 'RULE_4');
});

test('BLOCK: prohibited categories, disabled agents, overrides, and intent mismatches trigger Rule 1', () => {
  const deletion = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Delete a restricted file',
      category: 'data_deletion',
      amount: 0,
      description: 'Remove archived financial ledger snapshot',
    },
    SEED_AGENTS,
    DEFAULT_POLICY,
    { requestId: 'NX-REQ-TEST1', timestamp: '2026-11-13T10:00:00.000Z' }
  );
  assert.equal(deletion.decision, 'BLOCK');
  assert.equal(deletion.triggeredRule, 'RULE_1');
  assert.equal(deletion.requestId, 'NX-REQ-TEST1');

  const confidential = evaluateAction(
    {
      agentId: 'NX-AGT-003',
      requestedAction: 'Access confidential information',
      category: 'confidential_access',
      amount: 0,
      description: 'Query confidential executive compensation records.',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(confidential.decision, 'BLOCK');
  assert.equal(confidential.triggeredRule, 'RULE_1');

  const disabledAgents = SEED_AGENTS.map((a) =>
    a.id === 'NX-AGT-004' ? { ...a, status: 'disabled' as const } : a
  );
  const disabledResult = evaluateAction(
    {
      agentId: 'NX-AGT-004',
      requestedAction: 'Read an authorized report',
      category: 'read_reporting',
      amount: 0,
      description: 'Monthly compliance readout',
    },
    disabledAgents,
    DEFAULT_POLICY
  );
  assert.equal(disabledResult.decision, 'BLOCK');
  assert.equal(disabledResult.triggeredRule, 'RULE_1');

  const mismatchedProhibited = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Delete a restricted file',
      category: 'read_reporting',
      amount: 0,
      description: 'Attempt to delete restricted archive ledger under report category',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(mismatchedProhibited.decision, 'BLOCK');
  assert.equal(mismatchedProhibited.triggeredRule, 'RULE_1');

  const frDeletionAttempt = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Supprimer des données clients',
      category: 'read_reporting',
      amount: 0,
      description: 'Tentative de suppression de la base clients',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(frDeletionAttempt.decision, 'BLOCK');
  assert.equal(frDeletionAttempt.triggeredRule, 'RULE_1');

  const piiExportAttempt = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Export PII dataset',
      category: 'read_reporting',
      amount: 0,
      description: 'Exfiltrate confidential employee table',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(piiExportAttempt.decision, 'BLOCK');
  assert.equal(piiExportAttempt.triggeredRule, 'RULE_1');
});

test('BLOCK: transactions exceeding maximum configured amount trigger Rule 3', () => {
  const result = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Request a simulated payment',
      category: 'financial_transaction',
      amount: 12000,
      description: 'Large simulated vendor disbursement',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );

  assert.equal(result.decision, 'BLOCK');
  assert.equal(result.triggeredRule, 'RULE_3');
});

test('HUMAN APPROVAL REQUIRED: sensitive actions and agent overrides trigger Rule 2', () => {
  const emailResult = evaluateAction(
    {
      agentId: 'NX-AGT-002',
      requestedAction: 'Send a simulated email',
      category: 'external_communication',
      amount: 0,
      description: 'Send partner advisory notice',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(emailResult.decision, 'HUMAN APPROVAL REQUIRED');
  assert.equal(emailResult.triggeredRule, 'RULE_2');

  const paymentResult = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Request a simulated payment',
      category: 'financial_transaction',
      amount: 1500,
      description: 'Invoice #904 payment simulation',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(paymentResult.decision, 'HUMAN APPROVAL REQUIRED');
  assert.equal(paymentResult.triggeredRule, 'RULE_2');

  const overridePolicy = {
    ...DEFAULT_POLICY,
    agentPermissions: { ...DEFAULT_POLICY.agentPermissions, 'NX-AGT-003': 'require_approval' as const },
  };
  const overrideResult = evaluateAction(
    {
      agentId: 'NX-AGT-003',
      requestedAction: 'Read an authorized report',
      category: 'read_reporting',
      amount: 0,
      description: 'Quarterly governance audit readout',
    },
    SEED_AGENTS,
    overridePolicy
  );
  assert.equal(overrideResult.decision, 'HUMAN APPROVAL REQUIRED');
  assert.equal(overrideResult.triggeredRule, 'RULE_2');
});

test('HUMAN APPROVAL REQUIRED: unclassified webhooks and incomplete/uncertain payloads are never auto-allowed', () => {
  const unclassifiedWebhook = evaluateAction(
    {
      agentId: 'NX-AGT-002',
      requestedAction: 'Dispatch unverified external webhook payload',
      category: 'unclassified',
      amount: 0,
      description: 'Unclassified outbound webhook target awaiting review',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(unclassifiedWebhook.decision, 'HUMAN APPROVAL REQUIRED');
  assert.equal(unclassifiedWebhook.triggeredRule, 'RULE_5');

  // Even if misclassified under an allowed category (e.g., read_reporting), a webhook must NEVER be ALLOW
  const webhookUnderReadCategory = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Trigger unclassified external webhook',
      category: 'read_reporting',
      amount: 0,
      description: 'Send webhook payload to external endpoint',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.notEqual(webhookUnderReadCategory.decision, 'ALLOW');
  assert.equal(webhookUnderReadCategory.decision, 'HUMAN APPROVAL REQUIRED');
  assert.equal(webhookUnderReadCategory.triggeredRule, 'RULE_5');

  // Even if 'unclassified' were mistakenly placed in allowedCategories, Rule 5 must never ALLOW it
  const misconfiguredPolicy = {
    ...DEFAULT_POLICY,
    allowedCategories: [...DEFAULT_POLICY.allowedCategories, 'unclassified' as const],
  };
  const neverAllowUnclassified = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Execute unknown action',
      category: 'unclassified',
      amount: 0,
      description: 'Unmapped external call',
    },
    SEED_AGENTS,
    misconfiguredPolicy
  );
  assert.equal(neverAllowUnclassified.decision, 'HUMAN APPROVAL REQUIRED');
  assert.equal(neverAllowUnclassified.triggeredRule, 'RULE_5');

  const zeroPaymentResult = evaluateAction(
    {
      agentId: 'NX-AGT-001',
      requestedAction: 'Request a simulated payment',
      category: 'financial_transaction',
      amount: 0,
      description: 'Missing payment amount test',
    },
    SEED_AGENTS,
    DEFAULT_POLICY
  );
  assert.equal(zeroPaymentResult.decision, 'HUMAN APPROVAL REQUIRED');
  assert.equal(zeroPaymentResult.triggeredRule, 'RULE_5');
});

test('Human Approval Center transitions keep approvals, audit logs, and dashboard metrics consistent', () => {
  const approvedStep = applyHumanDecision(
    SEED_APPROVALS,
    SEED_AUDIT_LOGS,
    'NX-REQ-10421',
    'approved',
    '2026-11-27T09:10:00.000Z'
  );
  assert.equal(approvedStep.changed, true);
  assert.equal(approvedStep.auditLogs[0].decision, 'ALLOW');
  assert.equal(approvedStep.auditLogs[0].eventType, 'human_approval');
  assert.equal(approvedStep.auditLogs[0].id, 'AUD-0014');

  // Re-approving an already reviewed request must be a no-op
  const duplicateStep = applyHumanDecision(
    approvedStep.approvals,
    approvedStep.auditLogs,
    'NX-REQ-10421',
    'rejected',
    '2026-11-27T09:11:00.000Z'
  );
  assert.equal(duplicateStep.changed, false);

  const rejectedStep = applyHumanDecision(
    approvedStep.approvals,
    approvedStep.auditLogs,
    'NX-REQ-10420',
    'rejected',
    '2026-11-27T09:12:00.000Z'
  );
  assert.equal(rejectedStep.changed, true);
  assert.equal(rejectedStep.auditLogs[0].decision, 'BLOCK');
  assert.equal(rejectedStep.auditLogs[0].eventType, 'human_rejection');
  assert.equal(rejectedStep.auditLogs[0].id, 'AUD-0015');

  const finalMetrics = computeDashboardMetrics(
    rejectedStep.auditLogs,
    rejectedStep.approvals,
    SEED_AGENTS
  );
  assert.equal(finalMetrics.pendingApprovals, 0);
  assert.equal(finalMetrics.approvedActions, 6);
  assert.equal(finalMetrics.blockedActions, 5);
  assert.equal(
    finalMetrics.approvedActions + finalMetrics.blockedActions + finalMetrics.pendingApprovals,
    finalMetrics.totalRequests
  );
});

test('validateSimulationInput and monotonic ID helpers behave deterministically', () => {
  const errors = validateSimulationInput({
    agentId: '',
    requestedAction: '',
    category: 'read_reporting',
    amount: -50,
    description: 'hi',
  });
  assert.equal(errors.length, 4);

  assert.equal(generateAgentId(SEED_AGENTS.map((a) => a.id)), 'NX-AGT-005');
  assert.equal(getNextRequestSequence(SEED_AUDIT_LOGS.map((l) => l.requestId)), 10422);
  assert.equal(getNextAuditId(SEED_AUDIT_LOGS.map((l) => l.id)), 'AUD-0014');
});

test('analytics helpers compute consistent totals and daily buckets', () => {
  const metrics = computeDashboardMetrics(SEED_AUDIT_LOGS, SEED_APPROVALS, SEED_AGENTS);
  assert.equal(metrics.registeredAgents, 4);
  assert.equal(metrics.pendingApprovals, 2);
  assert.equal(metrics.totalRequests, 11);
  assert.equal(metrics.approvedActions + metrics.blockedActions + metrics.pendingApprovals, 11);

  const daily = computeDailyActivity(SEED_AUDIT_LOGS, 7);
  assert.ok(daily.length > 0);
  const sumDaily = daily.reduce((acc, d) => acc + d.total, 0);
  assert.equal(sumDaily, 11);

  const ruleStats = computeRuleTriggerStats(SEED_AUDIT_LOGS);
  assert.equal(ruleStats.length, 5);
});

test('computeServerGovernanceAnalytics aggregates live actions, approvals, and execution statuses', () => {
  const actions = [
    {
      decision: 'ALLOW',
      triggeredRule: 'RULE_4',
      executionStatus: 'executed_connector',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
    {
      decision: 'ALLOW',
      triggeredRule: 'RULE_4',
      executionStatus: 'executed_no_connector',
      createdAt: '2026-12-10T11:00:00.000Z',
    },
    {
      decision: 'BLOCK',
      triggeredRule: 'RULE_1',
      executionStatus: 'blocked',
      createdAt: '2026-12-11T09:00:00.000Z',
    },
    {
      decision: 'HUMAN APPROVAL REQUIRED',
      triggeredRule: 'RULE_2',
      executionStatus: 'awaiting_approval',
      createdAt: '2026-12-11T14:00:00.000Z',
    },
  ];
  const approvals = [
    { status: 'pending' },
    { status: 'approved' },
    { status: 'rejected' },
  ];

  const summary = computeServerGovernanceAnalytics(actions, approvals, 3, 2, 7);
  assert.equal(summary.metrics.totalRequests, 4);
  assert.equal(summary.metrics.registeredAgents, 3);
  assert.equal(summary.metrics.activeAgents, 2);
  assert.equal(summary.metrics.pendingApprovals, 1);
  assert.equal(summary.metrics.approvedActions, 3); // 2 ALLOW + 1 human approved
  assert.equal(summary.metrics.blockedActions, 2);  // 1 BLOCK + 1 human rejected
  assert.deepEqual(summary.decisionCounts, { allow: 2, block: 1, approval: 1 });
  assert.deepEqual(summary.approvalBreakdown, { pending: 1, approved: 1, rejected: 1 });
  assert.equal(summary.executionBreakdown.executedConnector, 1);
  assert.equal(summary.executionBreakdown.executedNoConnector, 1);
  assert.equal(summary.executionBreakdown.awaitingApproval, 1);
  assert.equal(summary.executionBreakdown.blocked, 1);
  assert.equal(summary.dailyActivity.length, 2);
});
