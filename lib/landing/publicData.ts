import { createClient } from "@supabase/supabase-js";
import { defaultPlanLabel } from "@/lib/usage/status";
import type { UserTier } from "@/lib/usage/limits";

// Public facts for the landing page, read with the anon key and no cookies so the page stays
// cacheable (ISR). Both tables are public-read by RLS. Everything falls back to the code defaults,
// so the page renders even if the database is unreachable or a migration isn't applied yet.

export interface PlanInfo {
  tier: UserTier;
  label: string;
  /** Credits the plan grants per period; null = unlimited. */
  credits: number | null;
  /** "month" = refilled on the 1st; "once" = a one-off grant (the trial). */
  creditPeriod: "month" | "once";
  /** Price per month in USD; 0 = free, null = not sold. */
  priceUsdMonth: number | null;
  /** Plan-included tool runs a day (structural models, masked fill, 4K); null = unlimited. */
  includedDaily: number | null;
  description: string | null;
}

export interface PublicSiteData {
  plans: PlanInfo[];
  signupsOpen: boolean;
  /** New accounts go straight in (true) or join the waitlist first (false). */
  autoApprove: boolean;
}

const FALLBACK_PLANS: Record<"trial" | "paid", PlanInfo> = {
  trial: {
    tier: "trial",
    label: "Trial",
    credits: 500,
    creditPeriod: "once",
    priceUsdMonth: 0,
    includedDaily: 0,
    description: "Try every workflow — no card, and the credits never expire.",
  },
  paid: {
    tier: "paid",
    label: "Studio",
    credits: 600,
    creditPeriod: "month",
    priceUsdMonth: 19,
    includedDaily: 3,
    description: "For real project work: fresh credits every month, precision tools included.",
  },
};

const FALLBACK: PublicSiteData = {
  plans: [FALLBACK_PLANS.trial, FALLBACK_PLANS.paid],
  signupsOpen: true,
  autoApprove: false,
};

interface TierRow {
  tier: UserTier;
  label: string | null;
  description: string | null;
  included_daily?: number | null;
  credits?: number | null;
  credit_period?: string | null;
  price_usd_month?: number | string | null;
}

/** One plan from its tier_limits row; before 0036 the credit fields fall back to the defaults. */
export function planFromRow(p: TierRow): PlanInfo {
  const fallback = p.tier === "paid" ? FALLBACK_PLANS.paid : FALLBACK_PLANS.trial;
  const hasCredits = p.credits !== undefined;
  return {
    tier: p.tier,
    label: p.label?.trim() || defaultPlanLabel(p.tier),
    credits: hasCredits ? (p.credits ?? null) : fallback.credits,
    creditPeriod: hasCredits ? (p.credit_period === "once" ? "once" : "month") : fallback.creditPeriod,
    priceUsdMonth: hasCredits
      ? p.price_usd_month === null || p.price_usd_month === undefined
        ? null
        : Number(p.price_usd_month)
      : fallback.priceUsdMonth,
    // Before 0035 there is no allowance: the tools are charged like any model.
    includedDaily: p.included_daily === undefined ? 0 : p.included_daily,
    description: p.description,
  };
}

export async function getPublicSiteData(): Promise<PublicSiteData> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return FALLBACK;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const [plansRes, siteRes] = await Promise.all([
      // "*" so this reads before and after 0035/0036 add included_daily and the credit columns.
      sb.from("tier_limits").select("*"),
      // "*" so this works before and after 0029 adds auto_approve_signups.
      sb.from("site_settings").select("*").eq("id", true).maybeSingle(),
    ]);
    const plans = ((plansRes.data ?? []) as TierRow[])
      .filter((p) => p.tier !== "admin")
      .map(planFromRow)
      .sort((a, b) => (a.priceUsdMonth ?? Infinity) - (b.priceUsdMonth ?? Infinity));
    const site = siteRes.data as { signups_open?: boolean; auto_approve_signups?: boolean } | null;
    return {
      plans: plans.length ? plans : FALLBACK.plans,
      signupsOpen: site?.signups_open ?? true,
      autoApprove: site?.auto_approve_signups ?? false,
    };
  } catch {
    return FALLBACK;
  }
}
