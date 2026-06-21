import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { updateCommentSchema } from "@/lib/validation";

// Resolve / reopen a comment. RLS (rc_update) restricts this to the author or owner.
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ commentId: string }> }) {
  const { commentId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = updateCommentSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const { data, error } = await supabase
    .from("render_comments")
    .update({ resolved: parsed.data.resolved })
    .eq("id", commentId)
    .select("id")
    .maybeSingle();
  // RLS yields no updated row (and/or an error) when the user isn't the author/owner.
  if (error || !data) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  return NextResponse.json({ ok: true });
}

// Delete a comment. RLS (rc_delete) restricts this to the author or owner.
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ commentId: string }> }) {
  const { commentId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("render_comments")
    .delete()
    .eq("id", commentId)
    .select("id")
    .maybeSingle();
  if (error || !data) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  return NextResponse.json({ ok: true });
}
