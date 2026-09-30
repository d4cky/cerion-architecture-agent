import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/** Operational fields that describe our infrastructure, not the user — left out of the export. */
const INTERNAL_EVENT_KEYS = ["detail", "failure_reason", "target", "provider", "status", "via"];

function exportableEvent(e: Record<string, unknown>) {
  const payload = { ...((e.payload as Record<string, unknown> | null) ?? {}) };
  for (const k of INTERNAL_EVENT_KEYS) delete payload[k];
  return { id: e.id, type: e.type, project_id: e.project_id, version_id: e.version_id, created_at: e.created_at, payload };
}

export const runtime = "nodejs";

// GDPR data portability: returns everything we hold for the calling user as a JSON download.
// RLS scopes every table to the user's own rows, so no explicit user filter is needed — except
// events, which browsers can no longer read (0031): those are read with the service role,
// filtered to this user, and stripped of operational fields.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const [profile, projects, versions, events, comments, tokens] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("projects").select("*"),
    supabase.from("render_versions").select("*"),
    createServiceClient().from("events").select("*").eq("user_id", user.id),
    supabase.from("render_comments").select("*"),
    supabase.from("api_tokens").select("id, name, created_at, last_used_at"),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email, created_at: user.created_at },
    profile: profile.data ?? null,
    projects: projects.data ?? [],
    renderVersions: versions.data ?? [],
    events: (events.data ?? []).map((e) => exportableEvent(e as Record<string, unknown>)),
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
