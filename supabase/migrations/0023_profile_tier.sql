-- Free-trial / paid / admin tier. Drives the daily spend cap selector (see lib/usage/limits.ts):
--   trial -> DAILY_SPEND_CAP_PER_USER_USD (default $0.50)
--   paid  -> DAILY_SPEND_CAP_PAID_USD     (default $5)
--   admin -> uncapped (operator)
-- A user-set daily_spend_cap_usd (Account -> Usage) can only LOWER the tier ceiling, never raise it.
DO $$ BEGIN
  CREATE TYPE user_tier AS ENUM ('trial', 'paid', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS tier user_tier NOT NULL DEFAULT 'trial';

-- Backfill: operator -> admin, everyone else stays trial (the column default).
UPDATE profiles SET tier = 'admin' WHERE lower(email) = 'uongduc3@gmail.com';

-- Admin reads in /api/admin/usage need an index for the recent-events and per-user rollups.
CREATE INDEX IF NOT EXISTS events_created_idx ON events(created_at);
CREATE INDEX IF NOT EXISTS render_versions_created_idx ON render_versions(created_at);
