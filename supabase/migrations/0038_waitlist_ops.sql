-- 0038: running the waitlist from the Hub.
--
-- * profiles.approved_at — when an account was let in. Founding members are the first 100 approved
--   (lib/landing/launch.ts FOUNDING_OFFER), so the order has to be recorded, and nobody but the
--   database may write it: a trigger stamps it on approval and clears it on revoke, whatever the
--   caller sends (a browser can write its own profile row, so a client-supplied value is ignored).
-- * control_funnel() — the sign-up funnel for the Hub: signed up → confirmed → approved → rendered →
--   active this week. Reads auth.users (email confirmation), so SECURITY DEFINER, service_role only.
-- Idempotent.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS approved_at timestamptz;

-- Backfill before the trigger exists: accounts approved before 0038 count from when they joined.
DROP TRIGGER IF EXISTS trg_profiles_stamp_approved ON profiles;
UPDATE profiles SET approved_at = coalesce(created_at, now()) WHERE approved AND approved_at IS NULL;

-- Runs after trg_profiles_guard (triggers fire in name order), so it sees the approval the guard let
-- through, never one a browser tried to set on itself.
CREATE OR REPLACE FUNCTION profiles_stamp_approved() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.approved_at := CASE WHEN NEW.approved THEN now() END;
  ELSIF NEW.approved AND NOT OLD.approved THEN
    NEW.approved_at := now();
  ELSIF NOT NEW.approved THEN
    NEW.approved_at := NULL;
  ELSE
    NEW.approved_at := OLD.approved_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_stamp_approved
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION profiles_stamp_approved();

CREATE INDEX IF NOT EXISTS profiles_approved_at_idx ON profiles (approved_at) WHERE approved;

-- The funnel, operators excluded. "Rendered" counts model renders, not client-side edits.
CREATE OR REPLACE FUNCTION control_funnel()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH people AS (
    SELECT p.id, p.approved, p.created_at, u.email_confirmed_at
    FROM profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    WHERE p.tier IS DISTINCT FROM 'admin'
  ),
  renders AS (
    SELECT pr.user_id, max(rv.created_at) AS last_render
    FROM render_versions rv
    JOIN projects pr ON pr.id = rv.project_id
    WHERE rv.model_used IS DISTINCT FROM 'editor'
    GROUP BY pr.user_id
  )
  SELECT jsonb_build_object(
    'signed_up', count(*),
    'confirmed', count(*) FILTER (WHERE people.email_confirmed_at IS NOT NULL),
    'approved',  count(*) FILTER (WHERE people.approved),
    'rendered',  count(r.user_id) FILTER (WHERE people.approved),
    'active_7d', count(*) FILTER (WHERE people.approved AND r.last_render > now() - interval '7 days'),
    'waiting',   count(*) FILTER (WHERE NOT people.approved),
    'joined_7d', count(*) FILTER (WHERE people.created_at > now() - interval '7 days')
  )
  FROM people
  LEFT JOIN renders r ON r.user_id = people.id
$$;

REVOKE EXECUTE ON FUNCTION control_funnel() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION control_funnel() TO service_role;
