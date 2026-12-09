-- NEXUS AI GATEWAY — Migration 0010: Commercial Service Catalog, Usage Metering & Annual/Custom Subscriptions
-- Additive, non-destructive migration preserving existing plans, payments, and subscriptions.

CREATE TABLE IF NOT EXISTS service_catalog (
  code TEXT PRIMARY KEY,
  revenue_type TEXT NOT NULL CHECK (
    revenue_type IN (
      'monthly_subscription',
      'annual_subscription',
      'extra_agent',
      'usage_credits',
      'custom_plan',
      'paid_api_access',
      'setup_configuration',
      'paid_integration',
      'premium_support',
      'professional_contract'
    )
  ),
  name_fr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_fr TEXT NOT NULL,
  description_en TEXT NOT NULL,
  unit_price_fcfa INTEGER NOT NULL,
  billing_unit TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO service_catalog (
  code, revenue_type, name_fr, name_en, description_fr, description_en, unit_price_fcfa, billing_unit, is_active, updated_at
) VALUES
(
  'REV_SUB_MONTHLY',
  'monthly_subscription',
  'Abonnement mensuel STARTER / PRO',
  'Monthly Subscription STARTER / PRO',
  'Formules de base mensuelles à 5 000 FCFA (STARTER) ou 10 000 FCFA (PRO, 1 agent inclus).',
  'Base monthly subscriptions at 5,000 FCFA (STARTER) or 10,000 FCFA (PRO, 1 agent included).',
  10000,
  'month',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_SUB_ANNUAL',
  'annual_subscription',
  'Abonnement annuel (-15% configurables)',
  'Annual Subscription (15% configurable discount)',
  'Engagement annuel avec remise configurable sur les plans STARTER et PRO.',
  'Annual commitment with configurable discount on STARTER and PRO plans.',
  102000,
  'year',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_EXTRA_AGENT',
  'extra_agent',
  'Agent IA supplémentaire',
  'Additional AI Agent',
  'Extension unitaire de capacité (+2 000 FCFA / mois par agent IA actif supplémentaire).',
  'Per-agent capacity expansion (+2,000 FCFA / month per active AI agent).',
  2000,
  'agent/month',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_USAGE_CREDITS_1000',
  'usage_credits',
  'Pack 1 000 crédits d’exécution & API',
  '1,000 Execution & API Credits Pack',
  'Crédits prépayés pour évaluations d’actions à fort volume et appels connecteurs.',
  'Prepaid metered credits for high-volume gateway checks and connector dispatches.',
  15000,
  '1000_credits',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_CUSTOM_ENTERPRISE',
  'custom_plan',
  'Plan Entreprise sur mesure',
  'Custom Enterprise Plan',
  'Quota multi-organisations dédié, SLA prioritaire et politique multi-équipes.',
  'Dedicated multi-organization quotas, priority SLA, and team governance.',
  150000,
  'month',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_PAID_API_TIER',
  'paid_api_access',
  'Accès API Publique v1 Haut Débit',
  'High-Throughput Public API v1 Access',
  'Clés API multi-environnements, débit étendu et journalisation dédiée.',
  'Multi-environment API keys, extended rate limits, and dedicated request logging.',
  25000,
  'month',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_SETUP_ONBOARDING',
  'setup_configuration',
  'Configuration & Déploiement initial',
  'Initial Setup & Governance Configuration',
  'Paramétrage complet des politiques de sécurité, rôles et connecteurs entreprise.',
  'Full setup of security policies, RBAC roles, and enterprise connectors.',
  75000,
  'one_time',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_PAID_CONNECTOR',
  'paid_integration',
  'Connecteur métier certifié (ERP/Banque/CRM)',
  'Managed Business Integration Add-on',
  'Activation et supervision d’un connecteur critique (banque, ERP, paiement ou CRM).',
  'Managed setup and monitoring for a critical business integration.',
  20000,
  'connector/month',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_PREMIUM_SUPPORT',
  'premium_support',
  'Support prioritaire & Conseil gouvernance IA',
  'Priority Support & AI Governance Consulting',
  'Accompagnement dédié sécurité, conformité et revue mensuelle des journaux.',
  'Dedicated security guidance, compliance review, and priority response.',
  50000,
  'month',
  1,
  '2026-01-01T00:00:00.000Z'
),
(
  'REV_PRO_CONTRACT',
  'professional_contract',
  'Contrat professionnel annuel / multi-filiales',
  'Professional Multi-Entity Contract',
  'Licence annuelle groupe avec facturation centralisée et gouvernance multi-pays.',
  'Group annual licensing with centralized billing and multi-country governance.',
  600000,
  'year',
  1,
  '2026-01-01T00:00:00.000Z'
);

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  user_id TEXT NOT NULL,
  metric_type TEXT NOT NULL CHECK (
    metric_type IN ('action_evaluation', 'api_call', 'connector_dispatch', 'credit_topup', 'service_purchase')
  ),
  credits_delta INTEGER NOT NULL DEFAULT 0,
  amount_fcfa INTEGER NOT NULL DEFAULT 0,
  reference_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_usage_records_user ON usage_records(user_id, created_at DESC);

ALTER TABLE subscriptions ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'monthly';
ALTER TABLE subscriptions ADD COLUMN annual_discount_pct INTEGER NOT NULL DEFAULT 15;
ALTER TABLE subscriptions ADD COLUMN organization_id TEXT;
