-- 0033: "Improve Cerion" — using customers' prompts and renders to train and evaluate Cerion's
-- own models, with the customer in control.
--
--   profiles.improve_models          the customer's choice (on by default, disclosed at sign-up and
--                                    in the Terms/Privacy Policy; switchable in Account any time).
--   profiles.improve_models_locked   set by the operator for studios whose agreement (DPA) keeps
--                                    their work out of training. While locked, improve_models is
--                                    forced off and the browser can't change either column.
--   training_corpus                  the rows training may use: generated versions whose project
--                                    owner AND author both allow it, from projects not in the
--                                    trash. No emails or names — account details stay behind.
--                                    Service role only.
--
-- Idempotent.

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS improve_models boolean NOT NULL DEFAULT true;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS improve_models_locked boolean NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS improve_models_updated_at timestamptz;

-- The privilege guard (0026 → 0029), extended: browsers can flip their own improve_models, but
-- never the operator's lock, and a locked account stays out whatever it sends.
CREATE OR REPLACE FUNCTION profiles_guard() RETURNS trigger AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') OR auth.role() IN ('anon', 'authenticated') THEN
    IF TG_OP = 'UPDATE' THEN
      NEW.tier                  := OLD.tier;
      NEW.approved              := OLD.approved;
      NEW.improve_models_locked := OLD.improve_models_locked;
    ELSIF TG_OP = 'INSERT' THEN
      NEW.tier                  := 'trial';
      NEW.approved              := false;
      NEW.improve_models_locked := false;
    END IF;
  END IF;

  IF NEW.improve_models_locked THEN
    NEW.improve_models := false;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.improve_models IS DISTINCT FROM OLD.improve_models THEN
    NEW.improve_models_updated_at := now();
  END IF;

  -- Operator is always admin + approved (unchanged from 0024/0026).
  IF lower(NEW.email) = 'uongduc3@gmail.com' THEN
    NEW.tier     := 'admin';
    NEW.approved := true;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- The guard trigger itself is created by 0026; make sure it exists for databases that skipped it.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_profiles_guard' AND tgrelid = 'profiles'::regclass) THEN
    CREATE TRIGGER trg_profiles_guard BEFORE INSERT OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION profiles_guard();
  END IF;
END $$;

CREATE OR REPLACE VIEW training_corpus AS
SELECT
  v.id                           AS version_id,
  v.created_at,
  p.input_kind::text             AS workflow,
  v.feedback_text                AS instruction,
  v.model_used                   AS model,
  v.qc_score,
  v.resolution::text             AS resolution,
  v.source,
  (v.status = 'approved')        AS approved,
  v.image_url                    AS output_path,
  parent.image_url               AS source_path,
  v.project_id
FROM render_versions v
JOIN projects p         ON p.id = v.project_id
JOIN profiles owner     ON owner.id = p.user_id
LEFT JOIN profiles author ON author.id = v.created_by
LEFT JOIN render_versions parent ON parent.id = v.parent_id
WHERE owner.improve_models
  AND (v.created_by IS NULL OR author.improve_models)
  AND p.deleted_at IS NULL
  AND v.parent_id IS NOT NULL          -- generated versions, not the uploaded base image
  AND v.image_url IS NOT NULL
  AND v.status IN ('ready', 'approved')
  AND coalesce(v.model_used, '') <> 'editor';

REVOKE ALL ON training_corpus FROM PUBLIC, anon, authenticated;
GRANT SELECT ON training_corpus TO service_role;
