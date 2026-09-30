-- 0035: plan-included tools.
--
-- Structural Lines, Structural Depth, Surgical Fill and 4K Enhance run on the plan instead of the
-- daily budget, up to a daily allowance per tier (tier_limits.included_daily; NULL = unlimited,
-- 0 = none). Past the allowance they fall back to the budget at their normal price, so work never
-- simply stops. An included run is still a ledger row — the operator's cost view and the global
-- backstop see every dollar — but flagged `included`, so it never counts toward the user's spend.
--
-- The app decides which models are included (lib/engine/models/registry.ts `includedInPlan`) and
-- calls spend_reserve_included for them; everything else keeps using spend_reserve.
-- Idempotent.

ALTER TABLE spend_ledger ADD COLUMN IF NOT EXISTS included boolean NOT NULL DEFAULT false;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'tier_limits' AND column_name = 'included_daily') THEN
    ALTER TABLE tier_limits ADD COLUMN included_daily integer CHECK (included_daily IS NULL OR included_daily >= 0);
    -- Seeded once, when the column arrives; after that the Hub owns these numbers.
    UPDATE tier_limits SET included_daily = CASE tier WHEN 'trial' THEN 3 WHEN 'paid' THEN 25 ELSE NULL END;
  END IF;
END $$;

-- The user's allowance for today: NULL = unlimited (admin, or a tier set to unlimited), a tier with
-- no tier_limits row gets 0 (fail closed, like spend_effective_cap).
CREATE OR REPLACE FUNCTION spend_included_limit(p_tier user_tier)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_tier = 'admin' THEN NULL
    WHEN NOT EXISTS (SELECT 1 FROM tier_limits WHERE tier = p_tier) THEN 0
    ELSE (SELECT included_daily FROM tier_limits WHERE tier = p_tier)
  END
$$;

-- ── Status: spent excludes included runs; the allowance is reported alongside ─────────────────────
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
BEGIN
  SELECT coalesce(p.tier, 'trial'), p.daily_spend_cap_usd, coalesce(p.approved, false)
    INTO v_tier, v_self, v_approved
    FROM profiles p WHERE p.id = p_user;
  v_tier := coalesce(v_tier, 'trial');

  SELECT CASE WHEN v_tier = 'admin' THEN NULL ELSE coalesce((SELECT daily_cap_usd FROM tier_limits WHERE tier = v_tier), 0) END
    INTO v_tier_cap;
  SELECT label INTO v_label FROM tier_limits WHERE tier = v_tier;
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
    'day_start', v_day,
    'resets_at', v_day + interval '1 day'
  );
END;
$$;

CREATE OR REPLACE FUNCTION spend_status_many(p_users uuid[])
RETURNS TABLE (user_id uuid, tier user_tier, cap numeric, spent numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id,
         p.tier,
         spend_effective_cap(p.tier, p.daily_spend_cap_usd),
         coalesce((SELECT sum(l.cost_usd) FROM spend_ledger l
                   WHERE l.user_id = p.id AND l.created_at >= spend_day_start() AND l.released_at IS NULL AND NOT l.included), 0)
  FROM profiles p
  WHERE p.id = ANY(p_users)
$$;

-- ── Metered reservations: unchanged rule, but included runs don't count toward the user's cap ─────
CREATE OR REPLACE FUNCTION spend_reserve(
  p_user   uuid,
  p_cost   numeric,
  p_kind   text,
  p_model  text DEFAULT NULL,
  p_target text DEFAULT NULL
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
  v_self   numeric;
  v_cap    numeric;
  v_spent  numeric;
  v_gcap   numeric;
  v_gspent numeric;
  v_id     uuid;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'spend_reserve: user required';
  END IF;
  IF p_cost IS NULL OR p_cost < 0 OR p_cost = 'NaN'::numeric THEN
    RAISE EXCEPTION 'spend_reserve: invalid cost %', p_cost;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('cerion.spend:' || v_day::text, 0));

  SELECT coalesce(p.tier, 'trial'), p.daily_spend_cap_usd INTO v_tier, v_self
    FROM profiles p WHERE p.id = p_user;
  v_tier := coalesce(v_tier, 'trial');
  v_cap  := spend_effective_cap(v_tier, v_self);

  SELECT daily_spend_cap_global_usd INTO v_gcap FROM site_settings WHERE id = true;
  SELECT coalesce(sum(cost_usd), 0) INTO v_gspent
    FROM spend_ledger WHERE created_at >= v_day AND released_at IS NULL;
  IF v_gcap IS NOT NULL AND (v_gspent >= v_gcap OR v_gspent + p_cost > v_gcap) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'spend_cap_exceeded_global',
      'spent', v_gspent, 'cap', v_gcap, 'cost', p_cost, 'resets_at', v_day + interval '1 day');
  END IF;

  SELECT coalesce(sum(cost_usd), 0) INTO v_spent
    FROM spend_ledger WHERE user_id = p_user AND created_at >= v_day AND released_at IS NULL AND NOT included;
  IF v_cap IS NOT NULL AND (v_spent >= v_cap OR v_spent + p_cost > v_cap) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'spend_cap_exceeded_per_user',
      'spent', v_spent, 'cap', v_cap, 'cost', p_cost, 'resets_at', v_day + interval '1 day');
  END IF;

  INSERT INTO spend_ledger (user_id, kind, cost_usd, model, request_target)
  VALUES (p_user, p_kind, p_cost, p_model, p_target)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'spent', v_spent + p_cost, 'cap', v_cap,
    'cost', p_cost, 'resets_at', v_day + interval '1 day');
END;
$$;

-- ── Included reservations: count against the allowance, never the user's budget ─────────────────
-- Same critical section as spend_reserve (so a burst of parallel tool runs can't overshoot the
-- allowance either), same global backstop. Refuses with 'included_exhausted' when today's allowance
-- is used up — the caller then books the run against the budget instead.
CREATE OR REPLACE FUNCTION spend_reserve_included(
  p_user   uuid,
  p_cost   numeric,
  p_kind   text,
  p_model  text DEFAULT NULL,
  p_target text DEFAULT NULL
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
  v_limit  integer;
  v_used   integer;
  v_gcap   numeric;
  v_gspent numeric;
  v_id     uuid;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'spend_reserve_included: user required';
  END IF;
  IF p_cost IS NULL OR p_cost < 0 OR p_cost = 'NaN'::numeric THEN
    RAISE EXCEPTION 'spend_reserve_included: invalid cost %', p_cost;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('cerion.spend:' || v_day::text, 0));

  SELECT coalesce(p.tier, 'trial') INTO v_tier FROM profiles p WHERE p.id = p_user;
  v_tier  := coalesce(v_tier, 'trial');
  v_limit := spend_included_limit(v_tier);

  SELECT daily_spend_cap_global_usd INTO v_gcap FROM site_settings WHERE id = true;
  SELECT coalesce(sum(cost_usd), 0) INTO v_gspent
    FROM spend_ledger WHERE created_at >= v_day AND released_at IS NULL;
  IF v_gcap IS NOT NULL AND (v_gspent >= v_gcap OR v_gspent + p_cost > v_gcap) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'spend_cap_exceeded_global',
      'spent', v_gspent, 'cap', v_gcap, 'cost', p_cost, 'resets_at', v_day + interval '1 day');
  END IF;

  SELECT count(*) INTO v_used
    FROM spend_ledger WHERE user_id = p_user AND created_at >= v_day AND released_at IS NULL AND included;
  IF v_limit IS NOT NULL AND v_used >= v_limit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'included_exhausted',
      'used', v_used, 'limit', v_limit, 'resets_at', v_day + interval '1 day');
  END IF;

  INSERT INTO spend_ledger (user_id, kind, cost_usd, model, request_target, included)
  VALUES (p_user, p_kind, p_cost, p_model, p_target, true)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'included', true, 'used', v_used + 1, 'limit', v_limit,
    'resets_at', v_day + interval '1 day');
END;
$$;

-- Server-only, like every spend_* function (0030, 0034).
REVOKE EXECUTE ON FUNCTION spend_included_limit(user_tier)                            FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_reserve_included(uuid, numeric, text, text, text)    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_status(uuid)                                         FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_status_many(uuid[])                                  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_reserve(uuid, numeric, text, text, text)             FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION spend_included_limit(user_tier)                            TO service_role;
GRANT  EXECUTE ON FUNCTION spend_reserve_included(uuid, numeric, text, text, text)    TO service_role;
GRANT  EXECUTE ON FUNCTION spend_status(uuid)                                         TO service_role;
GRANT  EXECUTE ON FUNCTION spend_status_many(uuid[])                                  TO service_role;
GRANT  EXECUTE ON FUNCTION spend_reserve(uuid, numeric, text, text, text)             TO service_role;
