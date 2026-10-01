-- Assertions for 0031–0038 (engine keys, contact inbox, Improve Cerion, hardening, included tools, credits, waitlist, waitlist ops). Run by scripts/test-migrations.sh.
\set ON_ERROR_STOP 1

CREATE OR REPLACE FUNCTION pg_temp.check(label text, ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'ok  %', label;
END $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000e1', 'e1@studio.com');
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000e2', 'e2@studio.com');

-- ── 0031 §1: legacy model ids become neutral keys (re-running the migration's UPDATE) ─────────
INSERT INTO projects (id, user_id, title, input_kind, source_image_url)
  VALUES ('00000000-0000-0000-0000-00000000e0a1', '00000000-0000-0000-0000-0000000000e1', 'P', 'photoreal_edit', 'src');
INSERT INTO render_versions (project_id, model_used) VALUES
  ('00000000-0000-0000-0000-00000000e0a1', 'fal-ai/nano-banana-pro/edit'),
  ('00000000-0000-0000-0000-00000000e0a1', 'fal-ai/bytedance/seedream/v4.5/edit'),
  ('00000000-0000-0000-0000-00000000e0a1', 'fal-ai/clarity-upscaler'),
  ('00000000-0000-0000-0000-00000000e0a1', 'fal-ai/flux/dev'),
  ('00000000-0000-0000-0000-00000000e0a1', 'editor');
\ir ../migrations/0031_engine_neutral_keys.sql
SELECT pg_temp.check('legacy model ids are rewritten to neutral keys',
  (SELECT array_agg(model_used ORDER BY model_used) FROM render_versions
     WHERE project_id = '00000000-0000-0000-0000-00000000e0a1')
  = ARRAY['editor', 'enhance-4k', 'flux/dev', 'nano-banana-pro', 'seedream-4.5']);
SELECT pg_temp.check('no stored model id names the provider',
  NOT EXISTS (SELECT 1 FROM render_versions WHERE model_used LIKE 'fal-ai/%'));

-- ── 0031 §2: a user can log their own events but read none ────────────────────────────────────
INSERT INTO events (user_id, type, payload) VALUES ('00000000-0000-0000-0000-0000000000e1', 'generate_failed', '{"detail":"x"}');
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
INSERT INTO events (user_id, type) VALUES ('00000000-0000-0000-0000-0000000000e1', 'generate_done');
SELECT pg_temp.check('browser reads no events, not even its own', (SELECT count(*) = 0 FROM events));
UPDATE events SET type = 'tampered';
DELETE FROM events;
RESET ROLE;
SELECT pg_temp.check('own insert landed; nothing was edited or deleted',
  (SELECT count(*) = 2 AND bool_and(type <> 'tampered') FROM events WHERE user_id = '00000000-0000-0000-0000-0000000000e1'));
COMMIT;

DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
  INSERT INTO events (user_id, type) VALUES ('00000000-0000-0000-0000-0000000000e2', 'forged');
  RAISE EXCEPTION 'FAIL: inserted an event for another user';
EXCEPTION WHEN insufficient_privilege OR check_violation THEN
  RAISE NOTICE 'ok  browser cannot log events as another user';
END $$;
RESET ROLE;

-- ── 0031 §3: house-style status is readable, its storage location is not ────────────────────
INSERT INTO firm_loras (user_id, status, lora_url, request_id)
  VALUES ('00000000-0000-0000-0000-0000000000e1', 'ready', 'https://upstream.example/w.safetensors', 'req-1');
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
SELECT pg_temp.check('browser sees its style and status', (SELECT count(*) = 1 FROM (SELECT id, status FROM firm_loras) s));
COMMIT;
DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
  PERFORM lora_url FROM firm_loras;
  RAISE EXCEPTION 'FAIL: browser read lora_url';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok  browser cannot read where style weights are stored';
END $$;
RESET ROLE;

-- ── 0032: the contact inbox is invisible to browsers ─────────────────────────────────────────
INSERT INTO contact_messages (name, email, topic, message)
  VALUES ('Ada', 'ada@studio.com', 'sales', 'We would like a demo for our team of twelve.');
SELECT pg_temp.check('a message stores with status new', (SELECT status = 'new' FROM contact_messages LIMIT 1));
DO $$ BEGIN
  INSERT INTO contact_messages (name, email, topic, message) VALUES ('x', 'x@y.z', 'nonsense', 'long enough message');
  RAISE EXCEPTION 'FAIL: accepted an unknown topic';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  unknown topics are refused';
END $$;
DO $$ BEGIN
  SET LOCAL ROLE anon;
  PERFORM 1 FROM contact_messages;
  RAISE EXCEPTION 'FAIL: anon read the inbox';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  anon cannot read the inbox';
END $$;
RESET ROLE;
DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  INSERT INTO contact_messages (name, email, topic, message) VALUES ('x', 'x@y.z', 'other', 'written from a browser');
  RAISE EXCEPTION 'FAIL: a browser wrote to the inbox';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  browsers cannot write to the inbox directly';
END $$;
RESET ROLE;

-- ── 0033: Improve Cerion — the customer's switch, the operator's lock, the corpus ─────────────
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000f1', 'f1@studio.com');
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000f2', 'f2@studio.com');
SELECT pg_temp.check('improve_models is on by default',
  (SELECT improve_models AND NOT improve_models_locked FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000f1'));

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
UPDATE profiles SET improve_models = false, improve_models_locked = true WHERE id = '00000000-0000-0000-0000-0000000000f1';
RESET ROLE;
SELECT pg_temp.check('a user can opt out (time recorded) but cannot set the operator lock',
  (SELECT NOT improve_models AND NOT improve_models_locked AND improve_models_updated_at IS NOT NULL
     FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000f1'));
COMMIT;

UPDATE profiles SET improve_models_locked = true WHERE id = '00000000-0000-0000-0000-0000000000f2';
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
UPDATE profiles SET improve_models = true, improve_models_locked = false WHERE id = '00000000-0000-0000-0000-0000000000f2';
RESET ROLE;
SELECT pg_temp.check('a locked account stays out whatever the browser sends',
  (SELECT NOT improve_models AND improve_models_locked FROM profiles WHERE id = '00000000-0000-0000-0000-0000000000f2'));
COMMIT;

-- Corpus: e1 (opted in) owns two projects; f1 (opted out) owns one; f1 also authors a version in e1's project.
INSERT INTO projects (id, user_id, title, input_kind, source_image_url) VALUES
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000e1', 'In', 'photoreal_edit', 'src'),
  ('00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-0000000000e1', 'Trashed', 'photoreal_edit', 'src'),
  ('00000000-0000-0000-0000-00000000c0a3', '00000000-0000-0000-0000-0000000000f1', 'Opted out', 'photoreal_edit', 'src');
UPDATE projects SET deleted_at = now() WHERE id = '00000000-0000-0000-0000-00000000c0a2';
INSERT INTO render_versions (id, project_id, parent_id, image_url, model_used, status, feedback_text) VALUES
  ('00000000-0000-0000-0000-0000000c0b01', '00000000-0000-0000-0000-00000000c0a1', NULL, 'base.png', NULL, 'ready', NULL),
  ('00000000-0000-0000-0000-0000000c0b02', '00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000c0b01', 'v1.png', 'nano-banana-pro', 'approved', 'warmer light'),
  ('00000000-0000-0000-0000-0000000c0b03', '00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000c0b01', 'e.png', 'editor', 'ready', 'Image editor adjustments'),
  ('00000000-0000-0000-0000-0000000c0b04', '00000000-0000-0000-0000-00000000c0a2', NULL, 'b2.png', NULL, 'ready', NULL),
  ('00000000-0000-0000-0000-0000000c0b05', '00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-0000000c0b04', 't.png', 'seedream-4.5', 'ready', 'trashed'),
  ('00000000-0000-0000-0000-0000000c0b06', '00000000-0000-0000-0000-00000000c0a3', NULL, 'b3.png', NULL, 'ready', NULL),
  ('00000000-0000-0000-0000-0000000c0b07', '00000000-0000-0000-0000-00000000c0a3', '00000000-0000-0000-0000-0000000c0b06', 'o.png', 'seedream-4.5', 'ready', 'opted out');
INSERT INTO render_versions (id, project_id, parent_id, image_url, model_used, status, feedback_text, created_by) VALUES
  ('00000000-0000-0000-0000-0000000c0b08', '00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000c0b01', 'a.png', 'seedream-4.5', 'ready', 'by an opted-out collaborator', '00000000-0000-0000-0000-0000000000f1');
SELECT pg_temp.check('corpus holds only consented, generated, live work — with its source image',
  (SELECT array_agg(version_id::text) FROM training_corpus WHERE project_id IN (
     '00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-00000000c0a3'))
  = ARRAY['00000000-0000-0000-0000-0000000c0b02']
  AND (SELECT source_path = 'base.png' AND approved FROM training_corpus WHERE version_id = '00000000-0000-0000-0000-0000000c0b02'));
DO $$ BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM 1 FROM training_corpus;
  RAISE EXCEPTION 'FAIL: a browser read the training corpus';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  browsers cannot read the training corpus';
END $$;
RESET ROLE;

-- ── 0034: security advisor fixes ─────────────────────────────────────────────────────────────
SELECT pg_temp.check('browsers cannot call the rate limiter or prune it',
  NOT has_function_privilege('anon', 'consume_rate_limit(text,int,bigint)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'consume_rate_limit(text,int,bigint)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'prune_rate_limits(bigint)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'prune_rate_limits(bigint)', 'EXECUTE'));
SELECT pg_temp.check('the server can still call the rate limiter',
  has_function_privilege('service_role', 'consume_rate_limit(text,int,bigint)', 'EXECUTE'));
SELECT pg_temp.check('trigger and helper functions pin their search_path',
  (SELECT bool_and(proconfig IS NOT NULL AND 'search_path=public' = ANY(proconfig))
     FROM pg_proc WHERE proname IN ('profiles_guard', 'spend_day_start') AND pronamespace = 'public'::regnamespace));
SELECT pg_temp.check('the superseded operator-defaults function is gone',
  NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'profiles_operator_defaults'));
SELECT pg_temp.check('RLS helpers stay callable for policies',
  has_function_privilege('authenticated', 'is_project_owner(uuid)', 'EXECUTE'));

-- ── 0035: plan-included tools ────────────────────────────────────────────────────────────────
-- 0036 reseeds the trial's allowance to 0; these checks set it themselves and restore it after.
UPDATE tier_limits SET included_daily = 3 WHERE tier = 'trial';
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000d1', 'd1@studio.com');
SELECT pg_temp.check('the trial plan includes 3 tool runs a day; operators are unlimited',
  spend_included_limit('trial') = 3 AND spend_included_limit('admin') IS NULL
  AND (spend_status('00000000-0000-0000-0000-0000000000d1') ->> 'included_limit')::int = 3);
SELECT pg_temp.check('included run 1', (spend_reserve_included('00000000-0000-0000-0000-0000000000d1', 0.05, 'fal', 'structural-lines') ->> 'ok')::boolean);
SELECT pg_temp.check('included run 2', (spend_reserve_included('00000000-0000-0000-0000-0000000000d1', 0.05, 'fal', 'surgical-fill') ->> 'ok')::boolean);
SELECT pg_temp.check('included run 3', (spend_reserve_included('00000000-0000-0000-0000-0000000000d1', 0.12, 'fal', 'enhance-4k') ->> 'ok')::boolean);
SELECT pg_temp.check('past the allowance an included run is refused as exhausted (the app then meters it)',
  spend_reserve_included('00000000-0000-0000-0000-0000000000d1', 0.05, 'fal') ->> 'reason' = 'included_exhausted');
SELECT pg_temp.check('included runs never count toward the user''s spend',
  (spend_status('00000000-0000-0000-0000-0000000000d1') ->> 'spent')::numeric = 0
  AND (spend_status('00000000-0000-0000-0000-0000000000d1') ->> 'included_used')::int = 3);
SELECT pg_temp.check('the whole daily budget is still there for metered models',
  (spend_reserve('00000000-0000-0000-0000-0000000000d1', 0.5, 'fal') ->> 'ok')::boolean);
SELECT pg_temp.check('the user list agrees: metered spend only',
  (SELECT spent FROM spend_status_many(ARRAY['00000000-0000-0000-0000-0000000000d1']::uuid[])) = 0.5);
SELECT pg_temp.check('included runs still count toward the global backstop',
  (SELECT sum(cost_usd) FROM spend_ledger WHERE created_at >= spend_day_start() AND released_at IS NULL)
    = (spend_status('00000000-0000-0000-0000-0000000000d1') ->> 'global_spent')::numeric
  AND EXISTS (SELECT 1 FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000d1' AND included));
SELECT spend_release((SELECT id FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000d1' AND included ORDER BY created_at LIMIT 1));
SELECT pg_temp.check('a released included run gives its allowance back',
  (spend_reserve_included('00000000-0000-0000-0000-0000000000d1', 0.05, 'fal') ->> 'ok')::boolean);
UPDATE site_settings SET daily_spend_cap_global_usd =
  (SELECT sum(cost_usd) FROM spend_ledger WHERE created_at >= spend_day_start() AND released_at IS NULL);
SELECT pg_temp.check('the global backstop stops included runs too',
  spend_reserve_included('00000000-0000-0000-0000-0000000000ff', 0.05, 'fal') ->> 'reason' = 'spend_cap_exceeded_global');
UPDATE site_settings SET daily_spend_cap_global_usd = 10;
SELECT pg_temp.check('browsers cannot book included runs',
  NOT has_function_privilege('authenticated', 'spend_reserve_included(uuid,numeric,text,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'spend_reserve_included(uuid,numeric,text,text,text)', 'EXECUTE'));
UPDATE tier_limits SET included_daily = 0 WHERE tier = 'trial';

-- ── 0036: credits and plans ──────────────────────────────────────────────────────────────────
SELECT pg_temp.check('the trial is seeded as 500 credits once, with no included runs; operators are unlimited',
  (SELECT credits = 500 AND credit_period = 'once' AND price_usd_month = 0 AND included_daily = 0 FROM tier_limits WHERE tier = 'trial')
  AND spend_credit_limit('admin') IS NULL);
-- identity_and_usage.test.sql deleted the Studio row to prove the daily cap fails closed.
SELECT pg_temp.check('a plan with no limits row gets 0 credits (fails closed)', spend_credit_limit('paid') = 0);
INSERT INTO tier_limits (tier, daily_cap_usd, label, credits, credit_period, price_usd_month, included_daily)
  VALUES ('paid', 5, 'Studio', 600, 'month', 19, 3);

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000b7', 'b7@studio.com');
SELECT pg_temp.check('a new trial account has 500 credits that never refill',
  (spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credits_limit')::int = 500
  AND (spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credits_used')::int = 0
  AND spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credit_period' = 'once'
  AND spend_status('00000000-0000-0000-0000-0000000000b7') -> 'credits_resets_at' = 'null'::jsonb);
SELECT pg_temp.check('a run books its credits',
  (spend_reserve_credits('00000000-0000-0000-0000-0000000000b7', 0.15, 15, 'fal', 'nano-banana-pro') ->> 'used')::int = 15);
SELECT pg_temp.check('the status reads the same credits',
  (spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credits_used')::int = 15);
SELECT pg_temp.check('a run that would cross the grant is refused as credits_exhausted',
  spend_reserve_credits('00000000-0000-0000-0000-0000000000b7', 0.03, 490, 'fal') ->> 'reason' = 'credits_exhausted');
SELECT pg_temp.check('a run that lands exactly on the grant is admitted',
  (spend_reserve_credits('00000000-0000-0000-0000-0000000000b7', 0.03, 485, 'fal') ->> 'ok')::boolean);
SELECT pg_temp.check('with nothing left, even the smallest run is refused',
  spend_reserve_credits('00000000-0000-0000-0000-0000000000b7', 0.03, 1, 'fal') ->> 'reason' = 'credits_exhausted');
SELECT spend_release((SELECT id FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000b7' AND credits = 15));
SELECT pg_temp.check('a released run gives its credits back',
  (spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credits_used')::int = 485
  AND (spend_reserve_credits('00000000-0000-0000-0000-0000000000b7', 0.15, 15, 'fal') ->> 'ok')::boolean);
SELECT pg_temp.check('rows record the plan they were charged to',
  (SELECT bool_and(plan = 'trial') FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000b7'));

UPDATE profiles SET tier = 'paid' WHERE id = '00000000-0000-0000-0000-0000000000b7';
SELECT pg_temp.check('upgrading starts the Studio month fresh, refilling on the 1st',
  (spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credits_used')::int = 0
  AND (spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credits_limit')::int = 600
  AND (spend_status('00000000-0000-0000-0000-0000000000b7') ->> 'credits_resets_at')::timestamptz
      = date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '1 month');
SELECT pg_temp.check('the user list reports this period''s credits',
  (SELECT credits_used = 0 AND credits_limit = 600
     FROM spend_status_many(ARRAY['00000000-0000-0000-0000-0000000000b7']::uuid[])));
INSERT INTO spend_ledger (user_id, kind, cost_usd, credits, plan, created_at)
  VALUES ('00000000-0000-0000-0000-0000000000b7', 'fal', 6, 600, 'paid',
          date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '1 day');
SELECT pg_temp.check('last month''s credits don''t count this month',
  (spend_reserve_credits('00000000-0000-0000-0000-0000000000b7', 0.15, 15, 'fal') ->> 'used')::int = 15);

SELECT pg_temp.check('a worst-case reservation can be settled', spend_settle_credits((SELECT id FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000b7'
                          AND plan = 'paid' AND created_at >= spend_day_start() ORDER BY created_at DESC LIMIT 1), 5));
SELECT pg_temp.check('… down to what the run used',
  (SELECT credits = 5 FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000b7'
     AND plan = 'paid' AND created_at >= spend_day_start() ORDER BY created_at DESC LIMIT 1));
SELECT spend_settle_credits((SELECT id FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000b7'
                          AND plan = 'paid' AND created_at >= spend_day_start() ORDER BY created_at DESC LIMIT 1), 500);
SELECT pg_temp.check('settling can''t raise a charge',
  (SELECT credits = 5 FROM spend_ledger WHERE user_id = '00000000-0000-0000-0000-0000000000b7'
     AND plan = 'paid' AND created_at >= spend_day_start() ORDER BY created_at DESC LIMIT 1));

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000b8', 'b8@studio.com');
UPDATE profiles SET tier = 'admin' WHERE id = '00000000-0000-0000-0000-0000000000b8';
SELECT pg_temp.check('operators are unlimited',
  (spend_reserve_credits('00000000-0000-0000-0000-0000000000b8', 0.15, 100000, 'fal') ->> 'ok')::boolean);

UPDATE site_settings SET daily_spend_cap_global_usd =
  (SELECT sum(cost_usd) FROM spend_ledger WHERE created_at >= spend_day_start() AND released_at IS NULL);
SELECT pg_temp.check('the service-wide backstop stops credit runs too, operators included',
  spend_reserve_credits('00000000-0000-0000-0000-0000000000b8', 0.03, 3, 'fal') ->> 'reason' = 'spend_cap_exceeded_global');
UPDATE site_settings SET daily_spend_cap_global_usd = 10;

DO $$ BEGIN
  PERFORM spend_reserve_credits('00000000-0000-0000-0000-0000000000b8', 0.03, -1, 'fal');
  RAISE EXCEPTION 'FAIL: accepted negative credits';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  RAISE NOTICE 'ok  negative credits are refused';
END $$;
SELECT pg_temp.check('browsers cannot book or read credits',
  NOT has_function_privilege('authenticated', 'spend_reserve_credits(uuid,numeric,integer,text,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'spend_reserve_credits(uuid,numeric,integer,text,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'spend_credits_used(uuid,user_tier,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'spend_settle_credits(uuid,integer)', 'EXECUTE'));

-- ── 0037: waitlist place in line, and the launch-plan answer ─────────────────────────────────────
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-000000000091', 'w1@studio.com');
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-000000000092', 'w2@studio.com');
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-000000000093', 'w3@studio.com');
-- Joined long before everyone else in this run, in this order; nobody approved yet.
UPDATE profiles SET approved = false, created_at = '2000-01-01' WHERE id = '00000000-0000-0000-0000-000000000091';
UPDATE profiles SET approved = false, created_at = '2000-01-02' WHERE id = '00000000-0000-0000-0000-000000000092';
UPDATE profiles SET approved = true,  created_at = '2000-01-03' WHERE id = '00000000-0000-0000-0000-000000000093';

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000092","role":"authenticated"}', true);
SELECT pg_temp.check('second to join is second in line', waitlist_position() = 2);
UPDATE profiles SET plan_interest = 'solo', payer = 'firm', interest_at = now(), approved = true
  WHERE id = '00000000-0000-0000-0000-000000000092';
UPDATE profiles SET plan_interest = 'studio' WHERE id = '00000000-0000-0000-0000-000000000091';
RESET ROLE;
COMMIT;
SELECT pg_temp.check('a waiting user records their own plan and payer',
  (SELECT plan_interest = 'solo' AND payer = 'firm' AND interest_at IS NOT NULL
     FROM profiles WHERE id = '00000000-0000-0000-0000-000000000092'));
SELECT pg_temp.check('answering doesn''t let them approve themselves',
  (SELECT NOT approved FROM profiles WHERE id = '00000000-0000-0000-0000-000000000092'));
SELECT pg_temp.check('nobody can answer for someone else',
  (SELECT plan_interest IS NULL FROM profiles WHERE id = '00000000-0000-0000-0000-000000000091'));

DO $$ BEGIN
  UPDATE profiles SET plan_interest = 'enterprise' WHERE id = '00000000-0000-0000-0000-000000000091';
  RAISE EXCEPTION 'FAIL: accepted an unknown plan';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'ok  unknown plans are refused';
END $$;

UPDATE profiles SET approved = true WHERE id = '00000000-0000-0000-0000-000000000091';
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000092","role":"authenticated"}', true);
SELECT pg_temp.check('moves up when someone ahead is let in', waitlist_position() = 1);
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000093","role":"authenticated"}', true);
SELECT pg_temp.check('approved users have no place in line', waitlist_position() IS NULL);
SELECT set_config('request.jwt.claims', '{}', true);
SELECT pg_temp.check('no session, no position', waitlist_position() IS NULL);
RESET ROLE;
COMMIT;
SELECT pg_temp.check('signed-out visitors cannot call it',
  NOT has_function_privilege('anon', 'waitlist_position()', 'EXECUTE')
  AND has_function_privilege('authenticated', 'waitlist_position()', 'EXECUTE'));

-- ── 0038: approval time is the database's to record; the funnel ──────────────────────────────────
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES ('00000000-0000-0000-0000-000000000081', 'f81@studio.com', now());
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-000000000082', 'f82@studio.com');
UPDATE profiles SET approved = false WHERE id IN ('00000000-0000-0000-0000-000000000081', '00000000-0000-0000-0000-000000000082');
SELECT pg_temp.check('a waiting account has no approval time',
  (SELECT approved_at IS NULL FROM profiles WHERE id = '00000000-0000-0000-0000-000000000081'));

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000082","role":"authenticated"}', true);
UPDATE profiles SET approved_at = '2000-01-01', approved = true WHERE id = '00000000-0000-0000-0000-000000000082';
RESET ROLE;
COMMIT;
SELECT pg_temp.check('nobody can backdate their own approval to claim a founding seat',
  (SELECT NOT approved AND approved_at IS NULL FROM profiles WHERE id = '00000000-0000-0000-0000-000000000082'));

UPDATE profiles SET approved = true WHERE id = '00000000-0000-0000-0000-000000000081';
SELECT pg_temp.check('approving stamps the time',
  (SELECT approved_at > now() - interval '1 minute' FROM profiles WHERE id = '00000000-0000-0000-0000-000000000081'));
UPDATE profiles SET approved_at = '2000-01-01' WHERE id = '00000000-0000-0000-0000-000000000081';
SELECT pg_temp.check('even the server can''t rewrite it directly',
  (SELECT approved_at > now() - interval '1 minute' FROM profiles WHERE id = '00000000-0000-0000-0000-000000000081'));
UPDATE profiles SET approved = false WHERE id = '00000000-0000-0000-0000-000000000081';
SELECT pg_temp.check('revoking clears it',
  (SELECT approved_at IS NULL FROM profiles WHERE id = '00000000-0000-0000-0000-000000000081'));
UPDATE profiles SET approved = true WHERE id = '00000000-0000-0000-0000-000000000081';

SELECT pg_temp.check('the funnel counts each step, operators excluded',
  (SELECT (f ->> 'signed_up')::int = (SELECT count(*) FROM profiles WHERE tier IS DISTINCT FROM 'admin')
      AND (f ->> 'approved')::int = (SELECT count(*) FROM profiles WHERE approved AND tier IS DISTINCT FROM 'admin')
      AND (f ->> 'waiting')::int  = (SELECT count(*) FROM profiles WHERE NOT approved AND tier IS DISTINCT FROM 'admin')
      AND (f ->> 'confirmed')::int >= 1
      AND (f ->> 'rendered')::int <= (f ->> 'approved')::int
   FROM (SELECT control_funnel() AS f) x));
SELECT pg_temp.check('only the server can read the funnel',
  NOT has_function_privilege('authenticated', 'control_funnel()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'control_funnel()', 'EXECUTE')
  AND has_function_privilege('service_role', 'control_funnel()', 'EXECUTE'));
