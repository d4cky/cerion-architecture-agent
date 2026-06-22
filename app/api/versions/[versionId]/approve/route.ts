import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/events";
import { captureTrainingAsset } from "@/lib/flywheel/capture";

export async function POST(_req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // RLS ensures the user can only update versions in their own projects.
  const { data, error } = await supabase
    .from("render_versions")
    .update({ status: "approved" })
    .eq("id", versionId)
    .select()
    .single();
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  await logEvent(supabase, { userId: user.id, versionId, type: "approved" });
  // Data flywheel: an approval is the strongest training signal — capture this (input → prompt →
  // render) triple. Best-effort; never blocks the approval.
  await captureTrainingAsset(supabase, { versionId, userId: user.id });
  // Optional: trigger a client-driven 'final' re-gen (Phase 6+).
  return NextResponse.json(data);
}
