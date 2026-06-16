-- Read-only share links: a tokenised, revocable public view of a project's renders.
-- Public reads are served by a service-role route handler (no anon RLS needed); owners
-- manage their own links under the existing project-ownership policy.
CREATE TABLE IF NOT EXISTS project_shares (
  token       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  created_by  uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz NULL
);

CREATE INDEX IF NOT EXISTS project_shares_project_idx ON project_shares (project_id);

ALTER TABLE project_shares ENABLE ROW LEVEL SECURITY;

-- Owners manage links for projects they own. Public reads bypass RLS via the service role.
CREATE POLICY own_shares ON project_shares
  FOR ALL USING (
    EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM projects p WHERE p.id = project_id AND p.user_id = auth.uid())
  );
