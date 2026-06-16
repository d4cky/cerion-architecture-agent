import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/events";

type Ctx = { params: Promise<{ projectId: string }> };

async function requireOwner(projectId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  const { data: project } = await supabase
    .from("projects")
    .select("id, deleted_at")
    .eq("id", projectId)
    .single();
  if (!project || project.deleted_at) return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  return { supabase, user };
}

/** Current active share link for a project, if any. */
export async function GET(_req: Request, ctx: Ctx) {
  const { projectId } = await ctx.params;
  const auth = await requireOwner(projectId);
  if ("error" in auth) return auth.error;

  const { data } = await auth.supabase
    .from("project_shares")
    .select("token, created_at")
    .eq("project_id", projectId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ share: data ?? null });
}

/** Create a share link (or return the existing active one). */
export async function POST(_req: Request, ctx: Ctx) {
  const { projectId } = await ctx.params;
  const auth = await requireOwner(projectId);
  if ("error" in auth) return auth.error;

  const { data: existing } = await auth.supabase
    .from("project_shares")
    .select("token, created_at")
    .eq("project_id", projectId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) return NextResponse.json({ share: existing });

  const { data, error } = await auth.supabase
    .from("project_shares")
    .insert({ project_id: projectId, created_by: auth.user.id })
    .select("token, created_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logEvent(auth.supabase, { userId: auth.user.id, projectId, type: "share_created" });
  return NextResponse.json({ share: data });
}

/** Revoke all active share links for a project. */
export async function DELETE(_req: Request, ctx: Ctx) {
  const { projectId } = await ctx.params;
  const auth = await requireOwner(projectId);
  if ("error" in auth) return auth.error;

  const { error } = await auth.supabase
    .from("project_shares")
    .update({ revoked_at: new Date().toISOString() })
    .eq("project_id", projectId)
    .is("revoked_at", null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logEvent(auth.supabase, { userId: auth.user.id, projectId, type: "share_revoked" });
  return NextResponse.json({ ok: true });
}
