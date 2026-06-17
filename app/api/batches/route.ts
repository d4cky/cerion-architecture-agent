import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signDownloads } from "@/lib/storage";

export interface BatchHistoryItem {
  id: string;
  projectId: string;
  projectTitle: string;
  qcScore: number | null;
  signedUrl: string;
}

export interface BatchHistoryEntry {
  batchId: string;
  createdAt: string;
  brief: string;
  resolution: string;
  count: number;
  projectTitles: string[];
  items: BatchHistoryItem[];
}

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

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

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

  const map = new Map<string, BatchHistoryEntry>();
  for (const r of rows) {
    const url = signed.get(r.image_url);
    if (!url) continue;
    const project = Array.isArray(r.projects) ? r.projects[0] : r.projects;
    const title = project?.title ?? "Untitled";
    let entry = map.get(r.batch_id);
    if (!entry) {
      entry = {
        batchId: r.batch_id,
        createdAt: r.created_at,
        brief: r.feedback_text ?? "",
        resolution: r.resolution ?? "draft",
        count: 0,
        projectTitles: [],
        items: [],
      };
      map.set(r.batch_id, entry);
    }
    entry.items.push({ id: r.id, projectId: r.project_id, projectTitle: title, qcScore: r.qc_score, signedUrl: url });
    entry.count += 1;
    if (!entry.projectTitles.includes(title)) entry.projectTitles.push(title);
    // Keep the newest timestamp for the batch.
    if (r.created_at > entry.createdAt) entry.createdAt = r.created_at;
  }

  const batches = [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return NextResponse.json({ batches });
}
