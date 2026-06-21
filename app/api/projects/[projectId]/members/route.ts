import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { inviteMemberSchema, removeMemberSchema } from "@/lib/validation";
import { consumeRateLimit } from "@/lib/ratelimit";
import { logEvent } from "@/lib/events";

interface MemberRow {
  invited_email: string;
  role: string;
  user_id: string | null;
}

// List collaborators. Visible to the owner and to members (RLS scopes the project read).
export async function GET(_req: NextRequest, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: project } = await supabase.from("projects").select("user_id").eq("id", projectId).single();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: members } = await supabase
    .from("project_members")
    .select("invited_email, role, user_id")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });

  return NextResponse.json({
    isOwner: project.user_id === user.id,
    members: (members ?? []).map((m: MemberRow) => ({
      email: m.invited_email,
      role: m.role,
      status: m.user_id ? "active" : "pending",
    })),
  });
}

// Invite a collaborator by email. Owner only.
export async function POST(req: NextRequest, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  if (!(await consumeRateLimit(`${user.id}:invite`, 20)))
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = inviteMemberSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  const { role } = parsed.data;

  // Owner-only: the RLS pm_insert policy also enforces this, but check explicitly for a
  // clean 403 instead of a generic RLS failure.
  const { data: project } = await supabase.from("projects").select("user_id").eq("id", projectId).single();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (project.user_id !== user.id) return NextResponse.json({ error: "only_owner_can_invite" }, { status: 403 });
  if (email === (user.email ?? "").toLowerCase())
    return NextResponse.json({ error: "cannot_invite_self" }, { status: 400 });

  // Resolve the invitee's user_id if they already have an account (else it stays pending
  // and is claimed on their next login).
  const { data: profile } = await createServiceClient()
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  const { error } = await supabase
    .from("project_members")
    .insert({ project_id: projectId, invited_email: email, role, user_id: profile?.id ?? null });
  if (error) {
    const already = error.code === "23505"; // unique_violation
    return NextResponse.json({ error: already ? "already_invited" : "server_error" }, { status: already ? 409 : 500 });
  }

  await logEvent(supabase, { userId: user.id, projectId, type: "member_invited", payload: { email, role } });
  return NextResponse.json({ ok: true, status: profile ? "active" : "pending" });
}

// Remove a collaborator. Owner only.
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = removeMemberSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const email = parsed.data.email.toLowerCase();

  const { data: project } = await supabase.from("projects").select("user_id").eq("id", projectId).single();
  if (!project) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (project.user_id !== user.id) return NextResponse.json({ error: "only_owner_can_remove" }, { status: 403 });

  const { error } = await supabase
    .from("project_members")
    .delete()
    .eq("project_id", projectId)
    .eq("invited_email", email);
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  await logEvent(supabase, { userId: user.id, projectId, type: "member_removed", payload: { email } });
  return NextResponse.json({ ok: true });
}
