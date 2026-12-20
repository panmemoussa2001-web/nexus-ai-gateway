import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { SqlDatabase } from '../shared/authCore.ts';

type SQLiteValue = null | number | bigint | string | Uint8Array;

interface NodeSqliteStatement {
  get(...params: SQLiteValue[]): unknown;
  all(...params: SQLiteValue[]): unknown[];
  run(...params: SQLiteValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
}

interface NodeSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
}

const require = createRequire(import.meta.url);

const INIT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  organization TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'admin')),
  permissions_json TEXT NOT NULL DEFAULT '{"canManageAgents":true,"canEditPolicies":true,"canSimulate":true,"canReviewApprovals":true}',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  email_verified INTEGER NOT NULL DEFAULT 0,
  email_verification_hash TEXT,
  email_verification_expires_at TEXT,
  phone TEXT NOT NULL DEFAULT '',
  verification_channel TEXT NOT NULL DEFAULT 'email',
  phone_verified INTEGER NOT NULL DEFAULT 0,
  password_reset_hash TEXT,
  password_reset_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  device_label TEXT NOT NULL DEFAULT 'Navigateur Web',
  ip_hint TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);

CREATE TABLE IF NOT EXISTS workspaces (
  user_id TEXT PRIMARY KEY,
  agents_json TEXT NOT NULL,
  policy_json TEXT NOT NULL,
  approvals_json TEXT NOT NULL,
  audit_logs_json TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_start_ms INTEGER NOT NULL,
  blocked_until_ms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ai_agents (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  purpose TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('enabled', 'disabled')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_ai_agents_user_id ON ai_agents(user_id);

CREATE TABLE IF NOT EXISTS security_policies (
  user_id TEXT PRIMARY KEY,
  max_transaction_amount REAL NOT NULL DEFAULT 5000,
  prohibited_categories_json TEXT NOT NULL,
  approval_required_categories_json TEXT NOT NULL,
  allowed_categories_json TEXT NOT NULL,
  agent_permissions_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS approval_requests (
  user_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  requested_action TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  reason_en TEXT NOT NULL,
  reason_fr TEXT NOT NULL,
  triggered_rule TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_at TEXT,
  PRIMARY KEY (user_id, request_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_approval_requests_user_status ON approval_requests(user_id, status);

CREATE TABLE IF NOT EXISTS audit_logs (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  requested_action TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  decision TEXT NOT NULL CHECK (decision IN ('ALLOW', 'BLOCK', 'HUMAN APPROVAL REQUIRED')),
  triggered_rule TEXT NOT NULL,
  rule_label TEXT NOT NULL,
  explanation_en TEXT NOT NULL,
  explanation_fr TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('simulation', 'human_approval', 'human_rejection')),
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_ts ON audit_logs(user_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS plans (
  code TEXT PRIMARY KEY CHECK (code IN ('STARTER', 'PRO')),
  name TEXT NOT NULL,
  description_fr TEXT NOT NULL,
  description_en TEXT NOT NULL,
  monthly_price_fcfa INTEGER NOT NULL,
  included_agents INTEGER NOT NULL DEFAULT 0,
  extra_agent_price_fcfa INTEGER NOT NULL DEFAULT 2000,
  features_fr_json TEXT NOT NULL,
  features_en_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO plans (
  code, name, description_fr, description_en,
  monthly_price_fcfa, included_agents, extra_agent_price_fcfa,
  features_fr_json, features_en_json, is_active, created_at, updated_at
) VALUES
(
  'STARTER',
  'STARTER',
  'Accès complet à la passerelle NEXUS AI Gateway, tableau de bord personnel, paramètres et journaux.',
  'Full NEXUS AI Gateway platform access, personal dashboard, settings, and accessible audit logs.',
  5000,
  0,
  2000,
  '["Accès complet à la plateforme NEXUS","Tableau de bord personnel isolé","Configuration des règles de sécurité","Journaux d’audit et simulateur accessibles","0 agent IA inclus (+2 000 FCFA / mois par agent créé)"]',
  '["Full NEXUS platform access","Isolated personal dashboard","Security policy configuration","Accessible audit logs & simulator","0 AI agents included (+2,000 FCFA / month per agent)"]',
  1,
  '2026-01-01T00:00:00.000Z',
  '2026-01-01T00:00:00.000Z'
),
(
  'PRO',
  'PRO',
  'Toutes les fonctionnalités STARTER avec 1 agent IA inclus gratuitement et gouvernance avancée.',
  'Everything in STARTER plus 1 FREE included AI agent, advanced governance dashboard, and full decision review.',
  10000,
  1,
  2000,
  '["Toutes les fonctionnalités du plan STARTER","1 agent IA inclus gratuitement (sans double facturation)","Tableau de bord avancé & analytique complète","Centre de validation humaine & journaux complets","Agent IA supplémentaire à +2 000 FCFA / mois"]',
  '["All STARTER platform features","1 AI agent included free (never double-billed)","Advanced governance dashboard & analytics","Full audit logs & human decision review","Additional AI agents at +2,000 FCFA / month each"]',
  1,
  '2026-01-01T00:00:00.000Z',
  '2026-01-01T00:00:00.000Z'
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('STARTER', 'PRO')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'expired', 'cancelled', 'past_due')),
  included_agents_quota INTEGER NOT NULL DEFAULT 0,
  extra_agents_quota INTEGER NOT NULL DEFAULT 0,
  monthly_price_fcfa INTEGER NOT NULL,
  current_period_start TEXT,
  current_period_end TEXT,
  expires_soon_notified_at TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (plan_code) REFERENCES plans(code)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_period_end ON subscriptions(current_period_end);

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'pending_payment', 'deleted')),
  is_included_in_plan INTEGER NOT NULL DEFAULT 0,
  billing_state TEXT NOT NULL CHECK (billing_state IN ('included', 'paid_extra', 'pending_payment', 'suspended_unpaid')),
  rules_json TEXT NOT NULL DEFAULT '{"override":"inherit","note":""}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_agents_user_status ON agents(user_id, status);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  subscription_id TEXT,
  order_reference TEXT NOT NULL UNIQUE,
  payment_kind TEXT NOT NULL CHECK (payment_kind IN ('subscription', 'upgrade', 'renewal', 'extra_agent')),
  plan_code TEXT NOT NULL CHECK (plan_code IN ('STARTER', 'PRO')),
  extra_agents_delta INTEGER NOT NULL DEFAULT 0,
  target_agent_id TEXT,
  amount_fcfa INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'XOF',
  provider TEXT NOT NULL DEFAULT 'wave',
  payment_method TEXT NOT NULL DEFAULT 'wave',
  provider_session_id TEXT,
  provider_capture_id TEXT,
  checkout_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'expired', 'refunded')),
  failure_reason TEXT,
  refund_reference TEXT,
  refunded_at TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_user_created ON payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_provider_session ON payments(provider_session_id);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  subscription_id TEXT,
  payment_id TEXT NOT NULL UNIQUE,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('STARTER', 'PRO')),
  plan_price_fcfa INTEGER NOT NULL DEFAULT 0,
  extra_agents_count INTEGER NOT NULL DEFAULT 0,
  extra_agent_unit_fcfa INTEGER NOT NULL DEFAULT 2000,
  extra_agents_total_fcfa INTEGER NOT NULL DEFAULT 0,
  total_fcfa INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'XOF',
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'refunded')),
  line_items_json TEXT NOT NULL DEFAULT '[]',
  issued_at TEXT NOT NULL,
  paid_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invoices_user_issued ON invoices(user_id, issued_at DESC);

CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  payment_id TEXT,
  provider TEXT NOT NULL DEFAULT 'wave',
  provider_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  signature_valid INTEGER NOT NULL DEFAULT 0,
  raw_payload TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_events_payment_id ON payment_events(payment_id);

CREATE TABLE IF NOT EXISTS admin_activity_logs (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL,
  admin_email TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_id TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_admin_activity_created ON admin_activity_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  sector TEXT NOT NULL DEFAULT 'technology',
  country TEXT NOT NULL DEFAULT 'SN',
  currency TEXT NOT NULL DEFAULT 'XOF',
  owner_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  plan_code TEXT NOT NULL DEFAULT 'STARTER',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_organizations_owner ON organizations(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_organizations_status ON organizations(status);

CREATE TABLE IF NOT EXISTS organization_members (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'security_officer', 'operator', 'viewer')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  invited_by_user_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (organization_id, user_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON organization_members(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON organization_members(user_id, status);

CREATE TABLE IF NOT EXISTS organization_invitations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'security_officer', 'operator', 'viewer')),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_org_invitations_org ON organization_invitations(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_org_invitations_email ON organization_invitations(email, status);

CREATE TABLE IF NOT EXISTS policy_versions (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  max_transaction_amount REAL NOT NULL DEFAULT 5000,
  prohibited_categories_json TEXT NOT NULL,
  approval_required_categories_json TEXT NOT NULL,
  allowed_categories_json TEXT NOT NULL,
  agent_permissions_json TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  activated_at TEXT,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_policy_versions_user_status ON policy_versions(user_id, status, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_policy_versions_org ON policy_versions(organization_id, status);

CREATE TABLE IF NOT EXISTS gateway_actions (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  requested_action TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'XOF',
  risk_level TEXT NOT NULL DEFAULT 'low' CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  integration_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  description TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('ALLOW', 'BLOCK', 'HUMAN APPROVAL REQUIRED')),
  triggered_rule TEXT NOT NULL,
  policy_version_id TEXT,
  execution_status TEXT NOT NULL CHECK (
    execution_status IN (
      'not_executed',
      'awaiting_approval',
      'blocked',
      'executed_no_connector',
      'executed_connector',
      'execution_failed',
      'rejected'
    )
  ),
  execution_detail TEXT NOT NULL DEFAULT '',
  executed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_gateway_actions_user_created ON gateway_actions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gateway_actions_org_created ON gateway_actions(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gateway_actions_decision ON gateway_actions(decision);

CREATE TABLE IF NOT EXISTS governance_approval_requests (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  action_id TEXT NOT NULL,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  requested_action TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  risk_level TEXT NOT NULL DEFAULT 'medium' CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  description TEXT NOT NULL,
  reason_fr TEXT NOT NULL,
  reason_en TEXT NOT NULL,
  triggered_rule TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_user_id TEXT,
  reviewer_comment TEXT NOT NULL DEFAULT '',
  executed_once INTEGER NOT NULL DEFAULT 0,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (action_id) REFERENCES gateway_actions(id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_gov_approvals_user_status ON governance_approval_requests(user_id, status);
CREATE INDEX IF NOT EXISTS idx_gov_approvals_org_status ON governance_approval_requests(organization_id, status);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  event_seq INTEGER NOT NULL,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  actor_user_id TEXT,
  actor_email TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (
    source IN ('gateway_action', 'human_decision', 'policy_change', 'integration', 'api_key', 'security', 'billing')
  ),
  request_id TEXT,
  agent_id TEXT,
  agent_name TEXT,
  requested_action TEXT,
  category TEXT,
  amount REAL NOT NULL DEFAULT 0,
  risk_level TEXT NOT NULL DEFAULT 'low',
  decision TEXT,
  triggered_rule TEXT,
  execution_status TEXT,
  summary_fr TEXT NOT NULL,
  summary_en TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  event_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_audit_events_user_seq ON audit_events(user_id, event_seq DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_org_seq ON audit_events(organization_id, event_seq DESC);

CREATE TABLE IF NOT EXISTS integrations (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'crm',
      'email',
      'ecommerce',
      'accounting',
      'orders',
      'payments',
      'productivity',
      'internal_app',
      'custom_api'
    )
  ),
  provider_label TEXT NOT NULL DEFAULT '',
  base_url TEXT NOT NULL DEFAULT '',
  auth_type TEXT NOT NULL DEFAULT 'bearer' CHECK (auth_type IN ('bearer', 'api_key_header', 'hmac_webhook', 'none')),
  encrypted_secret TEXT,
  masked_secret TEXT NOT NULL DEFAULT '',
  webhook_signing_secret_encrypted TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled', 'error')),
  rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
  last_tested_at TEXT,
  last_test_status TEXT,
  last_test_detail TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_integrations_user ON integrations(user_id, status);
CREATE INDEX IF NOT EXISTS idx_integrations_org ON integrations(organization_id, status);

CREATE TABLE IF NOT EXISTS integration_logs (
  id TEXT PRIMARY KEY,
  integration_id TEXT NOT NULL,
  organization_id TEXT,
  action_request_id TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('outbound', 'test', 'webhook_inbound')),
  target_url TEXT NOT NULL,
  http_status INTEGER,
  success INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_integration_logs_int ON integration_logs(integration_id, created_at DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  agent_id TEXT,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL,
  rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  last_used_at TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_api_keys_user ON api_keys(user_id, status);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);

CREATE TABLE IF NOT EXISTS owner_security_settings (
  id TEXT PRIMARY KEY CHECK (id = 'OWNER_PRIMARY'),
  owner_user_id TEXT NOT NULL,
  encrypted_phone TEXT,
  masked_phone TEXT NOT NULL DEFAULT 'Non configuré',
  phone_verified INTEGER NOT NULL DEFAULT 0,
  phone_otp_hash TEXT,
  phone_otp_expires_at TEXT,
  secondary_method TEXT NOT NULL DEFAULT 'backup_codes' CHECK (secondary_method IN ('backup_codes', 'email_2fa', 'totp')),
  backup_codes_hashes_json TEXT NOT NULL DEFAULT '[]',
  sms_provider TEXT NOT NULL DEFAULT 'none' CHECK (sms_provider IN ('none', 'twilio', 'webhook')),
  alert_on_new_client INTEGER NOT NULL DEFAULT 1,
  alert_on_payment_received INTEGER NOT NULL DEFAULT 1,
  alert_on_payment_failed INTEGER NOT NULL DEFAULT 1,
  alert_on_critical_agent_action INTEGER NOT NULL DEFAULT 1,
  alert_on_new_contact_request INTEGER NOT NULL DEFAULT 1,
  alert_on_sensitive_security_event INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS owner_notifications (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'email', 'sms')),
  delivery_status TEXT NOT NULL DEFAULT 'recorded' CHECK (delivery_status IN ('recorded', 'sent', 'provider_not_configured', 'failed')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_owner_notifications_owner ON owner_notifications(owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS contact_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  company_name TEXT NOT NULL,
  sector TEXT NOT NULL,
  country TEXT NOT NULL,
  need_summary TEXT NOT NULL,
  estimated_agents INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'accepted', 'refused', 'suspended', 'blocked')),
  internal_notes TEXT NOT NULL DEFAULT '',
  ip_hint TEXT NOT NULL DEFAULT '',
  reviewed_by_user_id TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_requests_status ON contact_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_requests_email_hash ON contact_requests(email_hash);

CREATE TABLE IF NOT EXISTS blocked_contact_identities (
  email_hash TEXT PRIMARY KEY,
  reason TEXT NOT NULL DEFAULT '',
  blocked_by_user_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approved_clients (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  organization_id TEXT,
  contact_request_id TEXT,
  status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('accepted', 'paying', 'suspended', 'revoked')),
  messaging_enabled INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  approved_by_user_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL,
  FOREIGN KEY (contact_request_id) REFERENCES contact_requests(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_approved_clients_status ON approved_clients(status);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  client_user_id TEXT NOT NULL,
  organization_id TEXT,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'prospect' CHECK (category IN ('prospect', 'accepted', 'paying', 'suspended', 'refused')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'archived', 'muted_by_owner')),
  assigned_staff_user_id TEXT,
  last_message_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (client_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_conversations_client ON conversations(client_user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_cat_status ON conversations(category, status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_user_id TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('owner', 'staff', 'client')),
  body TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  is_internal_forward INTEGER NOT NULL DEFAULT 0,
  read_by_owner INTEGER NOT NULL DEFAULT 0,
  read_by_client INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS service_catalog (
  code TEXT PRIMARY KEY,
  revenue_type TEXT NOT NULL CHECK (
    revenue_type IN (
      'monthly_subscription',
      'annual_subscription',
      'extra_agent',
      'usage_credits',
      'custom_plan',
      'paid_api_access',
      'setup_configuration',
      'paid_integration',
      'premium_support',
      'professional_contract'
    )
  ),
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_fr TEXT NOT NULL,
  description_en TEXT NOT NULL,
  unit_price_fcfa INTEGER NOT NULL,
  billing_unit TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO service_catalog (
  code, revenue_type, name_fr, name_en, description_fr, description_en, unit_price_fcfa, billing_unit, is_active, updated_at
) VALUES
('REV_SUB_MONTHLY', 'monthly_subscription', 'Abonnement mensuel STARTER / PRO', 'Monthly Subscription STARTER / PRO', 'Formules de base mensuelles à 5 000 FCFA (STARTER) ou 10 000 FCFA (PRO, 1 agent inclus).', 'Base monthly subscriptions at 5,000 FCFA (STARTER) or 10,000 FCFA (PRO, 1 agent included).', 10000, 'month', 1, '2026-01-01T00:00:00.000Z'),
('REV_SUB_ANNUAL', 'annual_subscription', 'Abonnement annuel (-15% configurables)', 'Annual Subscription (15% configurable discount)', 'Engagement annuel avec remise configurable sur les plans STARTER et PRO.', 'Annual commitment with configurable discount on STARTER and PRO plans.', 102000, 'year', 1, '2026-01-01T00:00:00.000Z'),
('REV_EXTRA_AGENT', 'extra_agent', 'Agent IA supplémentaire', 'Additional AI Agent', 'Extension unitaire de capacité (+2 000 FCFA / mois par agent IA actif supplémentaire).', 'Per-agent capacity expansion (+2,000 FCFA / month per active AI agent).', 2000, 'agent/month', 1, '2026-01-01T00:00:00.000Z'),
('REV_USAGE_CREDITS_1000', 'usage_credits', 'Pack 1 000 crédits d’exécution & API', '1,000 Execution & API Credits Pack', 'Crédits prépayés pour évaluations d’actions à fort volume et appels connecteurs.', 'Prepaid metered credits for high-volume gateway checks and connector dispatches.', 15000, '1000_credits', 1, '2026-01-01T00:00:00.000Z'),
('REV_CUSTOM_ENTERPRISE', 'custom_plan', 'Plan Entreprise sur mesure', 'Custom Enterprise Plan', 'Quota multi-organisations dédié, SLA prioritaire et politique multi-équipes.', 'Dedicated multi-organization quotas, priority SLA, and team governance.', 150000, 'month', 1, '2026-01-01T00:00:00.000Z'),
('REV_PAID_API_TIER', 'paid_api_access', 'Accès API Publique v1 Haut Débit', 'High-Throughput Public API v1 Access', 'Clés API multi-environnements, débit étendu et journalisation dédiée.', 'Multi-environment API keys, extended rate limits, and dedicated request logging.', 25000, 'month', 1, '2026-01-01T00:00:00.000Z'),
('REV_SETUP_ONBOARDING', 'setup_configuration', 'Configuration & Déploiement initial', 'Initial Setup & Governance Configuration', 'Paramétrage complet des politiques de sécurité, rôles et connecteurs entreprise.', 'Full setup of security policies, RBAC roles, and enterprise connectors.', 75000, 'one_time', 1, '2026-01-01T00:00:00.000Z'),
('REV_PAID_CONNECTOR', 'paid_integration', 'Connecteur métier certifié (ERP/Banque/CRM)', 'Managed Business Integration Add-on', 'Activation et supervision d’un connecteur critique (banque, ERP, paiement ou CRM).', 'Managed setup and monitoring for a critical business integration.', 20000, 'connector/month', 1, '2026-01-01T00:00:00.000Z'),
('REV_PREMIUM_SUPPORT', 'premium_support', 'Support prioritaire & Conseil gouvernance IA', 'Priority Support & AI Governance Consulting', 'Accompagnement dédié sécurité, conformité et revue mensuelle des journaux.', 'Dedicated security guidance, compliance review, and priority response.', 50000, 'month', 1, '2026-01-01T00:00:00.000Z'),
('REV_PRO_CONTRACT', 'professional_contract', 'Contrat professionnel annuel / multi-filiales', 'Professional Multi-Entity Contract', 'Licence annuelle groupe avec facturation centralisée et gouvernance multi-pays.', 'Group annual licensing with centralized billing and multi-country governance.', 600000, 'year', 1, '2026-01-01T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  metric_type TEXT NOT NULL CHECK (
    metric_type IN ('action_evaluation', 'api_call', 'connector_dispatch', 'credit_topup', 'service_purchase')
  ),
  credits_delta INTEGER NOT NULL DEFAULT 0,
  amount_fcfa INTEGER NOT NULL DEFAULT 0,
  reference_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_usage_records_user ON usage_records(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS verification_delivery_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  code_type TEXT NOT NULL CHECK (
    code_type IN (
      'registration_email',
      'registration_sms',
      'resend_email',
      'resend_sms',
      'password_reset_email',
      'owner_phone_otp',
      'owner_test_email',
      'owner_test_sms'
    )
  ),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'sms', 'preview')),
  masked_recipient TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('created', 'sent', 'delivered', 'failed', 'provider_not_configured', 'preview_only')
  ),
  provider TEXT NOT NULL DEFAULT 'none',
  provider_message_id TEXT,
  error_detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_verification_logs_created ON verification_delivery_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_logs_status ON verification_delivery_logs(status, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_events (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (
    category IN ('users', 'clients', 'finances', 'ai_agents', 'technical', 'security')
  ),
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  actor_user_id TEXT,
  organization_id TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notification_events_cat ON notification_events(category, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'sms')),
  masked_target TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN ('created', 'sent', 'delivered', 'failed', 'provider_not_configured')
  ),
  provider TEXT NOT NULL DEFAULT 'none',
  provider_message_id TEXT,
  error_detail TEXT NOT NULL DEFAULT '',
  delivered_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (event_id) REFERENCES notification_events(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_event ON notification_deliveries(event_id);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_status ON notification_deliveries(status, created_at DESC);

CREATE TABLE IF NOT EXISTS application_settings (
  id TEXT PRIMARY KEY CHECK (id = 'GLOBAL'),
  app_name TEXT NOT NULL DEFAULT 'NEXUS AI GATEWAY',
  tagline TEXT NOT NULL DEFAULT 'Confiance. Contrôle. Intelligence.',
  description TEXT NOT NULL DEFAULT 'Passerelle de gouvernance, sécurité et contrôle des agents IA pour les entreprises.',
  default_language TEXT NOT NULL DEFAULT 'fr' CHECK (default_language IN ('fr', 'en')),
  maintenance_mode INTEGER NOT NULL DEFAULT 0,
  maintenance_message TEXT NOT NULL DEFAULT '',
  public_contact_enabled INTEGER NOT NULL DEFAULT 1,
  tos_notice TEXT NOT NULL DEFAULT 'Gouvernance déterministe NEXUS AI GATEWAY — Adama Watt.',
  privacy_notice TEXT NOT NULL DEFAULT 'Chiffrement PBKDF2 / AES-GCM et isolation stricte multi-tenant.',
  updated_by_user_id TEXT,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO application_settings (
  id, app_name, tagline, description, default_language, maintenance_mode, maintenance_message,
  public_contact_enabled, tos_notice, privacy_notice, updated_at
) VALUES (
  'GLOBAL',
  'NEXUS AI GATEWAY',
  'Confiance. Contrôle. Intelligence.',
  'Passerelle de gouvernance, sécurité et contrôle des agents IA pour les entreprises.',
  'fr',
  0,
  '',
  1,
  'Gouvernance déterministe NEXUS AI GATEWAY — Adama Watt.',
  'Chiffrement PBKDF2 / AES-GCM et isolation stricte multi-tenant.',
  '2026-01-01T00:00:00.000Z'
);

CREATE TABLE IF NOT EXISTS feature_flags (
  flag_key TEXT PRIMARY KEY,
  label_fr TEXT NOT NULL,
  label_en TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_by_user_id TEXT,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO feature_flags (flag_key, label_fr, label_en, enabled, updated_at) VALUES
('public_contact_form', 'Formulaire sélectif de contact entreprise', 'Selective Enterprise Contact Form', 1, '2026-01-01T00:00:00.000Z'),
('annual_billing', 'Facturation annuelle (-15%)', 'Annual Billing (-15%)', 1, '2026-01-01T00:00:00.000Z'),
('service_catalog', 'Catalogue commercial B2B (10 offres)', 'B2B Commercial Catalog (10 streams)', 1, '2026-01-01T00:00:00.000Z'),
('public_api_v1', 'API publique v1 & clés clients', 'Public API v1 & Client Keys', 1, '2026-01-01T00:00:00.000Z'),
('connectors_outbound', 'Connecteurs sortants HTTPS signés', 'Signed Outbound HTTPS Connectors', 1, '2026-01-01T00:00:00.000Z'),
('client_messaging', 'Messagerie client directe (sous approbation)', 'Direct Client Messaging (Gated)', 1, '2026-01-01T00:00:00.000Z'),
('registration_enabled', 'Ouverture des inscriptions publiques', 'Public Account Registration', 1, '2026-01-01T00:00:00.000Z');

CREATE TABLE IF NOT EXISTS application_settings_history (
  id TEXT PRIMARY KEY,
  section TEXT NOT NULL,
  change_summary TEXT NOT NULL,
  previous_json TEXT NOT NULL,
  next_json TEXT NOT NULL,
  changed_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (changed_by_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_app_settings_history_created ON application_settings_history(created_at DESC);

CREATE TABLE IF NOT EXISTS plan_change_logs (
  id TEXT PRIMARY KEY,
  plan_code TEXT NOT NULL,
  change_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  previous_json TEXT NOT NULL,
  next_json TEXT NOT NULL,
  changed_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (changed_by_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_plan_change_logs_created ON plan_change_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS system_incidents (
  id TEXT PRIMARY KEY,
  component TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  resolution_notes TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT NOT NULL,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_system_incidents_status ON system_incidents(status, created_at DESC);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  country TEXT NOT NULL DEFAULT '',
  sector TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  avatar_data TEXT NOT NULL DEFAULT '',
  terms_accepted INTEGER NOT NULL DEFAULT 0,
  terms_accepted_at TEXT,
  security_notifications_enabled INTEGER NOT NULL DEFAULT 1,
  preferred_language TEXT NOT NULL DEFAULT 'fr',
  timezone TEXT NOT NULL DEFAULT 'Africa/Dakar',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  preferred_currency TEXT NOT NULL DEFAULT 'XOF',
  pending_email TEXT,
  pending_email_code_hash TEXT,
  pending_email_expires_at TEXT,
  deletion_requested_at TEXT,
  deletion_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_profiles_country ON user_profiles (country);

CREATE TABLE IF NOT EXISTS login_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  ip_masked TEXT NOT NULL DEFAULT 'unknown',
  device_label TEXT NOT NULL DEFAULT 'Navigateur Web',
  success INTEGER NOT NULL DEFAULT 0,
  failure_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_history_user_time ON login_history (user_id, created_at DESC);
`;

function toSqliteParams(params: unknown[] = []): SQLiteValue[] {
  return params.map((value) => {
    if (value === undefined || value === null) return null;
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'bigint' ||
      value instanceof Uint8Array
    ) {
      return value;
    }
    if (typeof value === 'boolean') return value ? 1 : 0;
    return String(value);
  });
}

export class NodeSqliteAdapter implements SqlDatabase {
  private readonly db: NodeSqliteDatabase;

  constructor(dbFilePath: string) {
    const dir = path.dirname(dbFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const sqlite = require('node:sqlite') as {
      DatabaseSync: new (location: string) => NodeSqliteDatabase;
    };
    this.db = new sqlite.DatabaseSync(dbFilePath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(INIT_SCHEMA_SQL);
    const cols = this.db.prepare('PRAGMA table_info(users)').all() as Array<{ name?: string }>;
    if (!cols.some((c) => c.name === 'permissions_json')) {
      this.db.exec(
        `ALTER TABLE users ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '{"canManageAgents":true,"canEditPolicies":true,"canSimulate":true,"canReviewApprovals":true}'`
      );
    }
    const payCols = this.db.prepare('PRAGMA table_info(payments)').all() as Array<{ name?: string }>;
    if (!payCols.some((c) => c.name === 'payment_method')) {
      this.db.exec(`ALTER TABLE payments ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'wave'`);
    }
    this.db.exec(
      `CREATE INDEX IF NOT EXISTS idx_payments_method_provider_status ON payments(payment_method, provider, status)`
    );
    if (!payCols.some((c) => c.name === 'provider_capture_id')) {
      this.db.exec(`ALTER TABLE payments ADD COLUMN provider_capture_id TEXT`);
    }
    this.db.exec(
      `CREATE INDEX IF NOT EXISTS idx_payments_provider_capture ON payments(provider_capture_id)`
    );
    if (!payCols.some((c) => c.name === 'refund_reference')) {
      this.db.exec(`ALTER TABLE payments ADD COLUMN refund_reference TEXT`);
    }
    if (!payCols.some((c) => c.name === 'refunded_at')) {
      this.db.exec(`ALTER TABLE payments ADD COLUMN refunded_at TEXT`);
    }
    const subCols = this.db.prepare('PRAGMA table_info(subscriptions)').all() as Array<{ name?: string }>;
    if (!subCols.some((c) => c.name === 'billing_cycle')) {
      this.db.exec(`ALTER TABLE subscriptions ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'monthly'`);
    }
    if (!subCols.some((c) => c.name === 'annual_discount_pct')) {
      this.db.exec(`ALTER TABLE subscriptions ADD COLUMN annual_discount_pct INTEGER NOT NULL DEFAULT 15`);
    }
    if (!subCols.some((c) => c.name === 'organization_id')) {
      this.db.exec(`ALTER TABLE subscriptions ADD COLUMN organization_id TEXT`);
    }
    if (!cols.some((c) => c.name === 'phone')) {
      this.db.exec(`ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT ''`);
    }
    if (!cols.some((c) => c.name === 'verification_channel')) {
      this.db.exec(`ALTER TABLE users ADD COLUMN verification_channel TEXT NOT NULL DEFAULT 'email'`);
    }
    if (!cols.some((c) => c.name === 'phone_verified')) {
      this.db.exec(`ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0`);
    }
    const apiKeyCols = this.db.prepare('PRAGMA table_info(api_keys)').all() as Array<{ name?: string }>;
    if (apiKeyCols.length > 0 && !apiKeyCols.some((c) => c.name === 'agent_id')) {
      this.db.exec(`ALTER TABLE api_keys ADD COLUMN agent_id TEXT`);
    }
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_api_keys_agent ON api_keys(agent_id, status)`);
    const profileCols = this.db.prepare('PRAGMA table_info(user_profiles)').all() as Array<{ name?: string }>;
    if (profileCols.length > 0 && !profileCols.some((c) => c.name === 'preferred_language')) {
      this.db.exec(`ALTER TABLE user_profiles ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'fr'`);
    }
    if (profileCols.length > 0 && !profileCols.some((c) => c.name === 'timezone')) {
      this.db.exec(`ALTER TABLE user_profiles ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Africa/Dakar'`);
    }
    if (profileCols.length > 0 && !profileCols.some((c) => c.name === 'date_format')) {
      this.db.exec(`ALTER TABLE user_profiles ADD COLUMN date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY'`);
    }
    if (profileCols.length > 0 && !profileCols.some((c) => c.name === 'preferred_currency')) {
      this.db.exec(`ALTER TABLE user_profiles ADD COLUMN preferred_currency TEXT NOT NULL DEFAULT 'XOF'`);
    }
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_user_profiles_language ON user_profiles (preferred_language)`);
    const mfMigrationPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'migrations', '0015_moneyflow_global.sql');
    if (fs.existsSync(mfMigrationPath)) {
      const mfSql = fs.readFileSync(mfMigrationPath, 'utf8');
      this.db.exec(mfSql);
    }
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const row = this.db.prepare(sql).get(...toSqliteParams(params));
    return (row ?? null) as T | null;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const rows = this.db.prepare(sql).all(...toSqliteParams(params));
    return rows as T[];
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const res = this.db.prepare(sql).run(...toSqliteParams(params));
    return { changes: Number(res.changes) };
  }

  close(): void {
    this.db.close();
  }
}
