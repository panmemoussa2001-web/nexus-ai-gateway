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
CREATE INDEX IF NOT EXISTS idx_payments_provider_capture ON payments(provider_capture_id);
CREATE INDEX IF NOT EXISTS idx_payments_method_provider_status ON payments(payment_method, provider, status);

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
      this.db.exec(
        `CREATE INDEX IF NOT EXISTS idx_payments_method_provider_status ON payments(payment_method, provider, status)`
      );
    }
    if (!payCols.some((c) => c.name === 'provider_capture_id')) {
      this.db.exec(`ALTER TABLE payments ADD COLUMN provider_capture_id TEXT`);
      this.db.exec(
        `CREATE INDEX IF NOT EXISTS idx_payments_provider_capture ON payments(provider_capture_id)`
      );
    }
    if (!payCols.some((c) => c.name === 'refund_reference')) {
      this.db.exec(`ALTER TABLE payments ADD COLUMN refund_reference TEXT`);
    }
    if (!payCols.some((c) => c.name === 'refunded_at')) {
      this.db.exec(`ALTER TABLE payments ADD COLUMN refunded_at TEXT`);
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
