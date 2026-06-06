-- Rename text_in_image → text_to_image in the input_type enum.
-- Postgres can't remove enum values; we add the new one, migrate rows, and leave the old unused.
ALTER TYPE input_type ADD VALUE IF NOT EXISTS 'text_to_image';

-- Migrate any existing projects that used the old label.
UPDATE projects SET input_kind = 'text_to_image' WHERE input_kind = 'text_in_image';

-- text_to_image projects are generated from a prompt alone — no source image required.
ALTER TABLE projects ALTER COLUMN source_image_url DROP NOT NULL;
