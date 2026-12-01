export type PageId =
  | 'landing'
  | 'dashboard'
  | 'subscriptions'
  | 'billing'
  | 'agents'
  | 'policies'
  | 'simulator'
  | 'approvals'
  | 'audit'
  | 'analytics'
  | 'settings'
  | 'documentation'
  | 'about'
  | 'account';

export type WorkspaceMode = 'demo' | 'account';

export type UserRole = 'client' | 'admin';

export type UserStatus = 'active' | 'suspended';

export interface UserPermissions {
  canManageAgents: boolean;
  canEditPolicies: boolean;
  canSimulate: boolean;
  canReviewApprovals: boolean;
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  organization: string;
  role: UserRole;
  permissions: UserPermissions;
  status: UserStatus;
  emailVerified: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ActiveSessionInfo {
  id: string;
  deviceLabel: string;
  ipHint?: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AdminUserSummary extends AuthUser {
  agentsCount: number;
  auditLogsCount: number;
  activeSessionsCount: number;
}

export interface AdminAuditEntry {
  logId: string;
  userId: string;
  userFullName: string;
  userEmail: string;
  requestId: string;
  agentName: string;
  requestedAction: string;
  decision: DecisionType;
  triggeredRule: RuleId;
  timestamp: string;
}

export interface AdminStatusInfo {
  hasAdmin: boolean;
  requiresSecret: boolean;
}

export type Language = 'en' | 'fr';

export type ThemeMode = 'dark' | 'light';

export type DecisionType = 'ALLOW' | 'BLOCK' | 'HUMAN APPROVAL REQUIRED';

export type RuleId = 'RULE_1' | 'RULE_2' | 'RULE_3' | 'RULE_4' | 'RULE_5';

export type ActionCategory =
  | 'read_reporting'
  | 'system_monitoring'
  | 'external_communication'
  | 'financial_transaction'
  | 'data_deletion'
  | 'confidential_access'
  | 'unclassified';

export type AgentCategory =
  | 'Finance'
  | 'Operations'
  | 'Customer Support'
  | 'Security & Compliance'
  | 'Analytics';

export type AgentStatus = 'enabled' | 'disabled';

export type AgentPermissionOverride =
  | 'inherit'
  | 'require_approval'
  | 'read_only'
  | 'blocked';

export interface DemoAgent {
  id: string;
  name: string;
  purpose: string;
  category: AgentCategory;
  status: AgentStatus;
  createdAt: string;
}

export interface PolicyConfig {
  maxTransactionAmount: number;
  prohibitedCategories: ActionCategory[];
  approvalRequiredCategories: ActionCategory[];
  allowedCategories: ActionCategory[];
  agentPermissions: Record<string, AgentPermissionOverride>;
}

export interface SimulationInput {
  agentId: string;
  requestedAction: string;
  category: ActionCategory;
  amount: number;
  description: string;
}

export interface ValidationError {
  field: 'agentId' | 'requestedAction' | 'category' | 'amount' | 'description';
  code:
    | 'AGENT_REQUIRED'
    | 'ACTION_REQUIRED'
    | 'AMOUNT_INVALID'
    | 'DESCRIPTION_TOO_SHORT';
}

export interface EvaluationResult {
  requestId: string;
  decision: DecisionType;
  triggeredRule: RuleId;
  ruleLabel: string;
  explanationEn: string;
  explanationFr: string;
  timestamp: string;
  agentId: string;
  agentName: string;
  requestedAction: string;
  category: ActionCategory;
  amount: number;
  description: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface HumanApprovalRequest {
  requestId: string;
  agentId: string;
  agentName: string;
  requestedAction: string;
  category: ActionCategory;
  amount: number;
  description: string;
  reasonEn: string;
  reasonFr: string;
  triggeredRule: RuleId;
  createdAt: string;
  status: ApprovalStatus;
  reviewedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  requestId: string;
  agentId: string;
  agentName: string;
  requestedAction: string;
  category: ActionCategory;
  amount: number;
  decision: DecisionType;
  triggeredRule: RuleId;
  ruleLabel: string;
  explanationEn: string;
  explanationFr: string;
  timestamp: string;
  eventType: 'simulation' | 'human_approval' | 'human_rejection';
}

export interface AppSettings {
  appName: string;
  language: Language;
  theme: ThemeMode;
}

export type PlanCode = 'STARTER' | 'PRO';

export type SubscriptionStatus = 'pending' | 'active' | 'expired' | 'cancelled' | 'past_due';

export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'expired' | 'refunded';

export type InvoiceStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'refunded';

export type ClientAgentStatus = 'active' | 'suspended' | 'pending_payment' | 'deleted';

export type AgentBillingState =
  | 'included'
  | 'paid_extra'
  | 'pending_payment'
  | 'suspended_unpaid';

export interface BillingPlan {
  code: PlanCode;
  name: string;
  descriptionFr: string;
  descriptionEn: string;
  monthlyPriceFcfa: number;
  includedAgents: number;
  extraAgentPriceFcfa: number;
  featuresFr: string[];
  featuresEn: string[];
  isActive: boolean;
  updatedAt: string;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  planCode: PlanCode;
  status: SubscriptionStatus;
  includedAgentsQuota: number;
  extraAgentsQuota: number;
  totalAllowedAgents: number;
  monthlyPriceFcfa: number;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRulesConfig {
  override: AgentPermissionOverride;
  note: string;
}

export interface SaasClientAgent {
  id: string;
  userId: string;
  name: string;
  description: string;
  category: AgentCategory;
  status: ClientAgentStatus;
  isIncludedInPlan: boolean;
  billingState: AgentBillingState;
  rules: AgentRulesConfig;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLineItem {
  labelFr: string;
  labelEn: string;
  quantity: number;
  unitFcfa: number;
  totalFcfa: number;
}

export type PaymentMethodCode = 'wave' | 'orange_money' | 'paypal';

export type PaymentProviderCode = 'wave' | 'orange_money' | 'paypal';

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail?: string;
  userFullName?: string;
  subscriptionId: string | null;
  orderReference: string;
  paymentKind: 'subscription' | 'upgrade' | 'renewal' | 'extra_agent';
  planCode: PlanCode;
  extraAgentsDelta: number;
  targetAgentId: string | null;
  amountFcfa: number;
  currency: 'XOF';
  provider: PaymentProviderCode;
  paymentMethod: PaymentMethodCode;
  providerSessionId: string | null;
  providerCaptureId?: string | null;
  checkoutUrl: string | null;
  status: PaymentStatus;
  failureReason: string | null;
  refundReference?: string | null;
  refundedAt?: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  userId: string;
  userEmail?: string;
  userFullName?: string;
  subscriptionId: string | null;
  paymentId: string;
  planCode: PlanCode;
  planPriceFcfa: number;
  extraAgentsCount: number;
  extraAgentUnitFcfa: number;
  extraAgentsTotalFcfa: number;
  totalFcfa: number;
  currency: 'XOF';
  status: InvoiceStatus;
  lineItems: InvoiceLineItem[];
  issuedAt: string;
  paidAt: string | null;
}

export interface WaveReadiness {
  configured: boolean;
  apiKeyPresent: boolean;
  webhookSecretPresent: boolean;
  appUrlPresent: boolean;
  missingKeys: string[];
  webhookUrl: string;
}

export interface PaymentProviderStatus {
  provider: PaymentProviderCode;
  name: string;
  configured: boolean;
  missingKeys: string[];
  webhookUrl: string;
  supportedMethods: PaymentMethodCode[];
  enabledMethods: PaymentMethodCode[];
  contractNoteFr: string;
  contractNoteEn: string;
}

export interface PaymentMethodAvailability {
  method: PaymentMethodCode;
  labelFr: string;
  labelEn: string;
  category: 'mobile_money' | 'online_wallet';
  enabled: boolean;
  activeProvider: PaymentProviderCode | null;
  availableProviders: PaymentProviderCode[];
  supportedProviders: PaymentProviderCode[];
  requirementNoteFr: string;
  requirementNoteEn: string;
}

export interface MultiProviderReadiness {
  anyConfigured: boolean;
  merchantPayoutMode: 'direct_provider_settlement';
  providers: Record<PaymentProviderCode, PaymentProviderStatus>;
  methods: PaymentMethodAvailability[];
}

export interface BillingOverview {
  subscription: SubscriptionRecord | null;
  plan: BillingPlan | null;
  plans: BillingPlan[];
  agents: SaasClientAgent[];
  activeAgentsCount: number;
  suspendedAgentsCount: number;
  pendingPaymentAgentsCount: number;
  totalAllowedAgents: number;
  remainingIncludedSlots: number;
  currentMonthlyFcfa: number;
  expiresInDays: number | null;
  expiringSoon: boolean;
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  waveReadiness: WaveReadiness;
  multiProviderReadiness: MultiProviderReadiness;
}

export interface AdminSaasMetrics {
  totalClients: number;
  activeSubscriptions: number;
  starterSubscriptions: number;
  proSubscriptions: number;
  expiredSubscriptions: number;
  totalAgentsCreated: number;
  activeAgentsCount: number;
  confirmedPaymentsCount: number;
  pendingPaymentsCount: number;
  failedPaymentsCount: number;
  refundedPaymentsCount: number;
  confirmedRevenueFcfa: number;
}

export interface AdminPaymentEventSummary {
  id: string;
  paymentId: string | null;
  provider: string;
  providerEventId: string;
  eventType: string;
  signatureValid: boolean;
  processedAt: string;
}

export interface AdminActivityLogEntry {
  id: string;
  adminUserId: string;
  adminEmail: string;
  actionType: string;
  targetId: string | null;
  summary: string;
  createdAt: string;
}

export interface AdminPayoutSummary {
  payoutPhoneConfigured: boolean;
  maskedReceivingPhone: string;
  pinStored: false;
  clientExposed: false;
}

export interface AdminSaasOverview {
  metrics: AdminSaasMetrics;
  plans: BillingPlan[];
  subscriptions: Array<SubscriptionRecord & { userEmail: string; userFullName: string }>;
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  paymentErrors: PaymentRecord[];
  paymentEvents: AdminPaymentEventSummary[];
  adminActivityLogs: AdminActivityLogEntry[];
  adminPayoutSummary: AdminPayoutSummary;
  waveReadiness: WaveReadiness;
  multiProviderReadiness: MultiProviderReadiness;
}

export interface AdminClientDetails {
  user: AuthUser;
  subscriptions: SubscriptionRecord[];
  agents: SaasClientAgent[];
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
}

