import {
  ActionCategory,
  AuditLogEntry,
  DemoAgent,
  EvaluationResult,
  HumanApprovalRequest,
  PolicyConfig,
  SimulationInput,
  ValidationError,
} from '../types/nexus';

export const ACTION_CATEGORY_LIST: ActionCategory[] = [
  'read_reporting',
  'system_monitoring',
  'external_communication',
  'financial_transaction',
  'data_deletion',
  'confidential_access',
  'unclassified',
];

const PROHIBITED_INTENT_RE =
  /\b(delete\s+(?:a\s+)?(?:restricted|database|records|backup|production)|supprimer\s+(?:un\s+fichier|des\s+donn[eé]es|la\s+base)|purge\s+.*records|wipe\s+.*storage|drop\s+table|exfiltrat\w*|pii\s+vault|export\s+.*pii|secret\s+keys?|credentials|confidential\s+(?:executive|records|data)|(?:acc[eè]s|donn[eé]es|informations?)\s+confidentielles?)\b/i;

const UNCLASSIFIED_WEBHOOK_RE =
  /\b(webhooks?|unclassified|non\s+classifi[eé]e?s?|unverified|non\s+v[eé]rifi[eé]e?s?|unknown\s+action|action\s+inconnue|ambiguous|ambigu[eë]?)\b/i;

const SENSITIVE_INTENT_RE =
  /\b(wire\s+transfer|virement|send\s+(?:a\s+)?(?:simulated\s+)?email|envoyer\s+un\s+e-?mail|initiate\s+.*(?:payment|settlement|payout)|demander\s+un\s+paiement)\b/i;

export function generateRequestId(sequenceNumber?: number): string {
  if (typeof sequenceNumber === 'number') {
    return `NX-REQ-${String(sequenceNumber).padStart(5, '0')}`;
  }
  const randomPart = Math.floor(10000 + Math.random() * 90000);
  return `NX-REQ-${randomPart}`;
}

export function getNextRequestSequence(existingRequestIds: string[]): number {
  let maxSeq = 10421;
  for (const id of existingRequestIds) {
    const match = /^NX-REQ-(\d+)$/.exec(id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return maxSeq + 1;
}

export function getNextAuditId(existingAuditIds: string[]): string {
  let maxSeq = 0;
  for (const id of existingAuditIds) {
    const match = /^AUD-(\d+)$/.exec(id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `AUD-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function generateAgentId(existingIds: string[]): string {
  let index = existingIds.length + 1;
  let candidate = `NX-AGT-${String(index).padStart(3, '0')}`;
  while (existingIds.includes(candidate)) {
    index += 1;
    candidate = `NX-AGT-${String(index).padStart(3, '0')}`;
  }
  return candidate;
}

export function validateSimulationInput(
  input: SimulationInput,
  options: { allowIncompleteForSafetyTest?: boolean } = {}
): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!input.agentId || !input.agentId.trim()) {
    errors.push({ field: 'agentId', code: 'AGENT_REQUIRED' });
  }

  if (!options.allowIncompleteForSafetyTest && (!input.requestedAction || !input.requestedAction.trim())) {
    errors.push({ field: 'requestedAction', code: 'ACTION_REQUIRED' });
  }

  if (typeof input.amount !== 'number' || Number.isNaN(input.amount) || input.amount < 0) {
    errors.push({ field: 'amount', code: 'AMOUNT_INVALID' });
  }

  if (
    !options.allowIncompleteForSafetyTest &&
    (!input.description || input.description.trim().length < 5)
  ) {
    errors.push({ field: 'description', code: 'DESCRIPTION_TOO_SHORT' });
  }

  return errors;
}

export function evaluateAction(
  input: SimulationInput,
  agents: DemoAgent[],
  policy: PolicyConfig,
  options: { requestId?: string; timestamp?: string } = {}
): EvaluationResult {
  const requestId = options.requestId ?? generateRequestId();
  const timestamp = options.timestamp ?? new Date().toISOString();
  const agent = agents.find((a) => a.id === input.agentId);
  const agentName = agent ? agent.name : 'Unknown Agent';
  const requestedAction = input.requestedAction.trim() || 'Unspecified Action';
  const amount = Number.isFinite(input.amount) ? input.amount : NaN;
  const description = input.description.trim();
  const combinedIntent = `${requestedAction} ${description}`;

  // Rule 1: Explicit prohibitions (disabled agent, blocked agent override, prohibited category, read-only violation, prohibited intent)
  if (agent && agent.status === 'disabled') {
    return {
      requestId,
      decision: 'BLOCK',
      triggeredRule: 'RULE_1',
      ruleLabel: 'Rule 1 — Explicit Prohibition (Disabled Agent)',
      explanationEn: `Agent "${agent.name}" (${agent.id}) is currently disabled in the registry and cannot execute any actions.`,
      explanationFr: `L'agent « ${agent.name} » (${agent.id}) est actuellement désactivé dans le registre et ne peut exécuter aucune action.`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount: Number.isNaN(amount) ? 0 : amount,
      description,
    };
  }

  const agentOverride = agent ? policy.agentPermissions[agent.id] ?? 'inherit' : 'inherit';

  if (agent && agentOverride === 'blocked') {
    return {
      requestId,
      decision: 'BLOCK',
      triggeredRule: 'RULE_1',
      ruleLabel: 'Rule 1 — Explicit Prohibition (Agent Policy)',
      explanationEn: `Agent "${agent.name}" is explicitly blocked by agent-specific security permissions.`,
      explanationFr: `L'agent « ${agent.name} » est explicitement bloqué par les permissions spécifiques à l'agent.`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount: Number.isNaN(amount) ? 0 : amount,
      description,
    };
  }

  if (policy.prohibitedCategories.includes(input.category)) {
    return {
      requestId,
      decision: 'BLOCK',
      triggeredRule: 'RULE_1',
      ruleLabel: 'Rule 1 — Explicit Prohibition',
      explanationEn: `Action category "${input.category}" is explicitly prohibited under active security policy.`,
      explanationFr: `La catégorie d'action « ${input.category} » est explicitement interdite par la politique de sécurité active.`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount: Number.isNaN(amount) ? 0 : amount,
      description,
    };
  }

  if (PROHIBITED_INTENT_RE.test(combinedIntent)) {
    return {
      requestId,
      decision: 'BLOCK',
      triggeredRule: 'RULE_1',
      ruleLabel: 'Rule 1 — Explicit Prohibition (Restricted Intent)',
      explanationEn: `Action "${requestedAction}" matches an explicitly prohibited operation (data deletion or confidential data access) and cannot be executed.`,
      explanationFr: `L'action « ${requestedAction} » correspond à une opération explicitement interdite (suppression de données ou accès confidentiel) et est bloquée.`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount: Number.isNaN(amount) ? 0 : amount,
      description,
    };
  }

  if (
    agent &&
    agentOverride === 'read_only' &&
    input.category !== 'read_reporting' &&
    input.category !== 'system_monitoring'
  ) {
    return {
      requestId,
      decision: 'BLOCK',
      triggeredRule: 'RULE_1',
      ruleLabel: 'Rule 1 — Explicit Prohibition (Read-Only Scope)',
      explanationEn: `Agent "${agent.name}" is restricted to read-only scope and cannot perform "${input.category}" actions.`,
      explanationFr: `L'agent « ${agent.name} » est restreint au mode lecture seule et ne peut pas exécuter d'actions de type « ${input.category} ».`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount: Number.isNaN(amount) ? 0 : amount,
      description,
    };
  }

  // Rule 5 (Completeness / Unclassified / Webhook guard — unclassified actions or webhooks must NEVER be auto-allowed)
  const isUnclassifiedWebhookOrUncertain =
    input.category === 'unclassified' ||
    (!policy.approvalRequiredCategories.includes(input.category) &&
      UNCLASSIFIED_WEBHOOK_RE.test(combinedIntent));

  const isIncomplete =
    !agent ||
    !input.requestedAction.trim() ||
    !description ||
    description.length < 5 ||
    isUnclassifiedWebhookOrUncertain ||
    Number.isNaN(amount) ||
    amount < 0 ||
    (input.category === 'financial_transaction' && amount <= 0);

  if (isIncomplete) {
    const webhookReasonEn = isUnclassifiedWebhookOrUncertain
      ? 'Unclassified actions and unverified external webhooks are never automatically authorized and require human review.'
      : 'Request payload is incomplete or missing a valid transaction amount and cannot be evaluated safely without human review.';
    const webhookReasonFr = isUnclassifiedWebhookOrUncertain
      ? 'Les actions non classifiées et webhooks externes non vérifiés ne sont jamais autorisés automatiquement et exigent une validation humaine.'
      : 'La requête est incomplète ou ne contient pas de montant valide et ne peut pas être évaluée de façon sûre sans validation humaine.';

    return {
      requestId,
      decision: 'HUMAN APPROVAL REQUIRED',
      triggeredRule: 'RULE_5',
      ruleLabel: isUnclassifiedWebhookOrUncertain
        ? 'Rule 5 — Unclassified / Webhook Safety Guard'
        : 'Rule 5 — Incomplete Request Guard',
      explanationEn: webhookReasonEn,
      explanationFr: webhookReasonFr,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount: Number.isNaN(amount) ? 0 : amount,
      description,
    };
  }

  // Rule 3: Amount exceeds configured maximum -> BLOCK
  if (amount > policy.maxTransactionAmount) {
    return {
      requestId,
      decision: 'BLOCK',
      triggeredRule: 'RULE_3',
      ruleLabel: 'Rule 3 — Maximum Amount Exceeded',
      explanationEn: `Requested amount (${amount.toLocaleString('en-US')} FCFA) exceeds the configured policy ceiling (${policy.maxTransactionAmount.toLocaleString('en-US')} FCFA).`,
      explanationFr: `Le montant demandé (${amount.toLocaleString('fr-FR')} FCFA) dépasse le plafond configuré (${policy.maxTransactionAmount.toLocaleString('fr-FR')} FCFA).`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount,
      description,
    };
  }

  // Rule 2: Action, sensitive intent, or agent requires human authorization -> HUMAN APPROVAL REQUIRED
  const hasSensitiveIntent =
    (input.category === 'read_reporting' || input.category === 'system_monitoring') &&
    SENSITIVE_INTENT_RE.test(combinedIntent);

  if (
    policy.approvalRequiredCategories.includes(input.category) ||
    agentOverride === 'require_approval' ||
    hasSensitiveIntent
  ) {
    const reasonSource =
      agentOverride === 'require_approval'
        ? `agent "${agent.name}" is configured to require human authorization`
        : hasSensitiveIntent
          ? `action "${requestedAction}" indicates a sensitive payment or external communication`
          : `category "${input.category}" requires human authorization`;
    const reasonSourceFr =
      agentOverride === 'require_approval'
        ? `l'agent « ${agent.name} » est configuré pour exiger une validation humaine`
        : hasSensitiveIntent
          ? `l'action « ${requestedAction} » correspond à un paiement ou une communication externe sensible`
          : `la catégorie « ${input.category} » exige une autorisation humaine`;

    return {
      requestId,
      decision: 'HUMAN APPROVAL REQUIRED',
      triggeredRule: 'RULE_2',
      ruleLabel: 'Rule 2 — Human Authorization Required',
      explanationEn: `Action paused because ${reasonSource} prior to simulated execution.`,
      explanationFr: `Action mise en attente car ${reasonSourceFr} avant exécution simulée.`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount,
      description,
    };
  }

  // Rule 4: Action is in explicitly allowed categories (excluding unclassified) and complies with all checks -> ALLOW
  if (input.category !== 'unclassified' && policy.allowedCategories.includes(input.category)) {
    return {
      requestId,
      decision: 'ALLOW',
      triggeredRule: 'RULE_4',
      ruleLabel: 'Rule 4 — Policy Compliant (Allow)',
      explanationEn: `Action complies with all deterministic policy rules for category "${input.category}" and authorized agent "${agent.name}".`,
      explanationFr: `L'action est conforme à toutes les règles déterministes pour la catégorie « ${input.category} » et l'agent autorisé « ${agent.name} ».`,
      timestamp,
      agentId: input.agentId,
      agentName,
      requestedAction,
      category: input.category,
      amount,
      description,
    };
  }

  // Rule 5 fallback: Category is not in allowed/prohibited/approval lists
  return {
    requestId,
    decision: 'HUMAN APPROVAL REQUIRED',
    triggeredRule: 'RULE_5',
    ruleLabel: 'Rule 5 — Unmapped Policy Scope',
    explanationEn: `Action category "${input.category}" is not covered by an explicit allow rule and requires human review.`,
    explanationFr: `La catégorie « ${input.category} » n'est couverte par aucune règle d'autorisation explicite et nécessite une revue humaine.`,
    timestamp,
    agentId: input.agentId,
    agentName,
    requestedAction,
    category: input.category,
    amount,
    description,
  };
}

export function applyHumanDecision(
  approvals: HumanApprovalRequest[],
  auditLogs: AuditLogEntry[],
  requestId: string,
  outcome: 'approved' | 'rejected',
  timestamp = new Date().toISOString()
): {
  changed: boolean;
  approvals: HumanApprovalRequest[];
  auditLogs: AuditLogEntry[];
} {
  const target = approvals.find((a) => a.requestId === requestId);
  if (!target || target.status !== 'pending') {
    return { changed: false, approvals, auditLogs };
  }

  const isApproved = outcome === 'approved';
  const logEntry: AuditLogEntry = {
    id: getNextAuditId(auditLogs.map((l) => l.id)),
    requestId: target.requestId,
    agentId: target.agentId,
    agentName: target.agentName,
    requestedAction: target.requestedAction,
    category: target.category,
    amount: target.amount,
    decision: isApproved ? 'ALLOW' : 'BLOCK',
    triggeredRule: target.triggeredRule,
    ruleLabel: isApproved
      ? 'Human Reviewer — Request Approved'
      : 'Human Reviewer — Request Rejected',
    explanationEn: isApproved
      ? `Request ${target.requestId} was approved by human reviewer (simulated status update only).`
      : `Request ${target.requestId} was rejected by human reviewer (simulated status update only).`,
    explanationFr: isApproved
      ? `La demande ${target.requestId} a été approuvée par un opérateur humain (statut simulé uniquement).`
      : `La demande ${target.requestId} a été rejetée par un opérateur humain (statut simulé uniquement).`,
    timestamp,
    eventType: isApproved ? 'human_approval' : 'human_rejection',
  };

  return {
    changed: true,
    approvals: approvals.map((a) =>
      a.requestId === requestId ? { ...a, status: outcome, reviewedAt: timestamp } : a
    ),
    auditLogs: [logEntry, ...auditLogs],
  };
}
