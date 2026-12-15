-- NEXUS AI GATEWAY — Migration 0014
-- Adds user language, timezone, date format, and preferred currency persistence (non-destructive)

ALTER TABLE user_profiles ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'fr';
ALTER TABLE user_profiles ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Africa/Dakar';
ALTER TABLE user_profiles ADD COLUMN date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY';
ALTER TABLE user_profiles ADD COLUMN preferred_currency TEXT NOT NULL DEFAULT 'XOF';

CREATE INDEX IF NOT EXISTS idx_user_profiles_language ON user_profiles (preferred_language);
