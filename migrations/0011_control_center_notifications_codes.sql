-- 0011_control_center_notifications_codes.sql
-- Non-destructive additive tables for NEXUS Control Center, Delivery Logs,
-- Central Notification Ledger, Dynamic App Settings, Feature Flags, Plan History, and Incidents.

CREATE TABLE IF NOT EXISTS verification_delivery_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  code_type TEXT NOT NULL CHECK (
    code_type IN (
      'registration_email',
      'resend_email',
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
