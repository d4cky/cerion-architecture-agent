import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getUsageStatus } from "@/lib/usage/ledger";

export type { UsageStatus } from "@/lib/usage/status";
/** @deprecated use UsageStatus — kept so existing imports keep compiling. */
export type { UsageStatus as SpendStatus } from "@/lib/usage/status";

export const dynamic = "force-dynamic";

// The calling user's usage for today: plan, spent, cap, remaining, reset time, state. Computed by
// the same SQL (spend_status) the engine gateway's reservations are checked against, so the meter can
// never disagree with when generation is actually refused. Every usage surface reads this.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  try {
    const status = await getUsageStatus(createServiceClient(), user.id);
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[spend] status failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "usage_unavailable" }, { status: 503 });
  }
}
