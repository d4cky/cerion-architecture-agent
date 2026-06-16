-- Configurable options for a share link: a friendly label, optional expiry, and
-- whether viewers may download the full-resolution image.
ALTER TABLE project_shares ADD COLUMN IF NOT EXISTS label text NULL;
ALTER TABLE project_shares ADD COLUMN IF NOT EXISTS expires_at timestamptz NULL;
ALTER TABLE project_shares ADD COLUMN IF NOT EXISTS allow_download boolean NOT NULL DEFAULT true;
