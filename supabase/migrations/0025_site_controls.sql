-- Global site controls, written by the operator console (cerion-hub → Product → Control) and
-- read by the app on entry. Two tables:
--   site_settings  — a single locked row (maintenance mode, signups switch, announcement banner)
--   feature_flags  — key/enabled toggles the app can consult to gate specific capabilities

-- ── site_settings: exactly one row, pinned by a boolean primary key (id = true) ───────────────
CREATE TABLE IF NOT EXISTS site_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  maintenance_mode boolean NOT NULL DEFAULT false,
  maintenance_message text,
  signups_open boolean NOT NULL DEFAULT true,
  banner_message text,
  banner_level text NOT NULL DEFAULT 'info' CHECK (banner_level IN ('info', 'warning', 'critical')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- ── feature_flags: simple key/enabled toggles ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── RLS: anyone may READ controls ────────────────────────────────────────────────────────────
-- The app reads these on every page, and the login page reads `signups_open` BEFORE auth, so
-- SELECT must be open to anon + authenticated. There are NO write policies: with RLS enabled,
-- writes are denied to anon/authenticated by default and only the service-role key (used by the
-- operator console) can mutate these rows.
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE feature_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS site_settings_read ON site_settings;
CREATE POLICY site_settings_read ON site_settings FOR SELECT USING (true);

DROP POLICY IF EXISTS feature_flags_read ON feature_flags;
CREATE POLICY feature_flags_read ON feature_flags FOR SELECT USING (true);

-- ── Seed representative flags so the console starts non-empty (operator can edit/delete) ───────
INSERT INTO feature_flags (key, enabled, description) VALUES
  ('four_k_render', true, 'Enable the Enhance-to-4K action on the project canvas'),
  ('collaboration', true, 'Enable realtime presence, live cursors, and comments')
ON CONFLICT (key) DO NOTHING;
