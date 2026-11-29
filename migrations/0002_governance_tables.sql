-- NEXUS AI GATEWAY — Normalized Relational Governance Tables
-- Compatible with Node.js SQLite (node:sqlite) and Cloudflare D1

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
