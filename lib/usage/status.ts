// The single usage model every surface renders: header meter, dashboard, studio, account page,
// board preflight — and the shape the 402 from the engine gateway carries. Pure and client-safe; the
// server builds it from the ledger (lib/usage/ledger.ts), the browser only ever displays it.
//
// Users see credits, never dollars (0036). A plan grants credits per period — the trial once, Studio
// every month — and every run has a credit price (lib/engine/models/registry.ts). Dollars stay on
// the server: the ledger's cost column and the service-wide backstop.
// See docs/ACCOUNTS_AND_USAGE.md §4.
import { MODEL_SPECS, creditsFor, isIncludedTool } from "@/lib/engine/models/registry";
import type { UserTier } from "@/lib/usage/limits";

export type UsageState = "ok" | "low" | "exhausted" | "global_paused" | "uncapped";

/** How a plan's credits refill: every month, never (a one-off grant), or daily (before 0036). */
export type CreditPeriod = "month" | "once" | "day";

export interface UsageStatus {
  tier: UserTier;
  /** What the user calls their plan ("Trial", "Studio"). */
  planLabel: string;
  approved: boolean;
  /** Credits on the current plan and period. limit/remaining null = unlimited. */
  credits: {
    used: number;
    limit: number | null;
    remaining: number | null;
    period: CreditPeriod;
    /** When the grant refills; null = it doesn't (the trial). */
    resetsAt: string | null;
  };
  state: UsageState;
  /** Credit price of the cheapest model — what "one render" means in `rendersLeft`. */
  cheapestRunCredits: number;
  /** How many cheapest-model renders the remaining credits buy; null = unlimited. */
  rendersLeft: number | null;
  /**
   * Plan-included tool runs today (Structural Lines/Depth, Surgical Fill, 4K Enhance): they cost no
   * credits until the allowance is used up. limit/remaining null = unlimited; limit 0 = none.
   */
  included: { used: number; limit: number | null; remaining: number | null };
  /** Next UTC midnight: when the included allowance and a service-wide pause reset. */
  dayResetsAt: string;
  /** "ledger" normally; "legacy" before the usage migrations are applied. */
  source: "ledger" | "legacy";
}

/** Below this fraction of the grant left, the meter warns. */
export const LOW_FRACTION = 0.2;

const DEFAULT_PLAN_LABELS: Record<UserTier, string> = { trial: "Trial", paid: "Studio", admin: "Operator" };

export function defaultPlanLabel(tier: UserTier): string {
  return DEFAULT_PLAN_LABELS[tier];
}

const ACTIVE_SPECS = MODEL_SPECS.filter((s) => s.status !== "retired");

/** Credit price of the cheapest active model: the studio's default render. */
export const CHEAPEST_RUN_CREDITS = Math.min(...ACTIVE_SPECS.map((s) => s.credits));

/** Round to hundredths of a cent so float noise (0.1 + 0.2) never reaches a comparison. */
export function roundUsd(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

const wholeOrNull = (n: number | null | undefined): number | null =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;

export interface UsageInputs {
  tier: UserTier;
  planLabel?: string | null;
  approved: boolean;
  creditsUsed: number;
  /** null = unlimited. */
  creditsLimit: number | null;
  creditPeriod: CreditPeriod;
  creditsResetsAt: string | null;
  dayResetsAt: string;
  /** The service-wide backstop, in dollars (server-side inputs; never part of the status). */
  globalCapUsd: number | null;
  globalSpentUsd: number;
  /** What the cheapest run costs us: whether the backstop leaves room for one more (server-side). */
  cheapestRunUsd?: number;
  /** Included tool runs booked today, and the plan's allowance (null = unlimited). Default: none. */
  includedUsed?: number;
  includedLimit?: number | null;
  source: UsageStatus["source"];
}

/** Classify the user's position. The service-wide backstop explains itself first. */
export function usageState(i: {
  creditsUsed: number;
  creditsLimit: number | null;
  globalCapUsd: number | null;
  globalSpentUsd: number;
  cheapestRunUsd?: number;
  cheapestRunCredits?: number;
}): UsageState {
  if (i.globalCapUsd !== null && roundUsd(i.globalSpentUsd + (i.cheapestRunUsd ?? 0)) > i.globalCapUsd) return "global_paused";
  if (i.creditsLimit === null) return "uncapped";
  const cheapest = i.cheapestRunCredits ?? CHEAPEST_RUN_CREDITS;
  const remaining = Math.max(0, i.creditsLimit - i.creditsUsed);
  // Exhausted means "nothing more fits", not "exactly zero": 2 credits left with a 3-credit
  // cheapest model is exhausted, and must read that way so the Generate button and the server agree.
  if (remaining <= 0 || remaining < cheapest) return "exhausted";
  if (i.creditsLimit > 0 && remaining / i.creditsLimit < LOW_FRACTION) return "low";
  return "ok";
}

export function buildUsageStatus(i: UsageInputs, cheapestRunCredits = CHEAPEST_RUN_CREDITS): UsageStatus {
  const used = wholeOrNull(i.creditsUsed) ?? 0;
  const limit = wholeOrNull(i.creditsLimit);
  const remaining = limit === null ? null : Math.max(0, limit - used);
  return {
    tier: i.tier,
    planLabel: i.planLabel?.trim() || defaultPlanLabel(i.tier),
    approved: i.approved,
    credits: { used, limit, remaining, period: i.creditPeriod, resetsAt: i.creditsResetsAt },
    state: usageState({
      creditsUsed: used,
      creditsLimit: limit,
      globalCapUsd: typeof i.globalCapUsd === "number" && Number.isFinite(i.globalCapUsd) ? i.globalCapUsd : null,
      globalSpentUsd: Math.max(0, i.globalSpentUsd),
      cheapestRunUsd: i.cheapestRunUsd,
      cheapestRunCredits,
    }),
    cheapestRunCredits,
    rendersLeft: remaining === null || cheapestRunCredits <= 0 ? null : Math.floor(remaining / cheapestRunCredits),
    included: includedAllowance(i.includedUsed ?? 0, i.includedLimit === undefined ? 0 : i.includedLimit),
    dayResetsAt: i.dayResetsAt,
    source: i.source,
  };
}

function includedAllowance(used: number, limit: number | null): UsageStatus["included"] {
  const u = wholeOrNull(used) ?? 0;
  const l = wholeOrNull(limit);
  return { used: u, limit: l, remaining: l === null ? null : Math.max(0, l - u) };
}

/** Can an included tool run now without credits? Only the service-wide backstop stops it. */
export function canRunIncluded(status: Pick<UsageStatus, "state" | "included">): boolean {
  if (status.state === "global_paused") return false;
  return status.included.remaining === null || status.included.remaining > 0;
}

/**
 * The credits a batch of runs will take: plan-included tools are free while today's allowance lasts
 * (`includedLeft`; null = unlimited), then priced like any model — the same order the server books
 * them in (reserveRun).
 */
export function meteredCredits(
  modelIds: readonly string[],
  includedLeft: number | null,
  creditsOf: (id: string) => number = creditsFor,
): number {
  let left = includedLeft;
  let sum = 0;
  for (const id of modelIds) {
    if (isIncludedTool(id) && (left === null || left > 0)) {
      if (left !== null) left -= 1;
      continue;
    }
    sum += creditsOf(id);
  }
  return sum;
}

/** How the studio prices a plan-included tool for this user right now. */
export function includedPriceNote(includedLeft: number | null, credits: number): string {
  if (includedLeft === null) return "Included in your plan";
  if (includedLeft > 0) return `Included in your plan · ${includedLeft} left today`;
  return `${formatCredits(credits)} — today's included runs are used`;
}

/** Today's allowance of included runs as the studio should count it (0 when it can't be used). */
export function includedLeftNow(status: Pick<UsageStatus, "state" | "included"> | undefined): number | null {
  if (!status || !canRunIncluded(status)) return 0;
  return status.included.remaining;
}

/** Can a request of this many credits go through right now? Mirrors spend_reserve_credits. */
export function canAfford(status: Pick<UsageStatus, "state" | "credits">, credits: number): boolean {
  if (status.state === "global_paused") return false;
  if (status.credits.remaining === null) return true;
  if (status.credits.remaining <= 0) return false;
  return credits <= status.credits.remaining;
}

// ── Presentation helpers (pure, so copy is tested with the rules it describes) ───────────────────

export function formatCredits(n: number): string {
  const whole = Math.max(0, Math.round(n));
  return `${whole.toLocaleString("en-US")} credit${whole === 1 ? "" : "s"}`;
}

/** "at 5:00 PM" today/tomorrow in the viewer's locale — a daily reset, in their own time. */
export function formatReset(resetsAt: string, now: Date = new Date(), locale?: string): string {
  const reset = new Date(resetsAt);
  const time = reset.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const sameDay = reset.toDateString() === now.toDateString();
  return sameDay ? `today at ${time}` : `tomorrow at ${time}`;
}

/** When the credits come back, in words: "on 1 Oct", "tomorrow at 2:00 AM", or null for a one-off grant. */
export function formatRefill(credits: UsageStatus["credits"], now: Date = new Date(), locale?: string): string | null {
  if (!credits.resetsAt) return null;
  if (credits.period === "day") return formatReset(credits.resetsAt, now, locale);
  const date = new Date(credits.resetsAt).toLocaleDateString(locale ?? "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `on ${date}`;
}

export interface UsageCopy {
  headline: string;
  detail: string;
  /** What the user can do about it, if anything. */
  action?: { kind: "request_more" | "cheaper_model"; label: string };
}

export function usageCopy(s: UsageStatus, now: Date = new Date()): UsageCopy {
  const refill = formatRefill(s.credits, now);
  const trial = s.credits.period === "once";
  const left = formatCredits(s.credits.remaining ?? 0);
  switch (s.state) {
    case "uncapped":
      return { headline: `${formatCredits(s.credits.used)} used`, detail: `${s.planLabel} plan — unlimited credits.` };
    case "global_paused":
      return {
        headline: "Generation is paused for everyone",
        detail: `Cerion has reached its service-wide daily limit. It resumes ${formatReset(s.dayResetsAt, now)}.`,
      };
    case "exhausted":
      return trial
        ? {
            headline: "Your free credits are used up",
            detail: "Upgrade to Studio for a monthly credit allowance and included precision tools.",
            action: { kind: "request_more", label: "Upgrade to Studio" },
          }
        : {
            headline: "This period's credits are used up",
            detail: refill ? `Your credits refill ${refill}.` : "Your credits don't refill on this plan.",
            action: { kind: "request_more", label: "Request more credits" },
          };
    case "low":
      return {
        headline: `${left} left`,
        detail: `About ${s.rendersLeft} draft render${s.rendersLeft === 1 ? "" : "s"}.${refill ? ` Refills ${refill}.` : ""}`,
        action: { kind: "cheaper_model", label: "Single-model draft renders stretch it furthest" },
      };
    case "ok":
    default:
      return {
        headline: `${left} left`,
        detail: trial
          ? `Of your ${formatCredits(s.credits.limit ?? 0)} free trial credits · about ${s.rendersLeft} draft renders.`
          : `${s.credits.used.toLocaleString("en-US")} of ${formatCredits(s.credits.limit ?? 0)} used · about ${s.rendersLeft} draft renders.${refill ? ` Refills ${refill}.` : ""}`,
      };
  }
}

/** The 402 body the engine gateway / headless route return when a reservation is refused. */
export interface SpendRefusal {
  error: "credits_exhausted" | "spend_cap_exceeded_per_user" | "spend_cap_exceeded_global";
  /** Credits used and granted this period, and what the refused run would have cost. */
  used?: number | null;
  limit?: number | null;
  credits?: number;
  resetsAt: string | null;
}

export function isSpendRefusal(body: unknown): body is SpendRefusal {
  const b = body as Partial<SpendRefusal> | null;
  return (
    !!b &&
    (b.error === "credits_exhausted" || b.error === "spend_cap_exceeded_per_user" || b.error === "spend_cap_exceeded_global")
  );
}
