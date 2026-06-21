// A Figma-style pinned comment on a render. x/y are normalised fractions (0..1) of the
// render viewport so a pin lands on the same spot across any screen size.
export interface RenderComment {
  id: string;
  version_id: string;
  project_id: string;
  user_id: string | null;
  author_email: string;
  body: string;
  x: number;
  y: number;
  resolved: boolean;
  created_at: string;
}
