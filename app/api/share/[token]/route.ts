import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signDownload } from "@/lib/storage";
import { isExpired } from "@/lib/share/expiry";

export interface SharedRender {
  id: string;
  title: string | null;
  qcScore: number | null;
  createdAt: string;
  signedUrl: string;
}

export interface SharedProject {
  projectTitle: string;
  label: string | null;
  allowDownload: boolean;
  renders: SharedRender[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public, read-only view of a project's renders for anyone holding a valid share token. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!UUID_RE.test(token)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // Service role — the token itself is the capability; verify it's active & not on a trashed project.
  const service = createServiceClient();

  const { data: share } = await service
    .from("project_shares")
    .select("project_id, revoked_at, label, expires_at, allow_download")
    .eq("token", token)
    .maybeSingle();
  if (!share || share.revoked_at) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (isExpired(share.expires_at)) return NextResponse.json({ error: "expired" }, { status: 410 });

  const { data: project } = await service
    .from("projects")
    .select("title, deleted_at")
    .eq("id", share.project_id)
    .maybeSingle();
  if (!project || project.deleted_at) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: versions } = await service
    .from("render_versions")
    .select("id, title, qc_score, created_at, image_url, status")
    .eq("project_id", share.project_id)
    .in("status", ["ready", "approved"])
    .not("image_url", "is", null)
    .order("created_at", { ascending: true });

  const renders: SharedRender[] = await Promise.all(
    (versions ?? []).map(async (v) => ({
      id: v.id,
      title: v.title,
      qcScore: v.qc_score,
      createdAt: v.created_at,
      signedUrl: await signDownload(service, v.image_url as string),
    })),
  );

  const body: SharedProject = {
    projectTitle: project.title,
    label: share.label ?? null,
    allowDownload: share.allow_download ?? true,
    renders,
  };
  return NextResponse.json(body);
}
