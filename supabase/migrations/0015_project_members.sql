-- Team collaboration: invite multiple users to a project as editors or viewers.
-- Owner access is unchanged; these policies are ADDITIVE (RLS policies are OR'd), so
-- nothing existing is removed — members simply gain scoped access on top.

CREATE TABLE IF NOT EXISTS project_members (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id       uuid REFERENCES auth.users(id) ON DELETE CASCADE,  -- NULL = pending until the invitee logs in
  invited_email text NOT NULL,
  role          text NOT NULL DEFAULT 'editor' CHECK (role IN ('editor', 'viewer')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, invited_email)
);
CREATE INDEX IF NOT EXISTS project_members_user_idx  ON project_members(user_id);
CREATE INDEX IF NOT EXISTS project_members_email_idx ON project_members(invited_email);

-- SECURITY DEFINER helpers run with the owner's rights, so querying project_members /
-- projects inside a policy does NOT re-trigger their RLS (avoids infinite recursion).
CREATE OR REPLACE FUNCTION is_project_owner(pid uuid) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM projects WHERE id = pid AND user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION is_project_member(pid uuid) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM project_members WHERE project_id = pid AND user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION can_edit_project(pid uuid) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM projects WHERE id = pid AND user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM project_members
                 WHERE project_id = pid AND user_id = auth.uid() AND role = 'editor');
$$;

ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;

-- Members of a project (and its owner) can see the roster; only the owner mutates it.
CREATE POLICY pm_select ON project_members FOR SELECT
  USING (is_project_owner(project_id) OR user_id = auth.uid());
CREATE POLICY pm_insert ON project_members FOR INSERT
  WITH CHECK (is_project_owner(project_id));
CREATE POLICY pm_delete ON project_members FOR DELETE
  USING (is_project_owner(project_id));

-- Members can read shared projects; editors can update them.
CREATE POLICY projects_member_select ON projects FOR SELECT
  USING (is_project_member(id));
CREATE POLICY projects_member_update ON projects FOR UPDATE
  USING (can_edit_project(id)) WITH CHECK (can_edit_project(id));

-- Members can read renders; editors can add/update them.
CREATE POLICY versions_member_select ON render_versions FOR SELECT
  USING (is_project_member(project_id));
CREATE POLICY versions_member_insert ON render_versions FOR INSERT
  WITH CHECK (can_edit_project(project_id));
CREATE POLICY versions_member_update ON render_versions FOR UPDATE
  USING (can_edit_project(project_id)) WITH CHECK (can_edit_project(project_id));
