-- Assertions for 0031–0035 (engine keys, contact inbox, Improve Cerion, hardening, included tools). Run by scripts/test-migrations.sh.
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
