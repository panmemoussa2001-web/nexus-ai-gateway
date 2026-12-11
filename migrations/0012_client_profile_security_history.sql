-- NEXUS AI GATEWAY — Client Profile, Registration Country/CGU, Email Change, Security & Login History
-- Safe non-destructive migration (idempotent)

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  country TEXT NOT NULL DEFAULT '',
  sector TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  avatar_data TEXT NOT NULL DEFAULT '',
  terms_accepted INTEGER NOT NULL DEFAULT 0,
  terms_accepted_at TEXT,
  security_notifications_enabled INTEGER NOT NULL DEFAULT 1,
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
