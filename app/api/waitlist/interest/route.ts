import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { waitlistInterestSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

// The waitlist's one question (migration 0037): which plan the person would pick at launch, and
// who would pay. Any signed-in user may answer, approved or not — it's their own profile row, which
// RLS already lets them write, and profiles_guard keeps tier/approved out of reach.

const isMissingColumn = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || /column .* does not exist|schema cache/i.test(e.message ?? ""));

/** Body: { plan: "student" | "solo" | "studio" | "unsure", payer?: "me" | "firm" | null }. */
export async function PUT(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = waitlistInterestSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const answer = { plan_interest: parsed.data.plan, payer: parsed.data.payer ?? null, interest_at: new Date().toISOString() };
  const { error } = await supabase.from("profiles").update(answer).eq("id", user.id);
  if (isMissingColumn(error)) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  return NextResponse.json({ plan: answer.plan_interest, payer: answer.payer });
}
