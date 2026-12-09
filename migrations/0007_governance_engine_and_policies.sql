-- NEXUS AI GATEWAY — Migration 0007: Server-Side Governance Pipeline, Policy Versions & Immutable Audit Events
-- Additive, non-destructive migration compatible with Cloudflare D1.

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
