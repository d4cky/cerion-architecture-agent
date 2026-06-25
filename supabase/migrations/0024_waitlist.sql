-- Invite-only waitlist gate. New users land unapproved and see the waitlist page until an
-- admin approves them. The operator is always auto-promoted to admin + approved so a fresh
-- project (or a re-signup) can never lock the operator out.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS approved boolean NOT NULL DEFAULT false;

-- Backfill: admins + the operator are approved.
UPDATE profiles SET approved = true WHERE tier = 'admin';
UPDATE profiles SET tier = 'admin', approved = true WHERE lower(email) = 'uongduc3@gmail.com';

-- Trigger: force the operator email to admin + approved on every insert/update, so the
-- operator profile created on first sign-in to any project is correct without manual steps.
CREATE OR REPLACE FUNCTION profiles_operator_defaults() RETURNS trigger AS $$
BEGIN
  IF lower(NEW.email) = 'uongduc3@gmail.com' THEN
    NEW.tier := 'admin';
    NEW.approved := true;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_operator_defaults ON profiles;
CREATE TRIGGER trg_profiles_operator_defaults
  BEFORE INSERT OR UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION profiles_operator_defaults();
