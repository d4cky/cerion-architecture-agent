// Server-side usage: status, reservations, releases, settlements. SERVICE-ROLE CLIENT ONLY — the
// ledger and the spend_* functions are not reachable from the browser roles.
//
// Normal path: the SQL functions from 0030_usage_limits.sql, which check `spent + cost <= cap`
// and insert under one advisory lock (no check-then-act race) and compute status from the same
// rows. Legacy path: if those functions aren't deployed yet (a code deploy landing before the
// migration), fall back to the pre-0030 behaviour — env-var caps, sum-then-insert — so generation
// keeps working with the old guarantees instead of failing outright.
// See docs/ACCOUNTS_AND_USAGE.md §4.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sumLedgerTodayUsd, todayStartIso } from "@/lib/spend";
import { readUserCapInputs } from "@/lib/usage/enforce";
import { asTier, effectiveUserCap, globalCapUsd, tierCapUsd, type UserTier } from "@/lib/usage/limits";
import { buildUsageStatus, roundUsd, type UsageStatus } from "@/lib/usage/status";
import { isIncludedTool } from "@/lib/engine/models/registry";

export type SpendKind = "fal" | "ai";
export type RefusalReason = "spend_cap_exceeded_per_user" | "spend_cap_exceeded_global";

export type Reservation =
  | {
      ok: true;
      id: string;
      spentUsd: number;
      capUsd: number | null;
      costUsd: number;
      resetsAt: string;
      /** Booked on the plan's included allowance, not the budget (spentUsd/capUsd don't apply). */
      included?: boolean;
    }
  | { ok: false; reason: RefusalReason; spentUsd: number; capUsd: number; costUsd: number; resetsAt: string };

interface PgError {
  code?: string;
  message?: string;
}

/** PostgREST "function not found" (PGRST202) or Postgres undefined_function (42883). */
export function isMissingFunction(error: PgError | null | undefined): boolean {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message ?? "");
}

let warnedLegacy = false;
function warnLegacy(where: string) {
  if (warnedLegacy) return;
  warnedLegacy = true;
  console.warn(`[usage] ${where}: spend_* functions missing — apply supabase/migrations/0030_usage_limits.sql. Using legacy env-var caps.`);
}

function nextResetIso(): string {
  return new Date(Date.parse(todayStartIso()) + 86_400_000).toISOString();
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

// ── Status ───────────────────────────────────────────────────────────────────────────────────────

interface StatusRow {
  tier: string;
  label: string | null;
  approved: boolean;
  tier_cap: number | string | null;
  self_cap: number | string | null;
  cap: number | string | null;
  spent: number | string;
  global_cap: number | string | null;
  global_spent: number | string;
  included_used?: number | string;
  included_limit?: number | string | null;
  resets_at: string;
}

export async function getUsageStatus(service: SupabaseClient, userId: string): Promise<UsageStatus> {
  const { data, error } = await service.rpc("spend_status", { p_user: userId });
  if (!error && data) {
    const r = data as StatusRow;
    return buildUsageStatus({
      tier: asTier(r.tier),
      planLabel: r.label,
      approved: r.approved === true,
      spentUsd: num(r.spent),
      capUsd: numOrNull(r.cap),
      tierCapUsd: numOrNull(r.tier_cap),
      selfCapUsd: numOrNull(r.self_cap),
      resetsAt: new Date(r.resets_at).toISOString(),
      globalCapUsd: numOrNull(r.global_cap),
      globalSpentUsd: num(r.global_spent),
      // Absent before 0035: no allowance (included tools are simply metered).
      includedUsed: num(r.included_used),
      includedLimit: r.included_used === undefined ? 0 : numOrNull(r.included_limit),
      source: "ledger",
    });
  }
  if (error && !isMissingFunction(error)) throw new Error(`spend_status failed: ${error.message}`);

  warnLegacy("getUsageStatus");
  const [inputs, spent, globalSpent] = await Promise.all([
    readUserCapInputs(service, userId),
    legacySum(service, userId),
    legacySum(service),
  ]);
  const cap = effectiveUserCap(inputs.tier, inputs.profileCap);
  const tierCap = tierCapUsd(inputs.tier);
  const gcap = globalCapUsd();
  return buildUsageStatus({
    tier: inputs.tier,
    approved: inputs.approved,
    spentUsd: spent,
    capUsd: Number.isFinite(cap) ? cap : null,
    tierCapUsd: Number.isFinite(tierCap) ? tierCap : null,
    selfCapUsd: inputs.profileCap,
    resetsAt: nextResetIso(),
    globalCapUsd: Number.isFinite(gcap) ? gcap : null,
    globalSpentUsd: globalSpent,
    source: "legacy",
  });
}

// ── Reserve / release / settle ───────────────────────────────────────────────────────────────────

/**
 * Admit (or refuse) a request of estimated `costUsd` for this user, booking it immediately.
 * The booking counts toward the cap until released, so concurrent requests can never overshoot.
 */
export async function reserveSpend(
  service: SupabaseClient,
  r: { userId: string; costUsd: number; kind: SpendKind; model?: string | null; target?: string | null },
): Promise<Reservation> {
  const costUsd = roundUsd(Math.max(0, Number.isFinite(r.costUsd) ? r.costUsd : 0));
  const { data, error } = await service.rpc("spend_reserve", {
    p_user: r.userId,
    p_cost: costUsd,
    p_kind: r.kind,
    p_model: r.model ?? null,
    p_target: r.target ?? null,
  });
  if (!error && data) {
    const d = data as { ok: boolean; id?: string; reason?: RefusalReason; spent: unknown; cap: unknown; resets_at: string };
    const resetsAt = new Date(d.resets_at).toISOString();
    if (d.ok && d.id) return { ok: true, id: d.id, spentUsd: num(d.spent), capUsd: numOrNull(d.cap), costUsd, resetsAt };
    return {
      ok: false,
      reason: d.reason ?? "spend_cap_exceeded_per_user",
      spentUsd: num(d.spent),
      capUsd: num(d.cap),
      costUsd,
      resetsAt,
    };
  }
  if (error && !isMissingFunction(error)) throw new Error(`spend_reserve failed: ${error.message}`);

  // Legacy: same admission rule, but sum-then-insert (the race 0030 closes) and env-var caps.
  warnLegacy("reserveSpend");
  const [inputs, spent, globalSpent] = await Promise.all([
    readUserCapInputs(service, r.userId),
    legacySum(service, r.userId),
    legacySum(service),
  ]);
  const resetsAt = nextResetIso();
  const decision = legacyAdmit({ tier: inputs.tier, profileCap: inputs.profileCap, spent, globalSpent, costUsd });
  if (!decision.ok) return { ...decision, costUsd, resetsAt };
  const { data: row, error: insertError } = await service
    .from("spend_ledger")
    .insert({ user_id: r.userId, kind: r.kind, cost_usd: costUsd, model: r.model ?? null, request_target: r.target ?? null })
    .select("id")
    .single();
  if (insertError || !row) throw new Error(`ledger insert failed: ${insertError?.message ?? "no row"}`);
  const cap = effectiveUserCap(inputs.tier, inputs.profileCap);
  return {
    ok: true,
    id: (row as { id: string }).id,
    spentUsd: roundUsd(spent + costUsd),
    capUsd: Number.isFinite(cap) ? cap : null,
    costUsd,
    resetsAt,
  };
}

/**
 * Book one run of `model`. A plan-included tool (Structural Lines/Depth, Surgical Fill, 4K Enhance)
 * first draws on the plan's daily allowance; once that's used up — or before 0035 is applied — it
 * is booked against the budget at its normal price, like every other model.
 */
export async function reserveRun(
  service: SupabaseClient,
  r: { userId: string; costUsd: number; kind: SpendKind; model: string; target?: string | null },
): Promise<Reservation> {
  if (isIncludedTool(r.model)) {
    const costUsd = roundUsd(Math.max(0, Number.isFinite(r.costUsd) ? r.costUsd : 0));
    const { data, error } = await service.rpc("spend_reserve_included", {
      p_user: r.userId,
      p_cost: costUsd,
      p_kind: r.kind,
      p_model: r.model,
      p_target: r.target ?? null,
    });
    if (!error && data) {
      const d = data as { ok: boolean; id?: string; reason?: string; spent?: unknown; cap?: unknown; resets_at: string };
      const resetsAt = new Date(d.resets_at).toISOString();
      if (d.ok && d.id) return { ok: true, id: d.id, included: true, spentUsd: 0, capUsd: null, costUsd, resetsAt };
      if (d.reason === "spend_cap_exceeded_global") {
        return { ok: false, reason: "spend_cap_exceeded_global", spentUsd: num(d.spent), capUsd: num(d.cap), costUsd, resetsAt };
      }
      // included_exhausted: today's allowance is used up — meter it below.
    } else if (error && !isMissingFunction(error)) {
      throw new Error(`spend_reserve_included failed: ${error.message}`);
    }
  }
  return reserveSpend(service, r);
}

/** The request never reached a model: stop counting it. Idempotent. Never throws. */
export async function releaseSpend(service: SupabaseClient, id: string): Promise<void> {
  try {
    const { error } = await service.rpc("spend_release", { p_id: id });
    if (!error) return;
    if (!isMissingFunction(error)) throw new Error(error.message);
    // Legacy ledger has no released_at: remove the row.
    await service.from("spend_ledger").delete().eq("id", id);
  } catch (e) {
    // A failed release over-charges the user by one reservation until the daily reset — logged,
    // never allowed to turn a clean upstream error into a 500.
    console.error("[usage] release failed:", id, e instanceof Error ? e.message : e);
  }
}

/** Correct a reservation to the actual amount and/or attach the upstream request id. Never throws. */
export async function settleSpend(
  service: SupabaseClient,
  id: string,
  s: { costUsd?: number; requestId?: string | null },
): Promise<void> {
  try {
    const { error } = await service.rpc("spend_settle", {
      p_id: id,
      p_cost: s.costUsd === undefined ? null : roundUsd(Math.max(0, s.costUsd)),
      p_request_id: s.requestId ?? null,
    });
    if (!error) return;
    if (!isMissingFunction(error)) throw new Error(error.message);
    if (s.costUsd !== undefined) {
      await service.from("spend_ledger").update({ cost_usd: roundUsd(Math.max(0, s.costUsd)) }).eq("id", id);
    }
  } catch (e) {
    console.error("[usage] settle failed:", id, e instanceof Error ? e.message : e);
  }
}

// ── Legacy helpers (pre-0030) ────────────────────────────────────────────────────────────────────

async function legacySum(service: SupabaseClient, userId?: string): Promise<number> {
  return roundUsd(await sumLedgerTodayUsd(service, userId));
}

/** Same rule as spend_reserve: refuse when nothing is left or this request would cross the cap. */
export function legacyAdmit(i: {
  tier: UserTier;
  profileCap: number | null;
  spent: number;
  globalSpent: number;
  costUsd: number;
}): { ok: true } | { ok: false; reason: RefusalReason; spentUsd: number; capUsd: number } {
  const gcap = globalCapUsd();
  if (Number.isFinite(gcap) && (i.globalSpent >= gcap || roundUsd(i.globalSpent + i.costUsd) > gcap)) {
    return { ok: false, reason: "spend_cap_exceeded_global", spentUsd: i.globalSpent, capUsd: gcap };
  }
  const cap = effectiveUserCap(i.tier, i.profileCap);
  if (Number.isFinite(cap) && (i.spent >= cap || roundUsd(i.spent + i.costUsd) > cap)) {
    return { ok: false, reason: "spend_cap_exceeded_per_user", spentUsd: i.spent, capUsd: cap };
  }
  return { ok: true };
}
