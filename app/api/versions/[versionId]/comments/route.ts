import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createCommentSchema } from "@/lib/validation";
import { consumeRateLimit } from "@/lib/ratelimit";
import { logEvent } from "@/lib/events";

// List comments pinned to a render version. RLS scopes reads to project members/owner.
export async function GET(_req: NextRequest, ctx: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: comments } = await supabase
    .from("render_comments")
    .select("id, version_id, project_id, user_id, author_email, body, x, y, resolved, created_at")
    .eq("version_id", versionId)
    .order("created_at", { ascending: true });

  return NextResponse.json({ comments: comments ?? [] });
}

// Pin a new comment to a render version. Any member (owner/editor/viewer) may comment.
export async function POST(req: NextRequest, ctx: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!(await consumeRateLimit(`${user.id}:comment`, 60)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = createCommentSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  // Derive the project from the version (RLS already restricts which versions are visible).
  const { data: version } = await supabase
    .from("render_versions")
    .select("project_id")
    .eq("id", versionId)
    .single();
  if (!version) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: comment, error } = await supabase
    .from("render_comments")
    .insert({
      project_id: version.project_id,
      version_id: versionId,
      user_id: user.id,
      author_email: user.email ?? "",
      body: parsed.data.body,
      x: parsed.data.x,
      y: parsed.data.y,
    })
    .select("id, version_id, project_id, user_id, author_email, body, x, y, resolved, created_at")
    .single();
  // RLS rejects a non-member with an error rather than inserting → surface a clean 403.
  if (error || !comment) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  await logEvent(supabase, { userId: user.id, projectId: version.project_id, type: "comment_added", payload: { versionId } });
  return NextResponse.json({ comment }, { status: 201 });
}
