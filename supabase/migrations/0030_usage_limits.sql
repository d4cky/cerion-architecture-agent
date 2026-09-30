-- Usage limits in the database, and atomic spend reservations.
--
-- 1. tier_limits: the per-tier daily ceiling moves out of env vars into a table both apps read.
--    cerion-hub edits it (Control → Limits); the product enforces it; the landing page shows it.
--    The DAILY_SPEND_CAP_* env vars stay as the fallback the app uses until this is applied.
--    NOTE: seeded with the code defaults ($0.50 trial / $5 paid / $10 global). If production
--    overrides those env vars, set the same values in the Hub after applying this migration.
--
-- 2. spend_reserve / spend_release / spend_settle: the fal proxy used to sum the ledger, decide,
--    forward, and only then insert — so a Compare run's 2–4 parallel submits all saw the same
--    pre-run total and all passed. A reservation now checks `spent + cost <= cap` and inserts in
--    one critical section (a transaction-scoped advisory lock per UTC day), before forwarding.
--    A submit fal rejects is released; a headless render is settled to what it actually cost.
--
-- 3. spend_status / spend_status_many: the ONE computation of "tier, cap, spent, remaining" that
--    the product's usage meter, its gates and cerion-hub's user list all read.
-- See docs/ACCOUNTS_AND_USAGE.md §4.

-- ── Tier ceilings ────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tier_limits (
  tier          user_tier PRIMARY KEY,
  daily_cap_usd numeric(10, 2) CHECK (daily_cap_usd IS NULL OR daily_cap_usd >= 0), -- NULL = uncapped
  label         text NOT NULL,
  description   text,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

INSERT INTO tier_limits (tier, daily_cap_usd, label, description) VALUES
  ('trial', 0.50, 'Trial',    'Try every workflow at draft resolution.'),
  ('paid',  5.00, 'Studio',   'Daily headroom for real project work.'),
  ('admin', NULL, 'Operator', 'Uncapped. Internal accounts only.')
ON CONFLICT (tier) DO NOTHING;

-- Public read (the landing page shows the plans before sign-in); writes are service-role only.
ALTER TABLE tier_limits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tier_limits_read ON tier_limits;
CREATE POLICY tier_limits_read ON tier_limits FOR SELECT USING (true);

-- Global backstop across ALL users per UTC day. NULL = no backstop.
ALTER TABLE site_settings
  ADD COLUMN IF NOT EXISTS daily_spend_cap_global_usd numeric(10, 2) DEFAULT 10
  CHECK (daily_spend_cap_global_usd IS NULL OR daily_spend_cap_global_usd >= 0);

-- ── Ledger: reservations can be released (kept for audit) and linked to the fal request ─────────
ALTER TABLE spend_ledger ADD COLUMN IF NOT EXISTS released_at timestamptz;
ALTER TABLE spend_ledger ADD COLUMN IF NOT EXISTS request_id  text;

-- ── Effective cap: mirrors lib/usage/limits.ts effectiveUserCap ──────────────────────────────────
-- admin → uncapped. Otherwise the tier ceiling, lowered (never raised) by a valid self-set cap.
-- A tier with no tier_limits row gets 0: money paths fail closed on missing configuration.
CREATE OR REPLACE FUNCTION spend_effective_cap(p_tier user_tier, p_self numeric)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH ceiling AS (
    SELECT CASE
      WHEN p_tier = 'admin' THEN NULL
      WHEN NOT EXISTS (SELECT 1 FROM tier_limits WHERE tier = p_tier) THEN 0
      ELSE (SELECT daily_cap_usd FROM tier_limits WHERE tier = p_tier)
    END AS cap
  ), self AS (
    SELECT CASE WHEN p_self IS NULL OR p_self < 0 THEN NULL ELSE least(p_self, 1000) END AS cap
  )
  SELECT CASE
    WHEN p_tier = 'admin' THEN NULL
    WHEN ceiling.cap IS NULL THEN self.cap
    WHEN self.cap IS NULL THEN ceiling.cap
    ELSE least(ceiling.cap, self.cap)
  END
  FROM ceiling, self
$$;

-- UTC midnight that starts "today" — the daily reset boundary, same as lib/spend.ts todayStartIso.
CREATE OR REPLACE FUNCTION spend_day_start() RETURNS timestamptz
LANGUAGE sql STABLE AS $$ SELECT date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' $$;

-- ── Status for one user ──────────────────────────────────────────────────────────────────────────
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
    FROM spend_ledger WHERE user_id = p_user AND created_at >= v_day AND released_at IS NULL;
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
    'day_start', v_day,
    'resets_at', v_day + interval '1 day'
  );
END;
$$;

-- ── Status for many users (cerion-hub's user list) ───────────────────────────────────────────────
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
                   WHERE l.user_id = p.id AND l.created_at >= spend_day_start() AND l.released_at IS NULL), 0)
  FROM profiles p
  WHERE p.id = ANY(p_users)
$$;

-- ── Reserve: the only way a generation is admitted ───────────────────────────────────────────────
-- Admission rule: blocked when nothing is left (spent >= cap, so a $0 cap or an exhausted day
-- admits nothing) or when this request would cross the cap (spent + cost > cap). The global
-- backstop is checked first. Returns {ok, id, ...} or {ok:false, reason, spent, cap, cost}.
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

  -- One critical section per UTC day across all users: the global total and the user's total are
  -- both read under the lock, so two concurrent reservations can never both fit into one slot.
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
    FROM spend_ledger WHERE user_id = p_user AND created_at >= v_day AND released_at IS NULL;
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

-- ── Release: the submit never reached a model (fal rejected it / was unreachable) ────────────────
CREATE OR REPLACE FUNCTION spend_release(p_id uuid)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH r AS (
    UPDATE spend_ledger SET released_at = now()
    WHERE id = p_id AND released_at IS NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM r)
$$;

-- ── Settle: attach the fal request id and/or correct the amount to what was actually spent ──────
CREATE OR REPLACE FUNCTION spend_settle(p_id uuid, p_cost numeric DEFAULT NULL, p_request_id text DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH s AS (
    UPDATE spend_ledger
    SET cost_usd   = CASE WHEN p_cost IS NOT NULL AND p_cost >= 0 THEN p_cost ELSE cost_usd END,
        request_id = coalesce(p_request_id, request_id)
    WHERE id = p_id AND released_at IS NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM s)
$$;

-- Money functions are server-only. Supabase grants EXECUTE on new public functions to the browser
-- roles by default, so revoke explicitly: a browser that could call spend_release could refund
-- itself, and spend_status would leak other users' spend.
REVOKE EXECUTE ON FUNCTION spend_effective_cap(user_tier, numeric)              FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_day_start()                                    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_status(uuid)                                   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_status_many(uuid[])                            FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_reserve(uuid, numeric, text, text, text)       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_release(uuid)                                  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION spend_settle(uuid, numeric, text)                    FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION spend_effective_cap(user_tier, numeric)              TO service_role;
GRANT  EXECUTE ON FUNCTION spend_day_start()                                    TO service_role;
GRANT  EXECUTE ON FUNCTION spend_status(uuid)                                   TO service_role;
GRANT  EXECUTE ON FUNCTION spend_status_many(uuid[])                            TO service_role;
GRANT  EXECUTE ON FUNCTION spend_reserve(uuid, numeric, text, text, text)       TO service_role;
GRANT  EXECUTE ON FUNCTION spend_release(uuid)                                  TO service_role;
GRANT  EXECUTE ON FUNCTION spend_settle(uuid, numeric, text)                    TO service_role;
