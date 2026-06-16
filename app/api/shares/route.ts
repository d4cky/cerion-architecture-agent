import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export interface ShareSummary {
  projectId: string;
  token: string;
  createdAt: string;
}

/** All active share links the user owns, in one round-trip (RLS scopes to the owner). */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("project_shares")
    .select("project_id, token, created_at, projects!inner(user_id, deleted_at)")
    .eq("projects.user_id", user.id)
    .is("projects.deleted_at", null)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  type Row = { project_id: string; token: string; created_at: string };
  // One active link per project; first wins (newest, via order above).
  const seen = new Set<string>();
  const shares: ShareSummary[] = [];
  for (const r of (data ?? []) as unknown as Row[]) {
    if (seen.has(r.project_id)) continue;
    seen.add(r.project_id);
    shares.push({ projectId: r.project_id, token: r.token, createdAt: r.created_at });
  }

  return NextResponse.json({ shares });
}
