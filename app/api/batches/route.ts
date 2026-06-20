import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signDownloads } from "@/lib/storage";
import { groupBatches, type BatchGroupRow } from "@/lib/batches/group";

export type { BatchHistoryEntry, BatchHistoryItem } from "@/lib/batches/group";

/** Past batch runs (render_versions sharing a batch_id), newest first. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Batch-render runs are source="revise" WITH a batch_id. (batch_id alone also
  // covers board- and compare-mode generations, which we must not list here.)
  const { data, error } = await supabase
    .from("render_versions")
    .select("id, project_id, batch_id, feedback_text, resolution, qc_score, created_at, image_url, status, projects!inner(title, user_id, deleted_at)")
    .eq("projects.user_id", user.id)
    .is("projects.deleted_at", null)
    .eq("source", "revise")
    .not("batch_id", "is", null)
    .not("image_url", "is", null)
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  type Row = {
    id: string;
    project_id: string;
    batch_id: string;
    feedback_text: string | null;
    resolution: string | null;
    qc_score: number | null;
    created_at: string;
    image_url: string;
    projects: { title: string } | { title: string }[];
  };
  const rows = (data ?? []) as unknown as Row[];

  const service = createServiceClient();
  const signed = await signDownloads(service, rows.map((r) => r.image_url));

  const groupRows: BatchGroupRow[] = rows.flatMap((r) => {
    const url = signed.get(r.image_url);
    if (!url) return [];
    const project = Array.isArray(r.projects) ? r.projects[0] : r.projects;
    return [{
      id: r.id,
      project_id: r.project_id,
      batch_id: r.batch_id,
      feedback_text: r.feedback_text,
      resolution: r.resolution,
      qc_score: r.qc_score,
      created_at: r.created_at,
      project_title: project?.title ?? "Untitled",
      signedUrl: url,
    }];
  });

  return NextResponse.json({ batches: groupBatches(groupRows) });
}
