-- NEXUS AI GATEWAY — Migration 0013: Client Phone / SMS OTP Channel & Agent-Scoped API Keys
-- Additive, non-destructive migration compatible with Cloudflare D1.

ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN verification_channel TEXT NOT NULL DEFAULT 'email';
ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0;

ALTER TABLE api_keys ADD COLUMN agent_id TEXT;
CREATE INDEX IF NOT EXISTS idx_api_keys_agent ON api_keys(agent_id, status);
