-- Figma-style contextual comments: pin feedback to a spot on a specific render version.
-- Any project member (owner / editor / viewer) can comment; an author or the project
-- owner can resolve or delete. Reuses the SECURITY DEFINER helpers from 0015 so policies
-- don't re-trigger RLS (no recursion).

CREATE TABLE IF NOT EXISTS render_comments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_id   uuid NOT NULL REFERENCES render_versions(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_email text NOT NULL,
  body         text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  -- normalised pin position on the render (0..1 fractions)
  x            double precision NOT NULL CHECK (x >= 0 AND x <= 1),
  y            double precision NOT NULL CHECK (y >= 0 AND y <= 1),
  resolved     boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS render_comments_version_idx ON render_comments(version_id, created_at);
CREATE INDEX IF NOT EXISTS render_comments_project_idx ON render_comments(project_id);

ALTER TABLE render_comments ENABLE ROW LEVEL SECURITY;

-- Read: owner or any member of the project.
CREATE POLICY rc_select ON render_comments FOR SELECT
  USING (is_project_owner(project_id) OR is_project_member(project_id));

-- Create: owner or member, and only as yourself.
CREATE POLICY rc_insert ON render_comments FOR INSERT
  WITH CHECK (
    (is_project_owner(project_id) OR is_project_member(project_id))
    AND user_id = auth.uid()
  );

-- Resolve / edit: the author or the project owner.
CREATE POLICY rc_update ON render_comments FOR UPDATE
  USING (user_id = auth.uid() OR is_project_owner(project_id))
  WITH CHECK (user_id = auth.uid() OR is_project_owner(project_id));

-- Delete: the author or the project owner.
CREATE POLICY rc_delete ON render_comments FOR DELETE
  USING (user_id = auth.uid() OR is_project_owner(project_id));
