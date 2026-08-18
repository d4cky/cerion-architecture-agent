-- Push site_settings changes to already-open tabs via Supabase Realtime, instead of only picking
-- them up on the next navigation (when AppLayout re-runs getSiteSettings()). site_settings already
-- has a public SELECT policy (0025_site_controls.sql: `site_settings_read ... USING (true)`), and
-- Realtime postgres_changes subscriptions are authorized through that same RLS policy, so no new
-- policy is needed here — only enabling replication on the table.
--
-- feature_flags is intentionally left out: nothing in the app reads it yet (see lib/site/settings.ts),
-- so there's nothing for a live subscription to update.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'site_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE site_settings;
  END IF;
END $$;
