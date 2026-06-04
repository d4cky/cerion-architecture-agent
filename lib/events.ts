import type { SupabaseClient } from "@supabase/supabase-js";

export async function logEvent(
  sb: SupabaseClient,
  e: { userId?: string; projectId?: string; versionId?: string; type: string; payload?: unknown },
) {
  await sb.from("events").insert({
    user_id: e.userId ?? null,
    project_id: e.projectId ?? null,
    version_id: e.versionId ?? null,
    type: e.type,
    payload: e.payload ?? {},
  });
}
