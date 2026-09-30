-- Assertions for 0031_engine_neutral_keys + 0032_contact_messages. Run by scripts/test-migrations.sh.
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
