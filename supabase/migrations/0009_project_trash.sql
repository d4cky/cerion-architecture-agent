-- Soft-delete projects into trash; permanent delete still hard-deletes the row.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS projects_active_idx
  ON projects (user_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS projects_trash_idx
  ON projects (user_id, deleted_at DESC)
  WHERE deleted_at IS NOT NULL;
