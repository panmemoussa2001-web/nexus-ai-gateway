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
