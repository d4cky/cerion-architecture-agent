-- Data flywheel: turn approved / high-QC renders into a proprietary training corpus, then
-- train per-firm (org) or per-user style LoRAs from it. The moat is the accumulated
-- (input geometry, finalized prompt, winning render) matrix — unique to each firm's taste.

-- One high-value training example per winning version.
create table if not exists training_assets (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references profiles(id) on delete cascade,
  org_id             uuid,                                  -- the "firm" — mirrors profiles.org_id
  project_id         uuid references projects(id) on delete cascade,
  version_id         uuid references render_versions(id) on delete cascade,
  input_geometry_url text,                                  -- project source (massing/line/photo)
  finalized_prompt   text,                                  -- the instruction that won
  winning_render_url text,                                  -- approved/high-QC output (storage path)
  qc_score           numeric(3,2),
  created_at         timestamptz not null default now(),
  unique (version_id)                                       -- idempotent capture
);
create index if not exists training_assets_user_idx    on training_assets(user_id);
create index if not exists training_assets_org_idx     on training_assets(org_id);
create index if not exists training_assets_project_idx on training_assets(project_id);

-- A trained style LoRA, scoped to an org (firm) or a single user, optionally a project.
create table if not exists firm_loras (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid,
  user_id      uuid references profiles(id) on delete cascade,
  project_id   uuid references projects(id) on delete set null,
  status       text not null default 'pending' check (status in ('pending','training','ready','failed')),
  lora_url     text,                                        -- diffusers_lora_file url when ready
  trigger_word text,
  request_id   text,                                        -- fal queue request id while training
  asset_count  int  default 0,                              -- how many examples it was trained on
  error        text,
  trained_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists firm_loras_org_idx    on firm_loras(org_id);
create index if not exists firm_loras_user_idx   on firm_loras(user_id);
create index if not exists firm_loras_status_idx on firm_loras(status);

alter table training_assets enable row level security;
alter table firm_loras      enable row level security;

-- Owners (and project editors) can read their training corpus; only the owner writes/clears it.
-- can_edit_project() is the SECURITY DEFINER helper from 0015 (no RLS recursion).
create policy ta_select on training_assets for select
  using (user_id = auth.uid() or (project_id is not null and can_edit_project(project_id)));
create policy ta_insert on training_assets for insert
  with check (user_id = auth.uid());
create policy ta_delete on training_assets for delete
  using (user_id = auth.uid());

-- A user can see LoRAs trained for them personally or for their firm (org); the cron worker uses
-- the service role (which bypasses RLS) to create/advance training jobs across firms. The
-- profiles subquery is itself RLS-scoped to the caller's own row, so it only ever reveals the
-- caller's org.
create policy fl_select on firm_loras for select
  using (
    user_id = auth.uid()
    or (org_id is not null and org_id = (select org_id from profiles where id = auth.uid()))
  );
