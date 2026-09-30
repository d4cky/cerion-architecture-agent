-- 0031: a vendor-neutral engine.
--
-- The browser no longer talks to the image provider (every model call goes through
-- /api/engine/jobs by neutral key, and outputs come back on our own CDN). This migration brings
-- the data a signed-in browser can read into line with that:
--
-- 1. render_versions.model_used held the provider's endpoint path; it now holds the model's
--    neutral key, the same id the app sends and prices. Unknown legacy paths lose the provider
--    prefix rather than being guessed at.
-- 2. events are operator telemetry (spend refusals, failures with upstream detail). Owners keep
--    INSERT on their own rows — routes log with the user's session — but can no longer read,
--    edit or delete them. The Hub and the account export read through the service role.
-- 3. firm_loras: a browser may see that a trained house style exists and its status, not where
--    its weights are stored or the upstream job that trained it.
--
-- Idempotent: safe to re-run.

-- ── 1. model_used → neutral keys ──────────────────────────────────────────────────────────────
UPDATE render_versions
SET model_used = CASE model_used
  WHEN 'fal-ai/nano-banana-pro/edit'         THEN 'nano-banana-pro'
  WHEN 'fal-ai/nano-banana-pro'              THEN 'nano-banana-pro'
  WHEN 'fal-ai/bytedance/seedream/v4.5/edit' THEN 'seedream-4.5'
  WHEN 'fal-ai/ideogram/v2'                  THEN 'ideogram-v2'
  WHEN 'fal-ai/flux-control-lora-canny'      THEN 'structural-lines'
  WHEN 'fal-ai/flux-control-lora-depth'      THEN 'structural-depth'
  WHEN 'fal-ai/flux-lora-fill'               THEN 'surgical-fill'
  WHEN 'fal-ai/clarity-upscaler'             THEN 'enhance-4k'
  ELSE regexp_replace(model_used, '^fal-ai/', '')
END
WHERE model_used LIKE 'fal-ai/%';

-- ── 2. events: write-own, read-none from the browser ─────────────────────────────────────────
DROP POLICY IF EXISTS own_events ON events;
DROP POLICY IF EXISTS own_events_insert ON events;
CREATE POLICY own_events_insert ON events FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ── 3. firm_loras: status visible, storage location not ──────────────────────────────────────
REVOKE SELECT ON firm_loras FROM anon, authenticated;
GRANT SELECT (id, org_id, user_id, project_id, status, trigger_word, asset_count, trained_at, created_at)
  ON firm_loras TO authenticated;
