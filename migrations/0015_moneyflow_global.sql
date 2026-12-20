-- MONEYFLOW GLOBAL — International SaaS Marketplace, Missions, Digital Shop, Wallet & AI Usage Schema
-- Note: Zero fake/demo business records are inserted. Only a single global settings row is initialized.

CREATE TABLE IF NOT EXISTS mf_platform_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  platform_name TEXT NOT NULL DEFAULT 'MONEYFLOW GLOBAL',
  slogan TEXT NOT NULL DEFAULT 'Your Skills. Your Opportunities. Your Income.',
  creator_name TEXT NOT NULL DEFAULT 'Adama Watt',
  logo_url TEXT NOT NULL DEFAULT '/icon.svg',
  primary_color TEXT NOT NULL DEFAULT '#101B35',
  accent_color TEXT NOT NULL DEFAULT '#16C7B2',
  gold_color TEXT NOT NULL DEFAULT '#D9AD57',
  default_language TEXT NOT NULL DEFAULT 'fr',
  default_currency TEXT NOT NULL DEFAULT 'XOF',
  enabled_languages_json TEXT NOT NULL DEFAULT '["fr","en","es","ar","pt"]',
  enabled_currencies_json TEXT NOT NULL DEFAULT '["XOF","EUR","USD","GBP"]',
  commission_pct REAL NOT NULL DEFAULT 10,
  min_withdrawal_fcfa INTEGER NOT NULL DEFAULT 5000,
  support_email TEXT NOT NULL DEFAULT 'support@moneyflowglobal.com',
  maintenance_mode INTEGER NOT NULL DEFAULT 0,
  maintenance_message TEXT NOT NULL DEFAULT '',
  tos_text TEXT NOT NULL DEFAULT 'Conditions générales de MONEYFLOW GLOBAL — Créé par Adama Watt. Chaque utilisateur s’engage à fournir des informations exactes et à respecter les lois applicables.',
  privacy_text TEXT NOT NULL DEFAULT 'Politique de confidentialité de MONEYFLOW GLOBAL. Vos données sont stockées de manière sécurisée et ne sont jamais revendues à des tiers.',
  ai_enabled INTEGER NOT NULL DEFAULT 1,
  ai_daily_quota INTEGER NOT NULL DEFAULT 15,
  ai_monthly_quota INTEGER NOT NULL DEFAULT 200,
  payment_paypal_enabled INTEGER NOT NULL DEFAULT 1,
  payment_wave_enabled INTEGER NOT NULL DEFAULT 1,
  payment_orange_money_enabled INTEGER NOT NULL DEFAULT 1,
  email_sender_name TEXT NOT NULL DEFAULT 'MONEYFLOW GLOBAL',
  notifications_enabled INTEGER NOT NULL DEFAULT 1,
  allow_public_registration INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO mf_platform_settings (id, updated_at) VALUES (1, datetime('now'));

CREATE TABLE IF NOT EXISTS mf_profiles (
  user_id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_data TEXT NOT NULL DEFAULT '',
  is_client INTEGER NOT NULL DEFAULT 1,
  is_seller INTEGER NOT NULL DEFAULT 1,
  is_company INTEGER NOT NULL DEFAULT 0,
  business_name TEXT NOT NULL DEFAULT '',
  seller_description TEXT NOT NULL DEFAULT '',
  skills_json TEXT NOT NULL DEFAULT '[]',
  categories_json TEXT NOT NULL DEFAULT '[]',
  availability TEXT NOT NULL DEFAULT 'available',
  response_time TEXT NOT NULL DEFAULT '24h',
  hourly_rate_fcfa INTEGER NOT NULL DEFAULT 0,
  payout_method TEXT NOT NULL DEFAULT 'wave',
  payout_reference_masked TEXT NOT NULL DEFAULT '',
  withdrawal_prefs_json TEXT NOT NULL DEFAULT '{}',
  service_terms TEXT NOT NULL DEFAULT '',
  profile_visibility TEXT NOT NULL DEFAULT 'public',
  theme_pref TEXT NOT NULL DEFAULT 'dark',
  text_size TEXT NOT NULL DEFAULT 'normal',
  preferred_language TEXT NOT NULL DEFAULT 'fr',
  preferred_currency TEXT NOT NULL DEFAULT 'XOF',
  timezone TEXT NOT NULL DEFAULT 'Africa/Dakar',
  notif_prefs_json TEXT NOT NULL DEFAULT '{"orders":true,"messages":true,"payments":true,"security":true,"missions":true,"email":true,"inApp":true}',
  privacy_consents_json TEXT NOT NULL DEFAULT '{"analytics":false,"marketing":false,"publicProfile":true}',
  deletion_requested_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mf_services (
  id TEXT PRIMARY KEY,
  seller_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  price_fcfa INTEGER NOT NULL CHECK (price_fcfa >= 0),
  currency TEXT NOT NULL DEFAULT 'XOF',
  delivery_days INTEGER NOT NULL DEFAULT 3,
  image_url TEXT NOT NULL DEFAULT '',
  conditions TEXT NOT NULL DEFAULT '',
  availability_status TEXT NOT NULL DEFAULT 'available',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_services_seller ON mf_services (seller_user_id);
CREATE INDEX IF NOT EXISTS idx_mf_services_cat_status ON mf_services (category, status);

CREATE TABLE IF NOT EXISTS mf_favorites (
  user_id TEXT NOT NULL,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, item_type, item_id)
);

CREATE TABLE IF NOT EXISTS mf_missions (
  id TEXT PRIMARY KEY,
  company_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  budget_fcfa INTEGER NOT NULL CHECK (budget_fcfa >= 0),
  deadline_date TEXT NOT NULL DEFAULT '',
  required_skills_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open',
  selected_freelancer_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_missions_status ON mf_missions (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mf_missions_company ON mf_missions (company_user_id);

CREATE TABLE IF NOT EXISTS mf_mission_applications (
  id TEXT PRIMARY KEY,
  mission_id TEXT NOT NULL,
  freelancer_user_id TEXT NOT NULL,
  cover_letter TEXT NOT NULL,
  proposed_price_fcfa INTEGER NOT NULL CHECK (proposed_price_fcfa >= 0),
  estimated_days INTEGER NOT NULL DEFAULT 7,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (mission_id, freelancer_user_id)
);
CREATE INDEX IF NOT EXISTS idx_mf_apps_mission ON mf_mission_applications (mission_id);
CREATE INDEX IF NOT EXISTS idx_mf_apps_freelancer ON mf_mission_applications (freelancer_user_id);

CREATE TABLE IF NOT EXISTS mf_digital_products (
  id TEXT PRIMARY KEY,
  seller_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  product_type TEXT NOT NULL DEFAULT 'pdf',
  category TEXT NOT NULL DEFAULT 'Éducation',
  price_fcfa INTEGER NOT NULL CHECK (price_fcfa >= 0),
  image_url TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  file_mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  file_content_base64 TEXT NOT NULL DEFAULT '',
  download_limit INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_products_seller ON mf_digital_products (seller_user_id);
CREATE INDEX IF NOT EXISTS idx_mf_products_status ON mf_digital_products (status, created_at DESC);

CREATE TABLE IF NOT EXISTS mf_cart_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS mf_product_purchases (
  id TEXT PRIMARY KEY,
  buyer_user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  seller_user_id TEXT NOT NULL,
  amount_fcfa INTEGER NOT NULL,
  commission_fcfa INTEGER NOT NULL DEFAULT 0,
  payment_id TEXT,
  download_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_purchases_buyer ON mf_product_purchases (buyer_user_id);

CREATE TABLE IF NOT EXISTS mf_orders (
  id TEXT PRIMARY KEY,
  order_ref TEXT NOT NULL UNIQUE,
  buyer_user_id TEXT NOT NULL,
  seller_user_id TEXT NOT NULL,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT NOT NULL,
  amount_fcfa INTEGER NOT NULL CHECK (amount_fcfa >= 0),
  commission_fcfa INTEGER NOT NULL DEFAULT 0,
  seller_net_fcfa INTEGER NOT NULL DEFAULT 0,
  payment_provider TEXT NOT NULL DEFAULT 'wave',
  payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  brief TEXT NOT NULL DEFAULT '',
  delivery_note TEXT NOT NULL DEFAULT '',
  delivery_url TEXT NOT NULL DEFAULT '',
  promo_code TEXT NOT NULL DEFAULT '',
  discount_fcfa INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mf_orders_buyer ON mf_orders (buyer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mf_orders_seller ON mf_orders (seller_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mf_reviews (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE,
  reviewer_user_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  service_id TEXT,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_reviews_target ON mf_reviews (target_user_id);

CREATE TABLE IF NOT EXISTS mf_wallet_accounts (
  user_id TEXT PRIMARY KEY,
  available_fcfa INTEGER NOT NULL DEFAULT 0,
  pending_fcfa INTEGER NOT NULL DEFAULT 0,
  total_earned_fcfa INTEGER NOT NULL DEFAULT 0,
  total_spent_fcfa INTEGER NOT NULL DEFAULT 0,
  total_commission_fcfa INTEGER NOT NULL DEFAULT 0,
  total_refunded_fcfa INTEGER NOT NULL DEFAULT 0,
  total_withdrawn_fcfa INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mf_wallet_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  order_id TEXT,
  withdrawal_id TEXT,
  entry_type TEXT NOT NULL,
  amount_fcfa INTEGER NOT NULL,
  balance_after_fcfa INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'XOF',
  reference TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_ledger_user ON mf_wallet_ledger (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mf_withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  method TEXT NOT NULL,
  amount_fcfa INTEGER NOT NULL CHECK (amount_fcfa > 0),
  destination_masked TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested',
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  processed_at TEXT,
  processed_by_user_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_mf_withdrawals_user ON mf_withdrawals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mf_withdrawals_status ON mf_withdrawals (status, created_at DESC);

CREATE TABLE IF NOT EXISTS mf_conversations (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  mission_id TEXT,
  participant_a_id TEXT NOT NULL,
  participant_b_id TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  blocked_by_user_id TEXT,
  last_message_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_convs_a ON mf_conversations (participant_a_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_mf_convs_b ON mf_conversations (participant_b_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS mf_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  attachment_name TEXT NOT NULL DEFAULT '',
  attachment_url TEXT NOT NULL DEFAULT '',
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_msgs_conv ON mf_messages (conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS mf_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'account',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_page TEXT NOT NULL DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_notifs_user ON mf_notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mf_claims (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  reporter_user_id TEXT NOT NULL,
  against_user_id TEXT,
  category TEXT NOT NULL DEFAULT 'order',
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  resolution_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_claims_reporter ON mf_claims (reporter_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mf_reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mf_promotions (
  id TEXT PRIMARY KEY,
  seller_user_id TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  service_id TEXT,
  discount_pct INTEGER NOT NULL CHECK (discount_pct >= 1 AND discount_pct <= 90),
  max_uses INTEGER NOT NULL DEFAULT 50,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_promos_seller ON mf_promotions (seller_user_id);

CREATE TABLE IF NOT EXISTS mf_ai_usage (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  task_type TEXT NOT NULL,
  model TEXT NOT NULL,
  input_chars INTEGER NOT NULL DEFAULT 0,
  output_chars INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_ai_usage_user_time ON mf_ai_usage (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS mf_contact_messages (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mf_platform_audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_email TEXT NOT NULL DEFAULT '',
  action_type TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mf_audit_time ON mf_platform_audit_logs (created_at DESC);
