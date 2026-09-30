import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { consumeRateLimit } from "@/lib/ratelimit";
import { getUsageStatus } from "@/lib/usage/ledger";
import { logEvent } from "@/lib/events";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;

// "Request more capacity" from the limit-reached state. There's no billing yet, so this is the
// honest next step: record the ask where the operator will see it. cerion-hub's user list reads
// `upgrade_requested` events and flags the user. One request per user per day.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { note?: unknown };
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

  if (!(await consumeRateLimit(`${user.id}:request-more`, 1, DAY_MS))) {
    return NextResponse.json({ ok: true, alreadyRequested: true });
  }

  const service = createServiceClient();
  const status = await getUsageStatus(service, user.id);
  await logEvent(service, {
    userId: user.id,
    type: "upgrade_requested",
    payload: { tier: status.tier, credits_used: status.credits.used, credits_limit: status.credits.limit, state: status.state, note: note || null },
  });
  return NextResponse.json({ ok: true, alreadyRequested: false });
}
