-- 0037: waitlist-first launch.
--
-- While sign-ups land on the waitlist (auto-approve off), two things help both sides:
--   * the person waiting sees their place in line;
--   * we ask which plan they'd pick at launch, and who would pay. That's willingness-to-pay data
--     before billing exists (docs/PRICING.md §4), and the Hub shows it per user.
-- The answer lives on the user's own profile row: the own_profile_update policy (0029) already lets
-- a user write their row, and profiles_guard pins tier/approved, so these columns need no new grant.
-- Idempotent.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS plan_interest text
  CHECK (plan_interest IS NULL OR plan_interest IN ('student', 'solo', 'studio', 'team', 'unsure'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS payer text
  CHECK (payer IS NULL OR payer IN ('me', 'firm'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS interest_at timestamptz;

-- The signed-in user's place in line: 1 + the unapproved accounts that joined before them.
-- NULL once approved, or with no session. SECURITY DEFINER because RLS hides everyone else's row;
-- it returns one number about the caller and nothing about anyone else.
CREATE OR REPLACE FUNCTION waitlist_position()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN me.approved THEN NULL ELSE
    (SELECT count(*)::integer + 1 FROM profiles o
      WHERE NOT o.approved AND (o.created_at, o.id) < (me.created_at, me.id))
  END
  FROM profiles me
  WHERE me.id = auth.uid()
$$;

REVOKE EXECUTE ON FUNCTION waitlist_position() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION waitlist_position() TO authenticated, service_role;
