-- Extend the source check constraint to allow "final" (high-res re-render of a draft).
ALTER TABLE render_versions
  DROP CONSTRAINT IF EXISTS render_versions_source_check;

ALTER TABLE render_versions
  ADD CONSTRAINT render_versions_source_check
  CHECK (source IN ('revise', 'board', 'compare', 'final'));
