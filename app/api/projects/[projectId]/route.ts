import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signRenders } from "@/lib/storage";
import { collectProjectStoragePaths, removeStorageObjects } from "@/lib/projects/storageCleanup";
import { projectActionSchema } from "@/lib/validation";
import { logEvent } from "@/lib/events";
import type { RenderVersion } from "@/lib/db/types";

export async function GET(_req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS scopes both reads to the owner (includes trashed projects).
  const { data: project } = await supabase.from("projects").select("*").eq("id", projectId).single();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // The caller's role drives read-only (viewer) vs edit (owner/editor) UI.
  let myRole: "owner" | "editor" | "viewer" = "owner";
  if (project.user_id !== user.id) {
    const { data: m } = await supabase
      .from("project_members")
      .select("role")
      .eq("project_id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();
    myRole = ((m as { role?: string } | null)?.role as "editor" | "viewer") ?? "viewer";
  }

  const { data: versions } = await supabase
    .from("render_versions")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  const service = createServiceClient();
  // Sign every version's path in ONE storage round-trip instead of N — far faster
  // and avoids piling up createSignedUrl calls (which can 504) on large histories.
  const paths = (versions ?? []).map((v) => v.image_url).filter((p): p is string => !!p);
  const signed = await signRenders(service, paths);
  const withUrls: RenderVersion[] = (versions ?? []).map((v) => {
    const r = v.image_url ? signed.get(v.image_url) : undefined;
    return { ...v, signedUrl: r?.url, thumbUrl: r?.thumbUrl };
  });

  return NextResponse.json({ project, versions: withUrls, myRole });
}

/** Soft-delete (trash) or restore a project. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = projectActionSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const { data: project } = await supabase.from("projects").select("id, deleted_at").eq("id", projectId).single();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (parsed.data.action === "rename") {
    if (project.deleted_at) return NextResponse.json({ error: "project_trashed" }, { status: 400 });
    const { data, error } = await supabase
      .from("projects")
      .update({ title: parsed.data.title })
      .eq("id", projectId)
      .select()
      .single();
    if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
    await logEvent(supabase, { userId: user.id, projectId, type: "project_renamed", payload: { title: parsed.data.title } });
    return NextResponse.json({ project: data });
  }

  if (parsed.data.action === "trash") {
    if (project.deleted_at) return NextResponse.json({ project });
    const { data, error } = await supabase
      .from("projects")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", projectId)
      .select()
      .single();
    if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
    await logEvent(supabase, { userId: user.id, projectId, type: "project_trashed" });
    return NextResponse.json({ project: data });
  }

  if (!project.deleted_at) return NextResponse.json({ project });
  const { data, error } = await supabase
    .from("projects")
    .update({ deleted_at: null })
    .eq("id", projectId)
    .select()
    .single();
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  await logEvent(supabase, { userId: user.id, projectId, type: "project_restored" });
  return NextResponse.json({ project: data });
}

/** Permanent delete — only allowed after the project is already in trash. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: project } = await supabase.from("projects").select("*").eq("id", projectId).single();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!project.deleted_at) {
    return NextResponse.json({ error: "must_trash_first" }, { status: 400 });
  }

  const { data: versions } = await supabase
    .from("render_versions")
    .select("image_url")
    .eq("project_id", projectId);

  const service = createServiceClient();
  const paths = collectProjectStoragePaths(project, versions ?? []);
  try {
    await removeStorageObjects(service, paths);
  } catch (e) {
    return NextResponse.json({ error: `storage_cleanup_failed: ${(e as Error).message}` }, { status: 502 });
  }

  const { error } = await supabase.from("projects").delete().eq("id", projectId);
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  await logEvent(supabase, {
    userId: user.id,
    projectId,
    type: "project_deleted_permanent",
    payload: { storagePaths: paths.length },
  });

  return NextResponse.json({ ok: true });
}
