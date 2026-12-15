import {
  AuditLogEntry,
  DemoAgent,
  HumanApprovalRequest,
  RuleId,
} from '../types/nexus';

export interface DashboardMetrics {
  totalRequests: number;
  approvedActions: number;
  blockedActions: number;
  pendingApprovals: number;
  registeredAgents: number;
  activeAgents: number;
}

export interface DailyActivityPoint {
  dateKey: string;
  label: string;
  allow: number;
  block: number;
  approval: number;
  total: number;
}

export interface PolicyTriggerStat {
  ruleId: RuleId;
  count: number;
  percentage: number;
}

export function computeDashboardMetrics(
  auditLogs: AuditLogEntry[],
  approvals: HumanApprovalRequest[],
  agents: DemoAgent[]
): DashboardMetrics {
  const simulationEvents = auditLogs.filter((l) => l.eventType === 'simulation');
  const approvedFromSim = simulationEvents.filter((l) => l.decision === 'ALLOW').length;
  const approvedFromHuman = auditLogs.filter((l) => l.eventType === 'human_approval').length;
  const blockedFromSim = simulationEvents.filter((l) => l.decision === 'BLOCK').length;
  const rejectedFromHuman = auditLogs.filter((l) => l.eventType === 'human_rejection').length;

  return {
    totalRequests: simulationEvents.length,
    approvedActions: approvedFromSim + approvedFromHuman,
    blockedActions: blockedFromSim + rejectedFromHuman,
    pendingApprovals: approvals.filter((a) => a.status === 'pending').length,
    registeredAgents: agents.length,
    activeAgents: agents.filter((a) => a.status === 'enabled').length,
  };
}

export function computeDailyActivity(
  auditLogs: AuditLogEntry[],
  days = 7
): DailyActivityPoint[] {
  const simulationLogs = auditLogs.filter((l) => l.eventType === 'simulation');
  const grouped = new Map<string, { allow: number; block: number; approval: number }>();

  for (const log of simulationLogs) {
    const dateKey = log.timestamp.slice(0, 10);
    const bucket = grouped.get(dateKey) ?? { allow: 0, block: 0, approval: 0 };
    if (log.decision === 'ALLOW') bucket.allow += 1;
    else if (log.decision === 'BLOCK') bucket.block += 1;
    else bucket.approval += 1;
    grouped.set(dateKey, bucket);
  }

  const sortedKeys = Array.from(grouped.keys()).sort();
  const recentKeys = sortedKeys.slice(-days);

  return recentKeys.map((dateKey) => {
    const bucket = grouped.get(dateKey)!;
    const [, month, day] = dateKey.split('-');
    return {
      dateKey,
      label: `${month}/${day}`,
      allow: bucket.allow,
      block: bucket.block,
      approval: bucket.approval,
      total: bucket.allow + bucket.block + bucket.approval,
    };
  });
}

export function computeRuleTriggerStats(auditLogs: AuditLogEntry[]): PolicyTriggerStat[] {
  const simulationLogs = auditLogs.filter((l) => l.eventType === 'simulation');
  const rules: RuleId[] = ['RULE_1', 'RULE_2', 'RULE_3', 'RULE_4', 'RULE_5'];
  const counts = new Map<RuleId, number>();
  for (const r of rules) counts.set(r, 0);

  for (const log of simulationLogs) {
    counts.set(log.triggeredRule, (counts.get(log.triggeredRule) ?? 0) + 1);
  }

  const total = simulationLogs.length || 1;
  return rules
    .map((ruleId) => {
      const count = counts.get(ruleId) ?? 0;
      return {
        ruleId,
        count,
        percentage: Math.round((count / total) * 100),
      };
    })
    .sort((a, b) => b.count - a.count);
}

export interface ExecutionStatusBreakdown {
  executedConnector: number;
  executedNoConnector: number;
  awaitingApproval: number;
  blocked: number;
  executionFailed: number;
  rejected: number;
}

export interface ServerAnalyticsSummary {
  metrics: DashboardMetrics;
  dailyActivity: DailyActivityPoint[];
  ruleStats: PolicyTriggerStat[];
  decisionCounts: { allow: number; block: number; approval: number };
  approvalBreakdown: { pending: number; approved: number; rejected: number };
  executionBreakdown: ExecutionStatusBreakdown;
}

export interface AnalyticsActionInput {
  decision: string;
  triggeredRule: string;
  executionStatus: string;
  createdAt: string;
}

export interface AnalyticsApprovalInput {
  status: string;
}

export function computeServerGovernanceAnalytics(
  actions: AnalyticsActionInput[],
  approvals: AnalyticsApprovalInput[],
  registeredAgentsCount: number,
  activeAgentsCount: number,
  days = 7
): ServerAnalyticsSummary {
  let allow = 0;
  let block = 0;
  let approval = 0;
  let approvedFinal = 0;
  let blockedFinal = 0;

  const executionBreakdown: ExecutionStatusBreakdown = {
    executedConnector: 0,
    executedNoConnector: 0,
    awaitingApproval: 0,
    blocked: 0,
    executionFailed: 0,
    rejected: 0,
  };

  const rules: RuleId[] = ['RULE_1', 'RULE_2', 'RULE_3', 'RULE_4', 'RULE_5'];
  const ruleCounts = new Map<RuleId, number>();
  for (const r of rules) ruleCounts.set(r, 0);

  const dailyBuckets = new Map<string, { allow: number; block: number; approval: number }>();

  for (const act of actions) {
    const decisionUpper = String(act.decision || '').toUpperCase();
    const dateKey = String(act.createdAt || '').slice(0, 10);
    const bucket = dateKey
      ? dailyBuckets.get(dateKey) ?? { allow: 0, block: 0, approval: 0 }
      : null;

    if (decisionUpper === 'ALLOW') {
      allow += 1;
      approvedFinal += 1;
      if (bucket) bucket.allow += 1;
    } else if (decisionUpper === 'BLOCK') {
      block += 1;
      blockedFinal += 1;
      if (bucket) bucket.block += 1;
    } else {
      approval += 1;
      if (bucket) bucket.approval += 1;
    }

    if (dateKey && bucket) {
      dailyBuckets.set(dateKey, bucket);
    }

    const rule = rules.includes(act.triggeredRule as RuleId)
      ? (act.triggeredRule as RuleId)
      : 'RULE_4';
    ruleCounts.set(rule, (ruleCounts.get(rule) ?? 0) + 1);

    switch (act.executionStatus) {
      case 'executed_connector':
        executionBreakdown.executedConnector += 1;
        break;
      case 'executed_no_connector':
        executionBreakdown.executedNoConnector += 1;
        break;
      case 'awaiting_approval':
        executionBreakdown.awaitingApproval += 1;
        break;
      case 'blocked':
        executionBreakdown.blocked += 1;
        break;
      case 'execution_failed':
        executionBreakdown.executionFailed += 1;
        break;
      case 'rejected':
        executionBreakdown.rejected += 1;
        break;
      default:
        break;
    }
  }

  let pendingCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  for (const app of approvals) {
    if (app.status === 'pending') pendingCount += 1;
    else if (app.status === 'approved') approvedCount += 1;
    else if (app.status === 'rejected') rejectedCount += 1;
  }

  const dailyActivity: DailyActivityPoint[] = Array.from(dailyBuckets.keys())
    .sort()
    .slice(-days)
    .map((dateKey) => {
      const bucket = dailyBuckets.get(dateKey)!;
      const parts = dateKey.split('-');
      const label = parts.length === 3 ? `${parts[1]}/${parts[2]}` : dateKey;
      return {
        dateKey,
        label,
        allow: bucket.allow,
        block: bucket.block,
        approval: bucket.approval,
        total: bucket.allow + bucket.block + bucket.approval,
      };
    });

  const totalActions = actions.length || 1;
  const ruleStats: PolicyTriggerStat[] = rules
    .map((ruleId) => {
      const count = ruleCounts.get(ruleId) ?? 0;
      return {
        ruleId,
        count,
        percentage: Math.round((count / totalActions) * 100),
      };
    })
    .sort((a, b) => b.count - a.count);

  return {
    metrics: {
      totalRequests: actions.length,
      approvedActions: approvedFinal + approvedCount,
      blockedActions: blockedFinal + rejectedCount,
      pendingApprovals: pendingCount,
      registeredAgents: registeredAgentsCount,
      activeAgents: activeAgentsCount,
    },
    dailyActivity,
    ruleStats,
    decisionCounts: { allow, block, approval },
    approvalBreakdown: {
      pending: pendingCount,
      approved: approvedCount,
      rejected: rejectedCount,
    },
    executionBreakdown,
  };
}
