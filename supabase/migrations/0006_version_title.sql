-- Add AI-generated short title to render versions (populated lazily on first view).
ALTER TABLE render_versions ADD COLUMN IF NOT EXISTS title TEXT;
