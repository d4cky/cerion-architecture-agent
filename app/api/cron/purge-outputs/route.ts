import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { logEvent } from "@/lib/events";
import { r2Delete, r2ListOlderThan } from "@/lib/storage/r2";
import { OUTPUTS_PREFIX, OUTPUT_RETENTION_DAYS } from "@/lib/engine/gateway/jobs";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Nightly: delete render candidates nobody kept. Every finished render lands under
 * outputs/<user>/…; keeping one copies it to the version's own key (/api/versions, headless), so
 * whatever is still under outputs/ after OUTPUT_RETENTION_DAYS is a discarded draft. This is what
 * makes the Privacy Policy's "purged within 30 days" true. An R2 lifecycle rule on the same prefix
 * does the same job and can safely run alongside it.
 */

/** Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`. Reject anything else. */
function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

async function handle(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const before = new Date(Date.now() - OUTPUT_RETENTION_DAYS * 86_400_000);
  const keys = (await r2ListOlderThan(OUTPUTS_PREFIX, before)).filter((k) => k.startsWith(OUTPUTS_PREFIX));
  await r2Delete(keys);

  await logEvent(createServiceClient(), {
    type: "cron_purge_outputs",
    payload: { deleted: keys.length, before: before.toISOString() },
  });
  return NextResponse.json({ deleted: keys.length });
}

export const GET = handle;
export const POST = handle;
