-- NEXUS AI GATEWAY — Migration 0003: SaaS Plans, Subscriptions, Agents, Wave Payments & Invoices
-- Preserves all existing tables (users, sessions, workspaces, ai_agents, security_policies, approval_requests, audit_logs, rate_limits).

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
  provider_session_id TEXT,
  checkout_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'expired', 'refunded')),
  failure_reason TEXT,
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
