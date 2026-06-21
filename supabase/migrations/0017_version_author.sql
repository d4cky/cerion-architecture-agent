-- Version-history attribution: record who created each render so collaborators can see
-- "who changed what" (Figma-style). Nullable + cheap — existing rows read as "unknown
-- author" and degrade gracefully if the migration hasn't run yet.

ALTER TABLE render_versions ADD COLUMN IF NOT EXISTS created_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE render_versions ADD COLUMN IF NOT EXISTS author_email text;

CREATE INDEX IF NOT EXISTS render_versions_author_idx ON render_versions(created_by);
