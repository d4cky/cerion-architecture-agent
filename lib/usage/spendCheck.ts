// Shared spend-cap gate for every server chokepoint that can trigger a paid generation (the fal
// proxy, the headless CAD-bridge route). Both enforce the same two ceilings — keeping the
// gather-then-evaluate sequence in one place means a future change to the cap rule can't drift
// between call sites the way two hand-copied versions could.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sumLedgerTodayUsd } from "@/lib/spend";
import { evaluateSpend, readUserCapInputs, type SpendDecision } from "@/lib/usage/enforce";

export interface SpendCapCheck {
  decision: SpendDecision;
  capInputs: Awaited<ReturnType<typeof readUserCapInputs>>;
}

/**
 * Sum today's per-user + global ledger spend, read the user's tier/cap/approval, and evaluate
 * both ceilings. `ledgerClient` must be service-role (the ledger has no RLS policy for browser
 * roles); `capClient` may be the session client or service-role — callers that already need
 * `capInputs.approved` (e.g. the fal proxy's invite-only gate) get it back alongside the decision.
 */
export async function checkSpendCap(
  ledgerClient: SupabaseClient,
  capClient: SupabaseClient,
  userId: string,
): Promise<SpendCapCheck> {
  const [userSpent, globalSpent, capInputs] = await Promise.all([
    sumLedgerTodayUsd(ledgerClient, userId),
    sumLedgerTodayUsd(ledgerClient),
    readUserCapInputs(capClient, userId),
  ]);
  const decision = evaluateSpend({
    tier: capInputs.tier,
    profileCap: capInputs.profileCap,
    userSpent,
    globalSpent,
  });
  return { decision, capInputs };
}
