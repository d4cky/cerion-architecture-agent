-- Assertions for 0029_identity_sync + 0030_usage_limits. Run by scripts/test-migrations.sh against a
-- scratch database with supabase_shim.sql + every migration applied. Any failed check raises.
\set ON_ERROR_STOP 1

CREATE OR REPLACE FUNCTION pg_temp.check(label text, ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'ok  %', label;
END $$;

-- ── Identity: sign-up creates the profile in the same transaction ───────────────────────────────
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000a1', 'a@studio.com');
SELECT pg_temp.check('sign-up creates a trial, unapproved profile',
  (SELECT tier = 'trial' AND approved = false AND email = 'a@studio.com'
     FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000a1'));

UPDATE site_settings SET auto_approve_signups = true;
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000a2', 'b@studio.com');
SELECT pg_temp.check('auto_approve_signups approves new accounts',
  (SELECT approved FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000a2'));
UPDATE site_settings SET auto_approve_signups = false;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000ff', 'uongduc3@gmail.com');
SELECT pg_temp.check('operator is admin + approved on sign-up',
  (SELECT tier = 'admin' AND approved FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000ff'));

UPDATE auth.users SET email = 'a2@studio.com' WHERE id = '00000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.check('email change follows into profiles',
  (SELECT email = 'a2@studio.com' FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000a1'));

-- ── Browser role: can edit its own self-cap, cannot escalate, cannot delete, cannot see others ─
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
UPDATE profiles SET tier = 'admin', approved = true, daily_spend_cap_usd = 0.2
  WHERE id = '00000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.check('browser cannot set tier/approved but can set its own limit',
  (SELECT tier = 'trial' AND approved = false AND daily_spend_cap_usd = 0.2
     FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000a1'));
DELETE FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.check('browser cannot see other profiles', (SELECT count(*) = 1 FROM profiles));
SELECT pg_temp.check('browser cannot read the ledger', (SELECT count(*) = 0 FROM spend_ledger));
COMMIT;
SELECT pg_temp.check('browser cannot delete its own profile',
  (SELECT count(*) = 1 FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000a1'));

DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM spend_release('00000000-0000-0000-0000-000000000000');
  RAISE EXCEPTION 'FAIL: browser could call spend_release';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  browser cannot call money functions';
END $$;
RESET ROLE;

-- ── Service role (cerion-hub) can change access ──────────────────────────────────────────────────
BEGIN;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
UPDATE profiles SET approved = true WHERE id = '00000000-0000-0000-0000-0000000000a1';
COMMIT;
SELECT pg_temp.check('service role can approve',
  (SELECT approved FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000a1'));

-- ── Cap arithmetic (mirrors lib/usage/limits.ts effectiveUserCap) ────────────────────────────────
SELECT pg_temp.check('self cap lowers the tier ceiling', spend_effective_cap('trial', 0.2) = 0.2);
SELECT pg_temp.check('self cap cannot raise the ceiling', spend_effective_cap('trial', 50) = 0.5);
SELECT pg_temp.check('admin is uncapped', spend_effective_cap('admin', 0.1) IS NULL);
SELECT pg_temp.check('paid ceiling comes from tier_limits', spend_effective_cap('paid', NULL) = 5);

-- ── Reservations ─────────────────────────────────────────────────────────────────────────────────
UPDATE profiles SET daily_spend_cap_usd = NULL WHERE id = '00000000-0000-0000-0000-0000000000a1';
SELECT pg_temp.check('reserve 1', (spend_reserve('00000000-0000-0000-0000-0000000000a1', 0.15, 'fal') ->> 'ok')::boolean);
SELECT pg_temp.check('reserve 2', (spend_reserve('00000000-0000-0000-0000-0000000000a1', 0.15, 'fal') ->> 'ok')::boolean);
SELECT pg_temp.check('reserve 3', (spend_reserve('00000000-0000-0000-0000-0000000000a1', 0.15, 'fal') ->> 'ok')::boolean);
SELECT pg_temp.check('a reservation that would cross the cap is refused',
  spend_reserve('00000000-0000-0000-0000-0000000000a1', 0.15, 'fal') ->> 'reason' = 'spend_cap_exceeded_per_user');
SELECT pg_temp.check('a reservation that lands exactly on the cap is admitted',
  (spend_reserve('00000000-0000-0000-0000-0000000000a1', 0.05, 'fal') ->> 'ok')::boolean);
SELECT pg_temp.check('with $0 left even a $0 request is refused',
  spend_reserve('00000000-0000-0000-0000-0000000000a1', 0, 'fal') ->> 'reason' = 'spend_cap_exceeded_per_user');

SELECT pg_temp.check('release gives the reservation back',
  spend_release((SELECT id FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000a1' ORDER BY created_at LIMIT 1)));
SELECT pg_temp.check('release is idempotent',
  NOT spend_release((SELECT id FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000a1' ORDER BY created_at LIMIT 1)));
SELECT pg_temp.check('released rows stop counting',
  (spend_status('00000000-0000-0000-0000-0000000000a1') ->> 'spent')::numeric = 0.35);
SELECT pg_temp.check('settle corrects the amount and records the request id',
  spend_settle((SELECT id FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000a1'
                  AND released_at IS NULL ORDER BY created_at LIMIT 1), 0.10, 'req_123'));
SELECT pg_temp.check('settled amount is what counts',
  (spend_status('00000000-0000-0000-0000-0000000000a1') ->> 'spent')::numeric = 0.30);
SELECT pg_temp.check('settled row carries the request id',
  (SELECT count(*) = 1 FROM spend_ledger WHERE request_id = 'req_123'));

INSERT INTO spend_ledger (user_id, kind, cost_usd, created_at)
  VALUES ('00000000-0000-0000-0000-0000000000a2', 'fal', 99, now() - interval '1 day');
SELECT pg_temp.check('yesterday does not count (UTC reset)',
  (spend_status('00000000-0000-0000-0000-0000000000a2') ->> 'spent')::numeric = 0);

UPDATE site_settings SET daily_spend_cap_global_usd =
  (SELECT sum(cost_usd) FROM spend_ledger WHERE created_at >= spend_day_start() AND released_at IS NULL) + 0.1;
SELECT pg_temp.check('the global backstop applies even to admins',
  spend_reserve('00000000-0000-0000-0000-0000000000ff', 0.2, 'fal') ->> 'reason' = 'spend_cap_exceeded_global');
UPDATE site_settings SET daily_spend_cap_global_usd = 10;
SELECT pg_temp.check('admins are otherwise uncapped',
  (spend_reserve('00000000-0000-0000-0000-0000000000ff', 3, 'fal') ->> 'ok')::boolean);

SELECT pg_temp.check('spend_status_many agrees with spend_status',
  (SELECT spent FROM spend_status_many(ARRAY['00000000-0000-0000-0000-0000000000a1']::uuid[]))
    = (spend_status('00000000-0000-0000-0000-0000000000a1') ->> 'spent')::numeric);

DO $$ BEGIN
  PERFORM spend_reserve('00000000-0000-0000-0000-0000000000a1', -1, 'fal');
  RAISE EXCEPTION 'FAIL: negative cost accepted';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
  RAISE NOTICE 'ok  negative cost is rejected';
END $$;

-- Missing configuration fails closed.
DELETE FROM tier_limits WHERE tier = 'paid';
SELECT pg_temp.check('a tier with no limits row gets a $0 cap', spend_effective_cap('paid', NULL) = 0);
