import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signRenders } from "@/lib/storage";
import type { InputType } from "@/lib/engine/types";

export interface RenderItem {
  id: string;
  projectId: string;
  projectTitle: string;
  inputKind: InputType;
  title: string | null;
  modelUsed: string | null;
  qcScore: number | null;
  createdAt: string;
  signedUrl: string;
  thumbUrl?: string;
}

/** Lists the user's ready/approved renders (with a stored image) across all live projects. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS scopes to the owner via the projects join.
  const { data, error } = await supabase
    .from("render_versions")
    .select("id, project_id, title, model_used, qc_score, created_at, image_url, status, projects!inner(title, input_kind, user_id, deleted_at)")
    .eq("projects.user_id", user.id)
    .is("projects.deleted_at", null)
    .in("status", ["ready", "approved"])
    .not("image_url", "is", null)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  type Row = {
    id: string;
    project_id: string;
    title: string | null;
    model_used: string | null;
    qc_score: number | null;
    created_at: string;
    image_url: string;
    projects: { title: string; input_kind: InputType } | { title: string; input_kind: InputType }[];
  };

  const rows = (data ?? []) as unknown as Row[];
  const service = createServiceClient();

  // One batched signing call instead of N — avoids the 504/timeout when there are many renders.
  // Signs thumbnails alongside so the grid serves tiny previews, not full-res renders.
  const signed = await signRenders(service, rows.map((r) => r.image_url));

  const items: RenderItem[] = rows.flatMap((r) => {
    const rendered = signed.get(r.image_url);
    if (!rendered) return []; // skip renders we couldn't sign rather than failing the whole request
    const project = Array.isArray(r.projects) ? r.projects[0] : r.projects;
    return [{
      id: r.id,
      projectId: r.project_id,
      projectTitle: project?.title ?? "Untitled",
      inputKind: project?.input_kind ?? "photoreal_edit",
      title: r.title,
      modelUsed: r.model_used,
      qcScore: r.qc_score,
      createdAt: r.created_at,
      signedUrl: rendered.url,
      thumbUrl: rendered.thumbUrl,
    }];
  });

  return NextResponse.json({ renders: items });
}
