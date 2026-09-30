-- 0036: credits and plans.
--
-- Users see and spend credits, never dollars. Every run has a credit price the app sets
-- (lib/engine/models/registry.ts `credits`), and every plan grants credits per period:
--   trial  — a one-off grant ('once') that never refills;
--   Studio — a monthly grant that refills on the 1st (UTC).
-- Dollars stay on the ledger for the operator: cost_usd, the Hub's cost views and the service-wide
-- daily backstop. Plan-included tools keep their daily allowance (0035) and cost no credits while
-- it lasts.
--
-- Credits are counted per plan (`spend_ledger.plan`), so upgrading from the trial starts the Studio
-- month fresh instead of subtracting what the trial used.
--
-- Backward-compatible: spend_reserve and spend_status keep their daily USD rule for code that
-- predates credits; the credit functions are new. Idempotent.

ALTER TABLE spend_ledger ADD COLUMN IF NOT EXISTS credits integer NOT NULL DEFAULT 0 CHECK (credits >= 0);
ALTER TABLE spend_ledger ADD COLUMN IF NOT EXISTS plan user_tier;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'tier_limits' AND column_name = 'credits') THEN
    ALTER TABLE tier_limits
      ADD COLUMN credits integer CHECK (credits IS NULL OR credits >= 0),
      ADD COLUMN credit_period text NOT NULL DEFAULT 'month' CHECK (credit_period IN ('month', 'once')),
      ADD COLUMN price_usd_month numeric(10, 2) CHECK (price_usd_month IS NULL OR price_usd_month >= 0);
    -- Seeded once, when the columns arrive; after that the Hub owns these numbers.
    -- Trial: $5 of usage, once (500 credits); precision tools use credits too, so a trial's cost
    -- stays bounded. Studio: $19 a month, 600 credits, plus 3 included tool runs a day.
    UPDATE tier_limits SET credits = 500, credit_period = 'once', price_usd_month = 0, included_daily = 0 WHERE tier = 'trial';
    UPDATE tier_limits SET credits = 600, credit_period = 'month', price_usd_month = 19, included_daily = 3 WHERE tier = 'paid';
    UPDATE tier_limits SET credits = NULL, credit_period = 'month', price_usd_month = NULL WHERE tier = 'admin';
    -- The stock descriptions talked about daily budgets; replace them only if nobody edited them.
    UPDATE tier_limits SET description = 'Try every workflow — no card, and the credits never expire.'
      WHERE tier = 'trial' AND description = 'Try every workflow at draft resolution.';
    UPDATE tier_limits SET description = 'For real project work: fresh credits every month, precision tools included.'
      WHERE tier = 'paid' AND description = 'Daily headroom for real project work.';
    UPDATE tier_limits SET description = 'Unlimited. Internal accounts only.'
      WHERE tier = 'admin' AND description = 'Uncapped. Internal accounts only.';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS spend_ledger_user_plan_created_idx ON spend_ledger (user_id, plan, created_at);

-- Start of the current credit period: the 1st of this month (UTC), or forever for a one-off grant.
CREATE OR REPLACE FUNCTION spend_credit_period_start(p_period text)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE WHEN p_period = 'once' THEN '-infinity'::timestamptz
              ELSE date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' END
$$;

-- When the current grant refills; NULL for a one-off grant.
CREATE OR REPLACE FUNCTION spend_credit_resets_at(p_period text)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE WHEN p_period = 'once' THEN NULL
              ELSE spend_credit_period_start(p_period) + interval '1 month' END
$$;

-- A plan's credit grant: NULL = unlimited (admin, or a plan set to unlimited); a tier with no
-- tier_limits row gets 0 (fail closed, like spend_effective_cap).
CREATE OR REPLACE FUNCTION spend_credit_limit(p_tier user_tier)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_tier = 'admin' THEN NULL
    WHEN NOT EXISTS (SELECT 1 FROM tier_limits WHERE tier = p_tier) THEN 0
    ELSE (SELECT credits FROM tier_limits WHERE tier = p_tier)
  END
$$;

-- Credits this user has used on this plan in the current period.
CREATE OR REPLACE FUNCTION spend_credits_used(p_user uuid, p_tier user_tier, p_period text)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT coalesce(sum(credits), 0)::integer FROM spend_ledger
  WHERE user_id = p_user AND plan = p_tier AND released_at IS NULL
    AND created_at >= spend_credit_period_start(p_period)
$$;

-- ── Status: the daily USD fields stay for older code; credits are added alongside ───────────────
CREATE OR REPLACE FUNCTION spend_status(p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day      timestamptz := spend_day_start();
  v_tier     user_tier;
  v_self     numeric;
  v_approved boolean;
  v_tier_cap numeric;
  v_label    text;
  v_cap      numeric;
  v_spent    numeric;
  v_gcap     numeric;
  v_gspent   numeric;
  v_inc_used integer;
  v_period   text;
BEGIN
  SELECT coalesce(p.tier, 'trial'), p.daily_spend_cap_usd, coalesce(p.approved, false)
    INTO v_tier, v_self, v_approved
    FROM profiles p WHERE p.id = p_user;
  v_tier := coalesce(v_tier, 'trial');

  SELECT CASE WHEN v_tier = 'admin' THEN NULL ELSE coalesce((SELECT daily_cap_usd FROM tier_limits WHERE tier = v_tier), 0) END
    INTO v_tier_cap;
  SELECT label, credit_period INTO v_label, v_period FROM tier_limits WHERE tier = v_tier;
  v_period := coalesce(v_period, 'month');
  v_cap := spend_effective_cap(v_tier, v_self);

  SELECT coalesce(sum(cost_usd), 0) INTO v_spent
    FROM spend_ledger WHERE user_id = p_user AND created_at >= v_day AND released_at IS NULL AND NOT included;
  SELECT count(*) INTO v_inc_used
    FROM spend_ledger WHERE user_id = p_user AND created_at >= v_day AND released_at IS NULL AND included;
  SELECT daily_spend_cap_global_usd INTO v_gcap FROM site_settings WHERE id = true;
  SELECT coalesce(sum(cost_usd), 0) INTO v_gspent
    FROM spend_ledger WHERE created_at >= v_day AND released_at IS NULL;

  RETURN jsonb_build_object(
    'tier', v_tier,
    'label', v_label,
    'approved', coalesce(v_approved, false),
    'tier_cap', v_tier_cap,
    'self_cap', v_self,
    'cap', v_cap,
    'spent', v_spent,
    'global_cap', v_gcap,
    'global_spent', v_gspent,
    'included_used', v_inc_used,
    'included_limit', spend_included_limit(v_tier),
    'credits_used', spend_credits_used(p_user, v_tier, v_period),
    'credits_limit', spend_credit_limit(v_tier),
    'credit_period', v_period,
    'credits_resets_at', spend_credit_resets_at(v_period),
    'day_start', v_day,
    'resets_at', v_day + interval '1 day'
  );
END;
$$;

-- The Hub's user list: adds this period's credits. (Return type changes, so drop and recreate.)
DROP FUNCTION IF EXISTS spend_status_many(uuid[]);
CREATE FUNCTION spend_status_many(p_users uuid[])
RETURNS TABLE (user_id uuid, tier user_tier, cap numeric, spent numeric, credits_used integer, credits_limit integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id,
         p.tier,
         spend_effective_cap(p.tier, p.daily_spend_cap_usd),
         coalesce((SELECT sum(l.cost_usd) FROM spend_ledger l
                   WHERE l.user_id = p.id AND l.created_at >= spend_day_start() AND l.released_at IS NULL AND NOT l.included), 0),
         spend_credits_used(p.id, p.tier, coalesce((SELECT t.credit_period FROM tier_limits t WHERE t.tier = p.tier), 'month')),
         spend_credit_limit(p.tier)
  FROM profiles p
  WHERE p.id = ANY(p_users)
$$;

-- ── Credit reservations ──────────────────────────────────────────────────────────────────────────
-- Books `p_credits` against the user's plan and `p_cost` (dollars) against the service-wide daily
-- backstop, atomically. Takes the same day lock as every reservation (the backstop is a daily sum),
-- then this user's lock: credits span days, so the day lock alone wouldn't serialise two of the
-- user's requests either side of midnight. Every reservation takes the day lock first, so the
-- order is consistent and can't deadlock.
CREATE OR REPLACE FUNCTION spend_reserve_credits(
  p_user    uuid,
  p_cost    numeric,
  p_credits integer,
  p_kind    text,
  p_model   text DEFAULT NULL,
  p_target  text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day    timestamptz := spend_day_start();
  v_tier   user_tier;
  v_period text;
  v_limit  integer;
  v_used   integer;
  v_gcap   numeric;
  v_gspent numeric;
  v_id     uuid;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'spend_reserve_credits: user required';
  END IF;
  IF p_cost IS NULL OR p_cost < 0 OR p_cost = 'NaN'::numeric THEN
    RAISE EXCEPTION 'spend_reserve_credits: invalid cost %', p_cost;
  END IF;
  IF p_credits IS NULL OR p_credits < 0 THEN
    RAISE EXCEPTION 'spend_reserve_credits: invalid credits %', p_credits;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('cerion.spend:' || v_day::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('cerion.credits:' || p_user::text, 0));

  SELECT coalesce(p.tier, 'trial') INTO v_tier FROM profiles p WHERE p.id = p_user;
  v_tier := coalesce(v_tier, 'trial');
  SELECT credit_period INTO v_period FROM tier_limits WHERE tier = v_tier;
  v_period := coalesce(v_period, 'month');

  SELECT daily_spend_cap_global_usd INTO v_gcap FROM site_settings WHERE id = true;
  SELECT coalesce(sum(cost_usd), 0) INTO v_gspent
    FROM spend_ledger WHERE created_at >= v_day AND released_at IS NULL;
  IF v_gcap IS NOT NULL AND (v_gspent >= v_gcap OR v_gspent + p_cost > v_gcap) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'spend_cap_exceeded_global',
      'spent', v_gspent, 'cap', v_gcap, 'cost', p_cost, 'resets_at', v_day + interval '1 day');
  END IF;

  v_limit := spend_credit_limit(v_tier);
  v_used  := spend_credits_used(p_user, v_tier, v_period);
  IF v_limit IS NOT NULL AND (v_used >= v_limit OR v_used + p_credits > v_limit) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'credits_exhausted',
      'used', v_used, 'limit', v_limit, 'credits', p_credits, 'period', v_period,
      'resets_at', spend_credit_resets_at(v_period));
  END IF;

  INSERT INTO spend_ledger (user_id, kind, cost_usd, credits, plan, model, request_target)
  VALUES (p_user, p_kind, p_cost, p_credits, v_tier, p_model, p_target)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'used', v_used + p_credits, 'limit', v_limit,
    'credits', p_credits, 'period', v_period, 'resets_at', spend_credit_resets_at(v_period));
END;
$$;

-- Settle a credit reservation down to what the run actually used: a headless CAD render reserves
-- its worst case (every model it might call) and is charged only for the models that produced an
-- image. Only ever lowers the charge.
CREATE OR REPLACE FUNCTION spend_settle_credits(p_id uuid, p_credits integer)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH s AS (
    UPDATE spend_ledger SET credits = least(credits, greatest(p_credits, 0))
    WHERE id = p_id AND released_at IS NULL AND p_credits IS NOT NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM s)
$$;

-- Server-only, like every spend_* function.
REVOKE EXECUTE ON FUNCTION spend_credit_period_start(text)                                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_credit_resets_at(text)                                       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_credit_limit(user_tier)                                      FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_credits_used(uuid, user_tier, text)                          FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_reserve_credits(uuid, numeric, integer, text, text, text)    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_settle_credits(uuid, integer)                                FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_status(uuid)                                                 FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_status_many(uuid[])                                          FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION spend_credit_period_start(text)                                    TO service_role;
GRANT  EXECUTE ON FUNCTION spend_credit_resets_at(text)                                       TO service_role;
GRANT  EXECUTE ON FUNCTION spend_credit_limit(user_tier)                                      TO service_role;
GRANT  EXECUTE ON FUNCTION spend_credits_used(uuid, user_tier, text)                          TO service_role;
GRANT  EXECUTE ON FUNCTION spend_reserve_credits(uuid, numeric, integer, text, text, text)    TO service_role;
GRANT  EXECUTE ON FUNCTION spend_settle_credits(uuid, integer)                                TO service_role;
GRANT  EXECUTE ON FUNCTION spend_status(uuid)                                                 TO service_role;
GRANT  EXECUTE ON FUNCTION spend_status_many(uuid[])                                          TO service_role;
