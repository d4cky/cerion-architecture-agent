import type { SupabaseClient } from "@supabase/supabase-js";
import { estimateAiCostUsd } from "@/lib/pricing/aiCosts";
import { createServiceClient } from "@/lib/supabase/service";
import { recordLedgerSpend } from "@/lib/spend";

export async function logEvent(
  sb: SupabaseClient,
  e: { userId?: string; projectId?: string; versionId?: string; type: string; payload?: unknown },
) {
  await sb.from("events").insert({
    user_id: e.userId ?? null,
    project_id: e.projectId ?? null,
    version_id: e.versionId ?? null,
    type: e.type,
    payload: e.payload ?? {},
  });
}

/**
 * Record an LLM (Gemini) call to the events audit AND to the authoritative spend ledger with its
 * estimated cost. Fire-and-forget safe: swallows its own errors so cost tracking can never break
 * the feature it instruments. The ledger entry (service-role, tamper-proof) is what the daily cap
 * reads (lib/spend.ts → sumLedgerTodayUsd); the event row stays for the operator dashboards.
 */
export async function logAiCall(
  sb: SupabaseClient,
  e: {
    userId?: string;
    projectId?: string;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  },
): Promise<number> {
  const estimated = estimateAiCostUsd(e.model, e.inputTokens, e.outputTokens);
  try {
    await logEvent(sb, {
      userId: e.userId,
      projectId: e.projectId,
      type: "ai_call",
      payload: {
        provider: e.provider,
        model: e.model,
        input_tokens: e.inputTokens,
        output_tokens: e.outputTokens,
        estimated_cost_usd: estimated,
      },
    });
  } catch (err) {
    console.error("[events] logAiCall failed:", err instanceof Error ? err.message : err);
  }
  // Book the spend to the ledger (service client — the ledger has no browser RLS policy).
  try {
    await recordLedgerSpend(createServiceClient(), {
      userId: e.userId,
      kind: "ai",
      costUsd: estimated,
      model: e.model,
    });
  } catch (err) {
    console.error("[events] logAiCall ledger write failed:", err instanceof Error ? err.message : err);
  }
  return estimated;
}
