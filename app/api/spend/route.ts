import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sumTodayCostUsd } from "@/lib/spend";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const todaySpend = await sumTodayCostUsd(supabase);
  const cap = Number(process.env.DAILY_SPEND_CAP_USD ?? 2);
  return NextResponse.json({ todaySpend, cap });
}
