import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { sumLedgerTodayUsd } from "@/lib/spend";
import { readUserCapInputs } from "@/lib/usage/enforce";
import { effectiveUserCap } from "@/lib/usage/limits";

export interface SpendStatus {
  todaySpend: number;
  /** Effective daily cap in USD, or null when uncapped (admin). */
  cap: number | null;
  /** Remaining budget today in USD, or null when uncapped. */
  remaining: number | null;
  tier: "trial" | "paid" | "admin";
}

// Live spend status for the calling user — today's spend vs their tier cap. Drives the header
// budget badge and matches exactly what the fal proxy enforces (lib/usage/enforce).
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Read from the same authoritative ledger the fal proxy enforces against, so the badge the
  // user sees matches exactly when generation will be blocked.
  const todaySpend = await sumLedgerTodayUsd(createServiceClient(), user.id);
  const { tier, profileCap } = await readUserCapInputs(supabase, user.id);
  const effective = effectiveUserCap(tier, profileCap);
  const cap = Number.isFinite(effective) ? effective : null;
  const remaining = cap === null ? null : Math.max(0, cap - todaySpend);

  const body: SpendStatus = { todaySpend, cap, remaining, tier };
  return NextResponse.json(body);
}
