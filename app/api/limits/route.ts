import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { updateLimitSchema } from "@/lib/validation";
import { resolveDailyCap, isCustomCap } from "@/lib/usage/limits";

function systemDefault(): number {
  return Number(process.env.DAILY_SPEND_CAP_USD ?? 2);
}

// Current spending limit for the user: their override (if any), the resolved effective cap,
// and the system default to show as a baseline.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: profile } = await supabase
    .from("profiles")
    .select("daily_spend_cap_usd")
    .eq("id", user.id)
    .maybeSingle();
  const stored = (profile as { daily_spend_cap_usd?: number | null } | null)?.daily_spend_cap_usd ?? null;
  const fallback = systemDefault();

  return NextResponse.json({
    dailyCap: resolveDailyCap(stored, fallback),
    custom: isCustomCap(stored),
    defaultCap: fallback,
  });
}

// Set the user's daily spend cap. Upsert so it works even if the profile row is missing.
export async function PUT(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = updateLimitSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const dailyCap = Math.round(parsed.data.dailyCap * 100) / 100;
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: user.id, daily_spend_cap_usd: dailyCap }, { onConflict: "id" });
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  return NextResponse.json({ dailyCap, custom: true, defaultCap: systemDefault() });
}
