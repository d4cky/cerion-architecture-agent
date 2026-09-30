-- Identity sync: make "every auth user has exactly one profile, with a current email" a database
-- invariant instead of something two apps repair on their read paths.
--
-- Before this, the profile row was created lazily by an upsert in app/(app)/layout.tsx on every
-- page render, and cerion-hub's GET /api/control/users wrote any missing rows (and rewrote stale
-- emails) as a side effect of listing users. Two writers, one of them a read path. Now:
--   * AFTER INSERT ON auth.users  → create the profile in the same transaction as the account.
--   * AFTER UPDATE OF email       → keep profiles.email in step with Auth.
--   * backfill both for existing rows.
-- See docs/ACCOUNTS_AND_USAGE.md §3.

-- ── Operator-controlled: approve new sign-ups automatically ─────────────────────────────────────
-- Off by default = the existing invite-only behaviour (new users land on /waitlist). Flipped from
-- cerion-hub → Control → Site Status. Read by the sign-up trigger below.
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS auto_approve_signups boolean NOT NULL DEFAULT false;

-- ── Case-insensitive email lookup (cerion-hub finds users by email without scanning Auth) ──────
CREATE INDEX IF NOT EXISTS profiles_email_lower_idx ON profiles (lower(email));

-- ── Privilege guard, rewritten to trust server-side definer functions ────────────────────────────
-- 0026 pinned tier/approved for every caller that wasn't the service role. That also caught the
-- sign-up trigger (it runs inside Supabase Auth's connection, which carries no JWT role), so it
-- could never honour auto_approve_signups. The untrusted callers are exactly the browser roles, so
-- pin for those. `current_user` covers PostgREST's role switch; auth.role() is checked too in case
-- a request ever arrives with claims under a different database role.
CREATE OR REPLACE FUNCTION profiles_guard() RETURNS trigger AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') OR auth.role() IN ('anon', 'authenticated') THEN
    IF TG_OP = 'UPDATE' THEN
      NEW.tier     := OLD.tier;
      NEW.approved := OLD.approved;
    ELSIF TG_OP = 'INSERT' THEN
      NEW.tier     := 'trial';
      NEW.approved := false;
    END IF;
  END IF;

  -- Operator is always admin + approved (unchanged from 0024/0026).
  IF lower(NEW.email) = 'uongduc3@gmail.com' THEN
    NEW.tier     := 'admin';
    NEW.approved := true;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ── Sign-up → profile ────────────────────────────────────────────────────────────────────────────
-- SECURITY DEFINER so it can write profiles regardless of the Auth connection's role. Idempotent
-- (ON CONFLICT DO NOTHING) so it composes with cerion-hub's service-role upsert of tier/approved.
-- It never blocks a sign-up: a failure here is logged and the app's insert-if-missing fallback
-- (layout) plus the Hub's drift check cover the gap, which beats refusing the account.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auto boolean;
BEGIN
  SELECT auto_approve_signups INTO v_auto FROM site_settings WHERE id = true;
  INSERT INTO profiles (id, email, tier, approved)
  VALUES (NEW.id, NEW.email, 'trial', coalesce(v_auto, false))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_new_auth_user(%): %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ── Email change → profile email ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_auth_user_email_change() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE profiles SET email = NEW.email WHERE id = NEW.id AND email IS DISTINCT FROM NEW.email;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_auth_user_email_change(%): %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
CREATE TRIGGER on_auth_user_email_changed
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  WHEN (OLD.email IS DISTINCT FROM NEW.email)
  EXECUTE FUNCTION public.handle_auth_user_email_change();

-- Neither trigger function is meant to be called directly.
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_auth_user_email_change() FROM PUBLIC, anon, authenticated;

-- ── Backfill ─────────────────────────────────────────────────────────────────────────────────────
-- Accounts that signed up but never opened the app have no profile yet; give them one (unapproved,
-- trial — exactly what the lazy upsert would have produced). Then correct any stale emails.
INSERT INTO profiles (id, email)
SELECT u.id, u.email
FROM auth.users u
LEFT JOIN profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

UPDATE profiles p
SET email = u.email
FROM auth.users u
WHERE u.id = p.id AND p.email IS DISTINCT FROM u.email;

-- ── A user may read and edit their own profile, but not delete it ───────────────────────────────
-- 0002's own_profile was FOR ALL, which let the browser DELETE its own row — cascading away every
-- project, and on the next page load the lazy re-insert landed the account back on the waitlist.
-- Account deletion goes through the Auth admin API (app/api/account DELETE), which cascades.
DROP POLICY IF EXISTS own_profile ON profiles;
DROP POLICY IF EXISTS own_profile_select ON profiles;
DROP POLICY IF EXISTS own_profile_insert ON profiles;
DROP POLICY IF EXISTS own_profile_update ON profiles;
CREATE POLICY own_profile_select ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY own_profile_insert ON profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY own_profile_update ON profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
