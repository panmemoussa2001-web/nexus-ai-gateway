-- NEXUS AI GATEWAY — Migration 0009: Founder Security, Alert Rules, Selective Contact Moderation & Private Client Messaging
-- Additive, non-destructive migration compatible with Cloudflare D1.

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
