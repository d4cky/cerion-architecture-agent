-- Subscription tier shown in account/UI. Billing isn't wired yet, so this is a
-- simple per-profile field defaulting to the Studio plan.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'studio';
