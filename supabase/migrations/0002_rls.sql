alter table profiles        enable row level security;
alter table projects        enable row level security;
alter table render_versions enable row level security;
alter table events          enable row level security;

create policy own_profile on profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy own_projects on projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy own_versions on render_versions
  for all using (exists (select 1 from projects p where p.id = project_id and p.user_id = auth.uid()))
        with check (exists (select 1 from projects p where p.id = project_id and p.user_id = auth.uid()));

create policy own_events on events
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
