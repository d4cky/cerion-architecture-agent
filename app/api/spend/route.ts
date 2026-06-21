import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sumTodayCostUsd } from "@/lib/spend";
import { resolveDailyCap } from "@/lib/usage/limits";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const todaySpend = await sumTodayCostUsd(supabase);
  const { data: profile } = await supabase
    .from("profiles")
    .select("daily_spend_cap_usd")
    .eq("id", user.id)
    .maybeSingle();
  const cap = resolveDailyCap(
    (profile as { daily_spend_cap_usd?: number | null } | null)?.daily_spend_cap_usd ?? null,
    Number(process.env.DAILY_SPEND_CAP_USD ?? 2),
  );
  return NextResponse.json({ todaySpend, cap });
}
