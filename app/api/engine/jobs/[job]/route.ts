import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logEvent } from "@/lib/events";
import { openJob } from "@/lib/engine/gateway/token";
import { scrubDetail, viewJob } from "@/lib/engine/gateway/jobs";

export const runtime = "nodejs";
// A landed render is copied to our storage before it is returned; 4K outputs can be large.
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Poll a job the gateway started. Answers queued (with position) → running → done (with a URL on
 * our CDN) or failed (with an engine error code). The token only opens for the user who started
 * the job; anything else — forged, expired, someone else's — is simply an unknown job.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ job: string }> }) {
  const { job } = await ctx.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const claims = openJob(job, user.id);
  if (!claims) return NextResponse.json({ error: "unknown_job" }, { status: 404, headers: NO_STORE });

  try {
    const { view, failure } = await viewJob(claims);
    if (failure) {
      console.error("[engine] job failed:", claims.k, failure.detail);
      await logEvent(createServiceClient(), {
        userId: user.id,
        type: "generate_failed",
        payload: { model: claims.k, cost_usd: 0, failure_reason: failure.code, detail: scrubDetail(failure.detail) },
      });
    }
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (e) {
    // Status unreachable or the output couldn't be copied: transient from the browser's side —
    // it keeps polling, and the next poll retries the copy (keyed per job, so never duplicated).
    console.error("[engine] poll failed:", claims.k, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "engine_unavailable" }, { status: 503, headers: NO_STORE });
  }
}
