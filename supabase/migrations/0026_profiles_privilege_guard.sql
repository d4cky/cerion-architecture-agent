-- Prevent privilege self-escalation on profiles.
--
-- The RLS policy own_profile (0002) is FOR ALL ... WITH CHECK (auth.uid() = id). WITH CHECK
-- only limits WHICH ROW a user may write — not which columns — so a signed-in user could,
-- with the public anon key, run:
--     supabase.from('profiles').update({ tier: 'admin', approved: true }).eq('id', <self>)
-- and grant themselves:
--   - tier='admin'  -> effectiveUserCap() = Infinity (uncapped spend on the operator FAL_KEY)
--                      and passes the /admin middleware gate + requireAdmin() API gate
--   - approved=true -> bypasses the invite-only waitlist
--
-- Fix: a BEFORE trigger pins tier/approved to trusted values for any NON service-role caller
-- (the browser's authenticated/anon roles). The server's service-role paths — admin approvals
-- (/api/admin/waitlist) and the cron worker — are unaffected. The user-set daily_spend_cap_usd
-- flow (/api/limits, authenticated role) still works because this trigger never touches that
-- column. Supersedes profiles_operator_defaults (0024), keeping its operator auto-promotion.

CREATE OR REPLACE FUNCTION profiles_guard() RETURNS trigger AS $$
BEGIN
  -- auth.role() reflects the request's key: 'service_role' for the server, 'authenticated'/'anon'
  -- for the browser. Only the server may set privilege columns.
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    IF TG_OP = 'UPDATE' THEN
      NEW.tier     := OLD.tier;      -- ignore any client-supplied change
      NEW.approved := OLD.approved;
    ELSIF TG_OP = 'INSERT' THEN
      NEW.tier     := 'trial';       -- new rows always start un-privileged
      NEW.approved := false;
    END IF;
  END IF;

  -- Operator is always admin + approved (survives a fresh profile row on first sign-in).
  IF lower(NEW.email) = 'uongduc3@gmail.com' THEN
    NEW.tier     := 'admin';
    NEW.approved := true;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Replace the old operator-only trigger with the combined guard.
DROP TRIGGER IF EXISTS trg_profiles_operator_defaults ON profiles;
DROP TRIGGER IF EXISTS trg_profiles_guard ON profiles;
CREATE TRIGGER trg_profiles_guard
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION profiles_guard();
