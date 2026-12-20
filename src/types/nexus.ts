import type { CurrencyCode, DateFormatCode, Language } from '../../shared/i18n';
export type { CurrencyCode, DateFormatCode, Language } from '../../shared/i18n';

export type PageId =
  | 'landing'
  | 'presentation'
  | 'features'
  | 'dashboard'
  | 'organizations'
  | 'subscriptions'
  | 'billing'
  | 'agents'
  | 'policies'
  | 'simulator'
  | 'approvals'
  | 'integrations'
  | 'api'
  | 'audit'
  | 'analytics'
  | 'messaging'
  | 'settings'
  | 'documentation'
  | 'about'
  | 'account'
  | 'register'
  | 'login'
  | 'verify-code'
  | 'forgot-password'
  | 'owner-control'
  | 'owner-revenue'
  | 'owner-clients'
  | 'owner-contacts'
  | 'owner-messaging'
  | 'owner-security'
  | 'owner-auth-diagnostics';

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
  phone?: string;
  organization: string;
  role: UserRole;
  permissions: UserPermissions;
  status: UserStatus;
  emailVerified: boolean;
  phoneVerified?: boolean;
  verificationChannel?: 'email' | 'sms';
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
  timezone?: string;
  dateFormat?: DateFormatCode;
  currency?: CurrencyCode;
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
  providerCurrency?: string;
  providerAmount?: number;
  provider: PaymentProviderCode;
  paymentMethod: PaymentMethodCode;
  providerSessionId: string | null;
  providerCaptureId?: string | null;
  checkoutUrl: string | null;
  paymentEnvironment?: 'sandbox' | 'live';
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
  webhookConfigured?: boolean;
  environment?: 'sandbox' | 'live';
  sandboxConfigured?: boolean;
  liveConfigured?: boolean;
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

// ==================== MULTI-TENANT ORGANIZATIONS & TEAMS ====================

export type OrgRole = 'owner' | 'admin' | 'security_officer' | 'operator' | 'viewer';

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  sector: string;
  country: string;
  currency: string;
  ownerUserId: string;
  status: 'active' | 'suspended';
  planCode: PlanCode;
  myRole?: OrgRole;
  membersCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMemberRecord {
  id: string;
  organizationId: string;
  userId: string;
  fullName: string;
  email: string;
  role: OrgRole;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationInvitationRecord {
  id: string;
  organizationId: string;
  email: string;
  role: Exclude<OrgRole, 'owner'>;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: string;
  createdAt: string;
  previewToken?: string;
}

// ==================== SERVER GOVERNANCE ENGINE & POLICY VERSIONING ====================

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type ActionExecutionStatus =
  | 'not_executed'
  | 'awaiting_approval'
  | 'blocked'
  | 'executed_no_connector'
  | 'executed_connector'
  | 'execution_failed'
  | 'rejected';

export interface PolicyVersionRecord {
  id: string;
  organizationId: string | null;
  userId: string;
  versionNumber: number;
  name: string;
  status: 'draft' | 'active' | 'archived';
  maxTransactionAmount: number;
  prohibitedCategories: ActionCategory[];
  approvalRequiredCategories: ActionCategory[];
  allowedCategories: ActionCategory[];
  agentPermissions: Record<string, AgentPermissionOverride>;
  notes: string;
  createdByUserId: string;
  createdAt: string;
  activatedAt: string | null;
}

export interface GatewayActionRecord {
  id: string;
  requestId: string;
  organizationId: string | null;
  userId: string;
  agentId: string;
  agentName: string;
  requestedAction: string;
  category: ActionCategory;
  amount: number;
  currency: string;
  riskLevel: RiskLevel;
  integrationId: string | null;
  description: string;
  decision: DecisionType;
  triggeredRule: RuleId;
  policyVersionId: string | null;
  executionStatus: ActionExecutionStatus;
  executionDetail: string;
  executedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceApprovalRecord {
  id: string;
  requestId: string;
  actionId: string;
  organizationId: string | null;
  userId: string;
  agentId: string;
  agentName: string;
  requestedAction: string;
  category: ActionCategory;
  amount: number;
  riskLevel: RiskLevel;
  description: string;
  reasonFr: string;
  reasonEn: string;
  triggeredRule: RuleId;
  status: 'pending' | 'approved' | 'rejected';
  reviewerUserId: string | null;
  reviewerComment: string;
  executedOnce: boolean;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ImmutableAuditEvent {
  id: string;
  eventSeq: number;
  organizationId: string | null;
  userId: string;
  actorUserId: string | null;
  actorEmail: string;
  source: 'gateway_action' | 'human_decision' | 'policy_change' | 'integration' | 'api_key' | 'security' | 'billing';
  requestId: string | null;
  agentId: string | null;
  agentName: string | null;
  requestedAction: string | null;
  category: string | null;
  amount: number;
  riskLevel: RiskLevel;
  decision: string | null;
  triggeredRule: string | null;
  executionStatus: string | null;
  summaryFr: string;
  summaryEn: string;
  prevHash: string;
  eventHash: string;
  createdAt: string;
}

// ==================== INTEGRATIONS & PUBLIC API V1 ====================

export type IntegrationCategory =
  | 'crm'
  | 'email'
  | 'ecommerce'
  | 'accounting'
  | 'orders'
  | 'payments'
  | 'productivity'
  | 'internal_app'
  | 'custom_api';

export interface IntegrationRecord {
  id: string;
  organizationId: string | null;
  userId: string;
  name: string;
  category: IntegrationCategory;
  providerLabel: string;
  baseUrl: string;
  authType: 'bearer' | 'api_key_header' | 'hmac_webhook' | 'none';
  maskedSecret: string;
  status: 'active' | 'disabled' | 'error';
  rateLimitPerMin: number;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  lastTestDetail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationLogRecord {
  id: string;
  integrationId: string;
  actionRequestId: string | null;
  direction: 'outbound' | 'test' | 'webhook_inbound';
  targetUrl: string;
  httpStatus: number | null;
  success: boolean;
  latencyMs: number;
  detail: string;
  createdAt: string;
}

export type ApiKeyScope =
  | 'agents:read'
  | 'agents:write'
  | 'actions:execute'
  | 'approvals:read'
  | 'approvals:write'
  | 'audit:read'
  | 'integrations:read'
  | 'integrations:write';

export interface ApiKeyRecord {
  id: string;
  organizationId: string | null;
  userId: string;
  agentId: string | null;
  agentName?: string | null;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  rateLimitPerMin: number;
  status: 'active' | 'revoked';
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

// ==================== OWNER SECURITY, SELECTIVE CONTACTS & MESSAGING ====================

export interface OwnerSecuritySummary {
  configured: boolean;
  maskedPhone: string;
  phoneVerified: boolean;
  secondaryMethod: 'backup_codes' | 'email_2fa' | 'totp';
  smsProviderConfigured: boolean;
  smsProviderLabel: string;
  smsHonestStatusFr: string;
  smsHonestStatusEn: string;
  alerts: {
    onNewClient: boolean;
    onPaymentReceived: boolean;
    onPaymentFailed: boolean;
    onCriticalAgentAction: boolean;
    onNewContactRequest: boolean;
    onSensitiveSecurityEvent: boolean;
  };
  updatedAt: string | null;
}

export interface OwnerNotificationRecord {
  id: string;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  channel: 'in_app' | 'email' | 'sms';
  deliveryStatus: 'recorded' | 'sent' | 'provider_not_configured' | 'failed';
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export type ContactRequestStatus = 'new' | 'reviewing' | 'accepted' | 'refused' | 'suspended' | 'blocked';

export interface ContactRequestRecord {
  id: string;
  userId: string | null;
  fullName: string;
  email: string;
  companyName: string;
  sector: string;
  country: string;
  needSummary: string;
  estimatedAgents: number;
  status: ContactRequestStatus;
  internalNotes: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovedClientRecord {
  id: string;
  userId: string;
  userFullName?: string;
  userEmail?: string;
  organizationId: string | null;
  contactRequestId: string | null;
  status: 'accepted' | 'paying' | 'suspended' | 'revoked';
  messagingEnabled: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type ConversationCategory = 'prospect' | 'accepted' | 'paying' | 'suspended' | 'refused';

export interface ConversationRecord {
  id: string;
  clientUserId: string;
  clientFullName?: string;
  clientEmail?: string;
  organizationId: string | null;
  subject: string;
  category: ConversationCategory;
  status: 'open' | 'archived' | 'muted_by_owner';
  assignedStaffUserId: string | null;
  lastMessageAt: string;
  createdAt: string;
}

export interface MessageAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  contentPreview?: string;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderUserId: string;
  senderName?: string;
  senderRole: 'owner' | 'staff' | 'client';
  body: string;
  attachments: MessageAttachment[];
  isInternalForward: boolean;
  readByOwner: boolean;
  readByClient: boolean;
  createdAt: string;
}

// ==================== MONETIZATION CATALOG & REVENUE LEDGER ====================

export type RevenueType =
  | 'monthly_subscription'
  | 'annual_subscription'
  | 'extra_agent'
  | 'usage_credits'
  | 'custom_plan'
  | 'paid_api_access'
  | 'setup_configuration'
  | 'paid_integration'
  | 'premium_support'
  | 'professional_contract';

export interface ServiceCatalogItem {
  code: string;
  revenueType: RevenueType;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  unitPriceFcfa: number;
  billingUnit: string;
  isActive: boolean;
  updatedAt: string;
}

export interface FinancialPeriodBreakdown {
  todayFcfa: number;
  weekFcfa: number;
  monthFcfa: number;
  yearFcfa: number;
}

export interface FinancialBreakdown {
  confirmedRevenueFcfa: number;
  pendingRevenueFcfa: number;
  refundedRevenueFcfa: number;
  failedPaymentsCount: number;
  monthlyRevenueFcfa: number;
  annualRevenueFcfa: number;
  extraAgentsRevenueFcfa: number;
  creditsAndServicesRevenueFcfa: number;
  periods?: FinancialPeriodBreakdown;
}

// ==================== NEXUS CONTROL CENTER (LIVE ACTIVITY, CODES, CONFIG, HEALTH) ====================

export interface VerificationDeliveryLogRecord {
  id: string;
  userId: string | null;
  codeType:
    | 'registration_email'
    | 'resend_email'
    | 'registration_sms'
    | 'resend_sms'
    | 'password_reset_email'
    | 'owner_phone_otp'
    | 'owner_test_email'
    | 'owner_test_sms';
  channel: 'email' | 'sms' | 'preview';
  maskedRecipient: string;
  status: 'created' | 'sent' | 'delivered' | 'failed' | 'provider_not_configured' | 'preview_only';
  provider: string;
  providerMessageId: string | null;
  errorDetail: string;
  createdAt: string;
}

export interface NotificationDeliveryRecord {
  id: string;
  channel: 'in_app' | 'email' | 'sms';
  maskedTarget: string;
  status: 'created' | 'sent' | 'delivered' | 'failed' | 'provider_not_configured';
  provider: string;
  providerMessageId: string | null;
  errorDetail: string;
  deliveredAt: string | null;
  createdAt: string;
}

export interface CentralNotificationRecord {
  id: string;
  category: 'users' | 'clients' | 'finances' | 'ai_agents' | 'technical' | 'security';
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  actorUserId: string | null;
  organizationId: string | null;
  title: string;
  body: string;
  createdAt: string;
  deliveries: NotificationDeliveryRecord[];
}

export interface LiveActivityItem {
  id: string;
  category: 'users' | 'clients' | 'finances' | 'ai_agents' | 'technical' | 'security';
  priority: 'normal' | 'high' | 'critical';
  actorLabel: string;
  userId: string | null;
  organizationId: string | null;
  title: string;
  detail: string;
  status: string;
  createdAt: string;
}

export interface PublicAppConfig {
  appName: string;
  tagline: string;
  description: string;
  defaultLanguage: Language;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  publicContactEnabled: boolean;
  tosNotice: string;
  privacyNotice: string;
  updatedAt: string;
  flags: Record<string, boolean>;
}

export interface FeatureFlagRecord {
  flagKey: string;
  labelFr: string;
  labelEn: string;
  enabled: boolean;
  updatedAt: string;
}

export interface AppSettingsHistoryRecord {
  id: string;
  section: string;
  changeSummary: string;
  previousJson: string;
  nextJson: string;
  changedByUserId: string;
  createdAt: string;
}

export interface PlatformComponentHealth {
  key: string;
  label: string;
  status: 'operational' | 'degraded' | 'unavailable' | 'not_configured';
  detail: string;
  checkedAt: string;
}

export interface SystemIncidentRecord {
  id: string;
  component: string;
  severity: 'info' | 'warning' | 'critical';
  status: 'open' | 'investigating' | 'resolved';
  title: string;
  detail: string;
  resolutionNotes: string;
  createdByUserId: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlanChangeLogRecord {
  id: string;
  planCode: string;
  changeType: string;
  summary: string;
  previousJson: string;
  nextJson: string;
  changedByUserId: string;
  createdAt: string;
}

export interface OwnerPayPalStatus {
  configured: boolean;
  environment: 'sandbox' | 'live';
  currency: string;
  missingKeys: string[];
  webhookUrl: string;
  liveWebhookUrl?: string;
  sandboxWebhookUrl?: string;
  webhookIdConfigured: boolean;
  sandboxConfigured?: boolean;
  liveConfigured?: boolean;
  sandboxWebhookConfigured?: boolean;
  liveWebhookConfigured?: boolean;
  clientIdPresent: boolean;
  clientSecretPresent: boolean;
  recentTransactionsCount: number;
  recentTransactions: Array<{
    id: string;
    orderReference: string;
    amountFcfa: number;
    status: string;
    planCode: string;
    providerCaptureId?: string | null;
    providerCurrency?: string;
    providerAmount?: number;
    paymentEnvironment?: 'sandbox' | 'live';
    createdAt: string;
  }>;
}

export interface ClientProfile {
  userId: string;
  fullName: string;
  email: string;
  organization: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  country: string;
  sector: string;
  phone: string;
  avatarData: string;
  termsAccepted: boolean;
  termsAcceptedAt: string | null;
  securityNotificationsEnabled: boolean;
  preferredLanguage: Language;
  timezone: string;
  dateFormat: DateFormatCode;
  preferredCurrency: CurrencyCode;
  pendingEmail: string | null;
  deletionRequestedAt: string | null;
  createdAt: string;
  lastLoginAt?: string;
}

export interface LoginHistoryEntry {
  id: string;
  userId: string;
  ipMasked: string;
  deviceLabel: string;
  success: boolean;
  failureReason: string;
  createdAt: string;
}

export interface ClientDataExportBundle {
  exportedAt: string;
  profile: ClientProfile;
  organizations: Array<{ id: string; name: string; sector: string; country: string; role: string }>;
  subscriptions: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  invoices: Array<Record<string, unknown>>;
  agentsCount: number;
  auditLogsCount: number;
  loginHistory: LoginHistoryEntry[];
}

export type AuthServiceDiagnosticStatus = 'operational' | 'unconfigured' | 'error';

export interface AuthServiceDiagnosticItem {
  id: 'cloudflare_d1' | 'auth_sessions' | 'email_resend' | 'sms_provider' | 'otp_preview_mode';
  label: string;
  status: AuthServiceDiagnosticStatus;
  provider: string;
  summary: string;
  warning?: string;
  missingKeys: string[];
  checkedLive: boolean;
  lastErrorAt?: string | null;
  lastErrorDetail?: string | null;
}

export interface AuthDiagnosticsEnvEntry {
  key: string;
  category: 'core' | 'email' | 'sms';
  requiredFor: string;
  present: boolean;
  secret: boolean;
  note: string;
}

export interface AuthServicesDiagnosticsReport {
  checkedAt: string;
  runtime: 'cloudflare_workers' | 'node_express';
  databaseKind: 'cloudflare-d1' | 'sqlite';
  probedExternal: boolean;
  overallStatus: AuthServiceDiagnosticStatus;
  services: AuthServiceDiagnosticItem[];
  emailReadiness: {
    configured: boolean;
    provider: 'resend' | 'brevo' | 'none';
    mailFromConfigured: boolean;
    effectiveFrom: string;
    usingSandboxSender: boolean;
    missingKeys: string[];
    warning?: string;
  };
  smsReadiness: {
    configured: boolean;
    provider: 'twilio' | 'webhook' | 'none';
    twilioPartialConfig: boolean;
    webhookUrlValid: boolean;
    webhookAuthTokenPresent: boolean;
    missingKeys: string[];
    warning?: string;
  };
  metrics: {
    usersTotal: number;
    verifiedUsersTotal: number;
    activeSessions: number;
    activeRateLimitBlocks: number;
    deliverySentCount: number;
    deliveryFailedCount: number;
    deliveryUnconfiguredCount: number;
  };
  envChecklist: AuthDiagnosticsEnvEntry[];
  recentDeliveryLogs: VerificationDeliveryLogRecord[];
  cloudflareSecretsCommands: string[];
}

