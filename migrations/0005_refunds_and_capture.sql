-- NEXUS AI GATEWAY — Migration 0005: Refunds, Provider Capture Tracking & Admin Activity Logs
-- Additive, non-destructive migration preserving all existing data and users.

ALTER TABLE payments ADD COLUMN provider_capture_id TEXT;
ALTER TABLE payments ADD COLUMN refund_reference TEXT;
ALTER TABLE payments ADD COLUMN refunded_at TEXT;

CREATE INDEX IF NOT EXISTS idx_payments_provider_capture ON payments(provider_capture_id);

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
