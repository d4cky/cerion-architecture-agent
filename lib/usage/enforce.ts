// Spend-cap decision logic shared by the fal proxy and the headless render route.
// Two ceilings apply on every generation:
//   1. per-user  — the user's tier cap, optionally lowered by their own daily_spend_cap_usd.
//   2. global    — DAILY_SPEND_CAP_GLOBAL_USD across ALL users (the sleep-soundly backstop).
import type { SupabaseClient } from "@supabase/supabase-js";
import { aggregateCost, aggregateAiCost, todayStartIso } from "@/lib/spend";
import { asTier, effectiveUserCap, globalCapUsd, type UserTier } from "@/lib/usage/limits";

export type SpendReason = "spend_cap_exceeded_per_user" | "spend_cap_exceeded_global";

export type SpendDecision =
  | { ok: true; userSpent: number; userCap: number; globalSpent: number; globalCap: number }
  | { ok: false; reason: SpendReason; spent: number; cap: number };

/** Pure: decide whether a generation is allowed given the gathered spend figures. */
export function evaluateSpend(input: {
  tier: UserTier;
  profileCap: number | null | undefined;
  userSpent: number;
  globalSpent: number;
}): SpendDecision {
  const globalCap = globalCapUsd();
  // Global backstop wins first — it protects the operator even from a misconfigured tier.
  if (Number.isFinite(globalCap) && input.globalSpent >= globalCap) {
    return { ok: false, reason: "spend_cap_exceeded_global", spent: input.globalSpent, cap: globalCap };
  }
  const userCap = effectiveUserCap(input.tier, input.profileCap);
  if (Number.isFinite(userCap) && input.userSpent >= userCap) {
    return { ok: false, reason: "spend_cap_exceeded_per_user", spent: input.userSpent, cap: userCap };
  }
  return { ok: true, userSpent: input.userSpent, userCap, globalSpent: input.globalSpent, globalCap };
}

/** Sum today's (UTC) spend across ALL users — fal renders + AI calls. Service client (no RLS). */
export async function sumGlobalTodayCostUsd(service: SupabaseClient): Promise<number> {
  const since = todayStartIso();
  const [renders, ai] = await Promise.all([
    service.from("render_versions").select("cost_usd").gte("created_at", since),
    service.from("events").select("payload").eq("type", "ai_call").gte("created_at", since),
  ]);
  return aggregateCost(renders.data ?? []) + aggregateAiCost(ai.data ?? []);
}

/** Read a user's tier + self-set cap + approval from their profile (RLS or service client). */
export async function readUserCapInputs(
  sb: SupabaseClient,
  userId: string,
): Promise<{ tier: UserTier; profileCap: number | null; approved: boolean }> {
  const { data } = await sb
    .from("profiles")
    .select("tier, daily_spend_cap_usd, approved")
    .eq("id", userId)
    .maybeSingle();
  const p = data as { tier?: unknown; daily_spend_cap_usd?: number | null; approved?: boolean | null } | null;
  return { tier: asTier(p?.tier), profileCap: p?.daily_spend_cap_usd ?? null, approved: p?.approved === true };
}
