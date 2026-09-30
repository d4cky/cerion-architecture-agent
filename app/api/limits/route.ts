import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { updateLimitSchema } from "@/lib/validation";
import { getUsageStatus } from "@/lib/usage/ledger";
import { roundUsd } from "@/lib/usage/status";

export const dynamic = "force-dynamic";

// The user's own daily limit. It can only LOWER their plan's ceiling — enforcement clamps it
// anyway (spend_effective_cap), but the API refuses a higher value outright so the account page
// can never show "Saved — $1000/day" while generation stops at the plan's $0.50.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const status = await getUsageStatus(createServiceClient(), user.id);
  return NextResponse.json({ selfCapUsd: status.selfCapUsd, tierCapUsd: status.tierCapUsd, capUsd: status.capUsd, status });
}

/** Body: { dailyCap: number | null }. null clears the personal limit (back to the plan ceiling). */
export async function PUT(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = updateLimitSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const service = createServiceClient();
  const before = await getUsageStatus(service, user.id);
  const next = parsed.data.dailyCap === null ? null : roundUsd(Math.round(parsed.data.dailyCap * 100) / 100);
  if (next !== null && before.tierCapUsd !== null && next > before.tierCapUsd) {
    return NextResponse.json(
      { error: "above_plan_limit", tierCapUsd: before.tierCapUsd, planLabel: before.planLabel },
      { status: 400 },
    );
  }

  // RLS client: the user edits their own row; the profiles guard keeps tier/approved untouched.
  const { error } = await supabase.from("profiles").update({ daily_spend_cap_usd: next }).eq("id", user.id);
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  const status = await getUsageStatus(service, user.id);
  return NextResponse.json({ selfCapUsd: status.selfCapUsd, tierCapUsd: status.tierCapUsd, capUsd: status.capUsd, status });
}
