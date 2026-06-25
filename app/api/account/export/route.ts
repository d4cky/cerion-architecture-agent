import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

// GDPR data portability: returns everything we hold for the calling user as a JSON download.
// RLS scopes every table to the user's own rows, so no explicit user filter is needed.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const [profile, projects, versions, events, comments, tokens] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("projects").select("*"),
    supabase.from("render_versions").select("*"),
    supabase.from("events").select("*"),
    supabase.from("render_comments").select("*"),
    supabase.from("api_tokens").select("id, name, created_at, last_used_at"),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email, created_at: user.created_at },
    profile: profile.data ?? null,
    projects: projects.data ?? [],
    renderVersions: versions.data ?? [],
    events: events.data ?? [],
    comments: comments.data ?? [],
    apiTokens: tokens.data ?? [],
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="cerion-data-${user.id}.json"`,
    },
  });
}
