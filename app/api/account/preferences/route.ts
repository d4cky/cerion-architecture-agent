import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { preferencesSchema } from "@/lib/validation";
import { logEvent } from "@/lib/events";

export const dynamic = "force-dynamic";

// The "Improve Cerion" switch (migration 0033). The database guard is the real enforcement: a
// browser can flip improve_models on its own row but never the operator's lock, and a locked
// account is forced out whatever it sends. This route just reads and writes the user's own row.

const isMissingColumn = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42703" || e.code === "PGRST204" || /column .* does not exist|schema cache/i.test(e.message ?? ""));

type Row = { improve_models: boolean; improve_models_locked: boolean; improve_models_updated_at: string | null };

const view = (r: Row) => ({
  available: true,
  improveModels: r.improve_models,
  locked: r.improve_models_locked,
  updatedAt: r.improve_models_updated_at,
});

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("profiles")
    .select("improve_models, improve_models_locked, improve_models_updated_at")
    .eq("id", user.id)
    .maybeSingle();
  if (isMissingColumn(error)) return NextResponse.json({ available: false });
  if (error || !data) return NextResponse.json({ error: "server_error" }, { status: 500 });
  return NextResponse.json(view(data as Row));
}

/** Body: { improveModels: boolean }. */
export async function PUT(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = preferencesSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const { data, error } = await supabase
    .from("profiles")
    .update({ improve_models: parsed.data.improveModels })
    .eq("id", user.id)
    .select("improve_models, improve_models_locked, improve_models_updated_at")
    .maybeSingle();
  if (isMissingColumn(error)) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  if (error || !data) return NextResponse.json({ error: "server_error" }, { status: 500 });

  const row = data as Row;
  if (row.improve_models_locked && parsed.data.improveModels) {
    return NextResponse.json({ ...view(row), error: "locked_by_agreement" }, { status: 409 });
  }
  // A record of the choice and when it was made — the proof an opt-out was honoured.
  await logEvent(createServiceClient(), {
    userId: user.id,
    type: "preference_changed",
    payload: { improve_models: row.improve_models },
  });
  return NextResponse.json(view(row));
}
