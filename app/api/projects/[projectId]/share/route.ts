import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/events";

type Ctx = { params: Promise<{ projectId: string }> };

const SHARE_COLS = "token, created_at, label, expires_at, allow_download";

const optionsSchema = z.object({
  label: z.string().trim().max(120).nullable().optional(),
  // Days from now until the link expires; null clears the expiry.
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
  allowDownload: z.boolean().optional(),
});

function expiryFromDays(days: number | null | undefined): string | null | undefined {
  if (days === undefined) return undefined; // leave unchanged
  if (days === null) return null; // clear
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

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
    .select(SHARE_COLS)
    .eq("project_id", projectId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ share: data ?? null });
}

/** Create a share link (or return the existing active one), with optional settings. */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { projectId } = await ctx.params;
  const auth = await requireOwner(projectId);
  if ("error" in auth) return auth.error;

  const parsed = optionsSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  const opts = parsed.data;

  const { data: existing } = await auth.supabase
    .from("project_shares")
    .select(SHARE_COLS)
    .eq("project_id", projectId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) return NextResponse.json({ share: existing });

  const { data, error } = await auth.supabase
    .from("project_shares")
    .insert({
      project_id: projectId,
      created_by: auth.user.id,
      label: opts.label ?? null,
      expires_at: expiryFromDays(opts.expiresInDays) ?? null,
      allow_download: opts.allowDownload ?? true,
    })
    .select(SHARE_COLS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logEvent(auth.supabase, { userId: auth.user.id, projectId, type: "share_created" });
  return NextResponse.json({ share: data });
}

/** Update settings on the active share link. */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { projectId } = await ctx.params;
  const auth = await requireOwner(projectId);
  if ("error" in auth) return auth.error;

  const parsed = optionsSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  const opts = parsed.data;

  const patch: Record<string, unknown> = {};
  if (opts.label !== undefined) patch.label = opts.label;
  if (opts.allowDownload !== undefined) patch.allow_download = opts.allowDownload;
  const expiry = expiryFromDays(opts.expiresInDays);
  if (expiry !== undefined) patch.expires_at = expiry;
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: "no_fields" }, { status: 400 });

  // Update the project's active link only.
  const { data: active } = await auth.supabase
    .from("project_shares")
    .select("token")
    .eq("project_id", projectId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!active) return NextResponse.json({ error: "no_active_share" }, { status: 404 });

  const { data, error } = await auth.supabase
    .from("project_shares")
    .update(patch)
    .eq("token", active.token)
    .select(SHARE_COLS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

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
