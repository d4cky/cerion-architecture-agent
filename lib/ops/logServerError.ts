import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

/** Strip anything identifying or secret from an error message before it is stored. */
export function scrubMessage(text: string): string {
  return text
    .replace(/Bearer\s+\S+/gi, "Bearer <redacted>")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<email>")
    .replace(/https?:\/\/\S+/g, "<url>")
    .slice(0, 300);
}

/**
 * Record a server error as an `events` row (type 'server_error', no user or project) for the Ops
 * metrics endpoint. Never logs request bodies, prompts, user ids or emails. Fire-and-forget: never
 * throws and never rejects, so it cannot break the route it instruments.
 */
export function logServerError(e: { route: string; code: string | number; error: unknown }): void {
  try {
    const raw = e.error instanceof Error ? e.error.message : String(e.error ?? "");
    const payload = {
      route: e.route,
      code: String(e.code),
      message: scrubMessage(raw),
      deploy_sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    };
    void Promise.resolve()
      .then(() => createServiceClient().from("events").insert({ type: "server_error", payload }))
      .catch(() => {});
  } catch {
    // swallow: error logging must never fail the request
  }
}
