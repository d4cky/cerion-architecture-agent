import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signDownload } from "@/lib/storage";
import type { RenderVersion } from "@/lib/db/types";

export async function GET(_req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS scopes both reads to the owner.
  const { data: project } = await supabase.from("projects").select("*").eq("id", projectId).single();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: versions } = await supabase
    .from("render_versions")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  // Sign download URLs (private bucket) with the service client.
  const service = createServiceClient();
  const withUrls: RenderVersion[] = await Promise.all(
    (versions ?? []).map(async (v) => ({
      ...v,
      signedUrl: v.image_url ? await signDownload(service, v.image_url) : undefined,
    })),
  );

  return NextResponse.json({ project, versions: withUrls });
}
