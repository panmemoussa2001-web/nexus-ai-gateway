-- NEXUS AI GATEWAY — Migration 0004: Multi-Payment Methods & Official Senegal Providers
-- Preserves all existing data cleanly (safe additive column + index).

ALTER TABLE payments ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'wave';

CREATE INDEX IF NOT EXISTS idx_payments_method_provider_status
  ON payments(payment_method, provider, status);
