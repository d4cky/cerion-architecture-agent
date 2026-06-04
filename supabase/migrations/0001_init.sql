create extension if not exists "pgcrypto";

create type input_type     as enum ('photoreal_edit','lineart_render','text_in_image');
create type version_status as enum ('generating','ready','approved','failed');
create type resolution     as enum ('draft','final');

create table profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  org_id     uuid,
  email      text,
  created_at timestamptz default now()
);

create table projects (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references profiles(id) on delete cascade,
  org_id           uuid,
  title            text not null,
  input_kind       input_type not null,
  source_image_url text not null,
  created_at       timestamptz default now()
);

create table render_versions (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references projects(id) on delete cascade,
  parent_id     uuid references render_versions(id) on delete set null,
  feedback_text text,
  image_url     text,
  model_used    text,
  qc_score      numeric(3,2),
  status        version_status not null default 'generating',
  resolution    resolution     not null default 'draft',
  cost_usd      numeric(8,4)   default 0,
  created_at    timestamptz default now()
);
create index render_versions_project_idx on render_versions(project_id);
create index render_versions_parent_idx  on render_versions(parent_id);

create table events (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references profiles(id) on delete set null,
  project_id uuid,
  version_id uuid,
  type       text not null,
  payload    jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create index events_project_idx on events(project_id);
create index events_type_idx    on events(type);
