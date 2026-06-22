import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Returns the trained style LoRA the draft loop should apply for this project, if any. RLS
 * (firm_loras.fl_select) already restricts visibility to the caller's own / their firm's LoRAs;
 * we just prefer a project-specific one, falling back to the newest firm/user LoRA.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data } = await supabase
    .from("firm_loras")
    .select("lora_url, project_id, trained_at")
    .eq("status", "ready")
    .not("lora_url", "is", null)
    .order("trained_at", { ascending: false });

  const list = data ?? [];
  const pick = list.find((l) => l.project_id === projectId) ?? list[0];
  return NextResponse.json({ loraUrl: pick?.lora_url ?? null });
}
