// The single usage model every surface renders: header meter, dashboard, studio, account page,
// board preflight — and the shape the 402 from the engine gateway carries. Pure and client-safe; the
// server builds it from the ledger (lib/usage/ledger.ts), the browser only ever displays it.
// See docs/ACCOUNTS_AND_USAGE.md §4.
import { MODEL_SPECS, isIncludedTool } from "@/lib/engine/models/registry";
import type { UserTier } from "@/lib/usage/limits";

export type UsageState = "ok" | "low" | "exhausted" | "paused" | "global_paused" | "uncapped";

export interface UsageStatus {
  tier: UserTier;
  /** What the user calls their plan ("Trial", "Studio"). Derived from tier — never stored twice. */
  planLabel: string;
  approved: boolean;
  /** Spent today (UTC day), from the ledger. */
  spentUsd: number;
  /** Effective cap for today; null = uncapped. */
  capUsd: number | null;
  /** Never negative; null = uncapped. */
  remainingUsd: number | null;
  /** The plan's ceiling before any self-set limit; null = uncapped. */
  tierCapUsd: number | null;
  /** The user's own limit, if set (can only lower the ceiling). */
  selfCapUsd: number | null;
  /** ISO timestamp of the next UTC midnight, when `spentUsd` returns to 0. */
  resetsAt: string;
  state: UsageState;
  /** Cost of the cheapest active model — what "one render" means in `rendersLeft`. */
  cheapestRenderUsd: number;
  /** How many cheapest-model renders still fit today; null = uncapped. */
  rendersLeft: number | null;
  /**
   * Plan-included tool runs today (Structural Lines/Depth, Surgical Fill, 4K Enhance): they don't
   * touch the budget until the allowance is used up. limit/remaining null = unlimited; limit 0 = none.
   */
  included: { used: number; limit: number | null; remaining: number | null };
  /** "ledger" normally; "legacy" while the 0030 migration isn't applied (env-var caps). */
  source: "ledger" | "legacy";

  /** @deprecated pre-0030 field names, kept so older clients keep rendering. */
  todaySpend: number;
  /** @deprecated */
  cap: number | null;
  /** @deprecated */
  remaining: number | null;
}

/** Below this fraction of the cap left, the meter warns. */
export const LOW_FRACTION = 0.2;

const DEFAULT_PLAN_LABELS: Record<UserTier, string> = { trial: "Trial", paid: "Studio", admin: "Operator" };

export function defaultPlanLabel(tier: UserTier): string {
  return DEFAULT_PLAN_LABELS[tier];
}

/** Cheapest non-retired model: the studio's default ("cost" mode) render. */
export const CHEAPEST_RENDER_USD = Math.min(
  ...MODEL_SPECS.filter((s) => s.status !== "retired").map((s) => s.costUsd),
);

/** Round to whole cents-of-a-cent so float noise (0.1 + 0.2) never reaches the UI or a comparison. */
export function roundUsd(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function finiteOrNull(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

export interface UsageInputs {
  tier: UserTier;
  planLabel?: string | null;
  approved: boolean;
  spentUsd: number;
  capUsd: number | null;
  tierCapUsd: number | null;
  selfCapUsd: number | null;
  resetsAt: string;
  globalCapUsd: number | null;
  globalSpentUsd: number;
  /** Included tool runs booked today, and the plan's allowance (null = unlimited). Default: none. */
  includedUsed?: number;
  includedLimit?: number | null;
  source: UsageStatus["source"];
}

/** Classify the day. Order matters: the global backstop and a $0 self-limit explain themselves. */
export function usageState(i: {
  spentUsd: number;
  capUsd: number | null;
  selfCapUsd: number | null;
  globalCapUsd: number | null;
  globalSpentUsd: number;
  cheapestRenderUsd?: number;
}): UsageState {
  const cheapest = i.cheapestRenderUsd ?? CHEAPEST_RENDER_USD;
  if (i.globalCapUsd !== null && roundUsd(i.globalSpentUsd + cheapest) > i.globalCapUsd) return "global_paused";
  if (i.capUsd === null) return "uncapped";
  if (i.selfCapUsd === 0) return "paused";
  const remaining = roundUsd(i.capUsd - i.spentUsd);
  // Exhausted means "nothing more fits", not "exactly zero": $0.02 left with a $0.03 cheapest model
  // is exhausted, and must read that way so the Generate button and the proxy agree.
  if (remaining <= 0 || remaining < cheapest) return "exhausted";
  if (i.capUsd > 0 && remaining / i.capUsd < LOW_FRACTION) return "low";
  return "ok";
}

export function buildUsageStatus(i: UsageInputs, cheapestRenderUsd = CHEAPEST_RENDER_USD): UsageStatus {
  const spentUsd = roundUsd(Math.max(0, i.spentUsd));
  const capUsd = finiteOrNull(i.capUsd);
  const remainingUsd = capUsd === null ? null : roundUsd(Math.max(0, capUsd - spentUsd));
  const rendersLeft =
    remainingUsd === null || cheapestRenderUsd <= 0 ? null : Math.floor(roundUsd(remainingUsd / cheapestRenderUsd));
  const state = usageState({
    spentUsd,
    capUsd,
    selfCapUsd: finiteOrNull(i.selfCapUsd),
    globalCapUsd: finiteOrNull(i.globalCapUsd),
    globalSpentUsd: Math.max(0, i.globalSpentUsd),
    cheapestRenderUsd,
  });
  return {
    tier: i.tier,
    planLabel: i.planLabel?.trim() || defaultPlanLabel(i.tier),
    approved: i.approved,
    spentUsd,
    capUsd,
    remainingUsd,
    tierCapUsd: finiteOrNull(i.tierCapUsd),
    selfCapUsd: finiteOrNull(i.selfCapUsd),
    resetsAt: i.resetsAt,
    state,
    cheapestRenderUsd,
    rendersLeft,
    included: includedAllowance(i.includedUsed ?? 0, i.includedLimit === undefined ? 0 : i.includedLimit),
    source: i.source,
    todaySpend: spentUsd,
    cap: capUsd,
    remaining: remainingUsd,
  };
}

function includedAllowance(used: number, limit: number | null): UsageStatus["included"] {
  const u = Math.max(0, Math.floor(Number.isFinite(used) ? used : 0));
  const l = limit === null || !Number.isFinite(limit) ? null : Math.max(0, Math.floor(limit));
  return { used: u, limit: l, remaining: l === null ? null : Math.max(0, l - u) };
}

/**
 * Can an included tool run now without touching the budget? Only the service-wide backstop stops
 * it — a self-set spending limit is about the user's money, which an included run doesn't use.
 */
export function canRunIncluded(status: Pick<UsageStatus, "state" | "included">): boolean {
  if (status.state === "global_paused") return false;
  return status.included.remaining === null || status.included.remaining > 0;
}

/**
 * What a batch of runs will take from the budget: plan-included tools are free while today's
 * allowance lasts (`includedLeft`; null = unlimited), then priced like any model — the same order
 * the server books them in (reserveRun).
 */
export function meteredCost(modelIds: readonly string[], includedLeft: number | null, costOf: (id: string) => number): number {
  let left = includedLeft;
  let sum = 0;
  for (const id of modelIds) {
    if (isIncludedTool(id) && (left === null || left > 0)) {
      if (left !== null) left -= 1;
      continue;
    }
    sum += costOf(id);
  }
  return roundUsd(sum);
}

/** How the studio prices a plan-included tool for this user right now. */
export function includedPriceNote(includedLeft: number | null, costUsd: number): string {
  if (includedLeft === null) return "Included in your plan";
  if (includedLeft > 0) return `Included in your plan · ${includedLeft} left today`;
  return `${formatUsd(costUsd)} — today's included runs are used`;
}

/** Today's allowance of included runs as the studio should count it (0 when it can't be used). */
export function includedLeftNow(status: Pick<UsageStatus, "state" | "included"> | undefined): number | null {
  if (!status || !canRunIncluded(status)) return 0;
  return status.included.remaining;
}

/** Can a request of this estimated cost go through right now? Mirrors spend_reserve's rule. */
export function canAfford(status: Pick<UsageStatus, "state" | "remainingUsd">, costUsd: number): boolean {
  if (status.state === "global_paused" || status.state === "paused") return false;
  if (status.remainingUsd === null) return true;
  if (status.remainingUsd <= 0) return false;
  return roundUsd(costUsd) <= status.remainingUsd;
}

// ── Presentation helpers (pure, so copy is tested with the rules it describes) ───────────────────

export function formatUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

/** "at 5:00 PM" today/tomorrow in the viewer's locale — the daily reset, in their own time. */
export function formatReset(resetsAt: string, now: Date = new Date(), locale?: string): string {
  const reset = new Date(resetsAt);
  const time = reset.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const sameDay = reset.toDateString() === now.toDateString();
  return sameDay ? `today at ${time}` : `tomorrow at ${time}`;
}

export interface UsageCopy {
  headline: string;
  detail: string;
  /** What the user can do about it, if anything. */
  action?: { kind: "raise_limit" | "request_more" | "cheaper_model"; label: string };
}

export function usageCopy(s: UsageStatus, now: Date = new Date()): UsageCopy {
  const reset = formatReset(s.resetsAt, now);
  const selfBelowCeiling =
    s.selfCapUsd !== null && (s.tierCapUsd === null || s.selfCapUsd < s.tierCapUsd);
  switch (s.state) {
    case "uncapped":
      return { headline: `${formatUsd(s.spentUsd)} spent today`, detail: `${s.planLabel} plan — no daily limit.` };
    case "global_paused":
      return {
        headline: "Generation is paused for everyone",
        detail: `Cerion has reached its service-wide daily budget. It resumes ${reset}.`,
      };
    case "paused":
      return {
        headline: "You paused spending",
        detail: "Your own daily limit is set to $0.",
        action: { kind: "raise_limit", label: "Change my limit" },
      };
    case "exhausted":
      return {
        headline: "Today's budget is used up",
        detail: `${formatUsd(s.spentUsd)} of ${formatUsd(s.capUsd ?? 0)} spent. It resets ${reset}.`,
        action: selfBelowCeiling
          ? { kind: "raise_limit", label: `Raise my limit (plan allows ${formatUsd(s.tierCapUsd ?? 0)})` }
          : { kind: "request_more", label: "Request more capacity" },
      };
    case "low":
      return {
        headline: `${formatUsd(s.remainingUsd ?? 0)} left today`,
        detail: `About ${s.rendersLeft} standard render${s.rendersLeft === 1 ? "" : "s"} left. Resets ${reset}.`,
        action: { kind: "cheaper_model", label: "Single-model renders stretch it furthest" },
      };
    case "ok":
    default:
      return {
        headline: `${formatUsd(s.remainingUsd ?? 0)} left today`,
        detail: `${formatUsd(s.spentUsd)} of ${formatUsd(s.capUsd ?? 0)} used · about ${s.rendersLeft} standard renders left. Resets ${reset}.`,
      };
  }
}

/** Parse the 402 body the engine gateway / headless route return when a reservation is refused. */
export interface SpendRefusal {
  error: "spend_cap_exceeded_per_user" | "spend_cap_exceeded_global";
  spent: number;
  cap: number;
  cost: number;
  resetsAt: string | null;
}

export function isSpendRefusal(body: unknown): body is SpendRefusal {
  const b = body as Partial<SpendRefusal> | null;
  return !!b && (b.error === "spend_cap_exceeded_per_user" || b.error === "spend_cap_exceeded_global");
}
