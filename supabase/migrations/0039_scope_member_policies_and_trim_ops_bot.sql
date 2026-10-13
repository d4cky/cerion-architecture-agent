-- 0039: scope member RLS policies to `authenticated` and trim ops_bot.
--
-- Why: after the EXECUTE revoke on can_edit_project / is_project_member /
-- is_project_owner from anon (#49), these policies still applied to PUBLIC, so
-- anon reads of projects / render_versions evaluated them and failed with
-- 42501 (permission denied for function) instead of returning 0 rows.
-- Scoping them to `authenticated` means anon simply gets an empty result.
-- ops_bot loses read on sensitive tables and its login (Ops reads metrics over
-- HTTPS instead).
--
-- Already applied to prod by hand on 13 Oct 2026; this file brings the repo in line.

alter policy pm_select on public.project_members to authenticated;
alter policy pm_insert on public.project_members to authenticated;
alter policy pm_delete on public.project_members to authenticated;
alter policy projects_member_select on public.projects to authenticated;
alter policy projects_member_update on public.projects to authenticated;
alter policy versions_member_select on public.render_versions to authenticated;
alter policy versions_member_insert on public.render_versions to authenticated;
alter policy versions_member_update on public.render_versions to authenticated;
alter policy rc_select on public.render_comments to authenticated;
alter policy rc_insert on public.render_comments to authenticated;
alter policy rc_update on public.render_comments to authenticated;
alter policy rc_delete on public.render_comments to authenticated;
alter policy ta_select on public.training_assets to authenticated;
revoke select on public.api_tokens, public.contact_messages, public.project_shares from ops_bot;
alter role ops_bot nologin;
