-- Non-destructive editor: store the JSON edit recipe (adjustments, curves, HSL,
-- mask metadata) alongside the flattened version so any edit can be reopened
-- and tweaked, or replayed into the generation pipeline.
alter table render_versions
  add column if not exists edit_recipe jsonb;

comment on column render_versions.edit_recipe is
  'EditRecipe JSON (lib/editor/types.ts) when this version was produced by the in-app image editor.';
