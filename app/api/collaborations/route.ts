import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export interface CollaborationMember {
  email: string;
  role: string;
  status: "active" | "pending";
}
export interface Collaboration {
  id: string;
  title: string;
  shared: boolean; // true = owned by someone else, you're a collaborator
  members: CollaborationMember[];
}

/**
 * Projects the user collaborates on: ones they own that have collaborators, plus ones
 * shared with them. RLS already returns owned + shared projects, so this just groups in
 * the membership roster.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: projects } = await supabase
    .from("projects")
    .select("id, title, user_id, created_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  const ids = (projects ?? []).map((p) => p.id);
  const byProject = new Map<string, CollaborationMember[]>();
  if (ids.length > 0) {
    const { data: members } = await supabase
      .from("project_members")
      .select("project_id, invited_email, role, user_id")
      .in("project_id", ids);
    for (const m of members ?? []) {
      const arr = byProject.get(m.project_id) ?? [];
      arr.push({ email: m.invited_email, role: m.role, status: m.user_id ? "active" : "pending" });
      byProject.set(m.project_id, arr);
    }
  }

  const collaborations: Collaboration[] = (projects ?? [])
    .map((p) => ({
      id: p.id,
      title: p.title,
      shared: p.user_id !== user.id,
      members: byProject.get(p.id) ?? [],
    }))
    .filter((p) => p.shared || p.members.length > 0);

  return NextResponse.json({ collaborations });
}
