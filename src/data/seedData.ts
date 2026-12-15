import {
  AppSettings,
  AuditLogEntry,
  DemoAgent,
  HumanApprovalRequest,
  PolicyConfig,
} from '../types/nexus';

export const DEFAULT_POLICY: PolicyConfig = {
  maxTransactionAmount: 5000,
  prohibitedCategories: ['data_deletion', 'confidential_access'],
  approvalRequiredCategories: ['external_communication', 'financial_transaction'],
  allowedCategories: ['read_reporting', 'system_monitoring'],
  agentPermissions: {},
};

export const DEFAULT_SETTINGS: AppSettings = {
  appName: 'NEXUS AI GATEWAY',
  language: 'fr',
  theme: 'dark',
  timezone: 'Africa/Dakar',
  dateFormat: 'DD/MM/YYYY',
  currency: 'XOF',
};

export const SEED_AGENTS: DemoAgent[] = [];

export const SEED_APPROVALS: HumanApprovalRequest[] = [];

export const SEED_AUDIT_LOGS: AuditLogEntry[] = [];
