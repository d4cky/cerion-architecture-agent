import { createClient } from "@supabase/supabase-js";
import { defaultPlanLabel } from "@/lib/usage/status";
import type { UserTier } from "@/lib/usage/limits";

// Public facts for the landing page, read with the anon key and no cookies so the page stays
// cacheable (ISR). Both tables are public-read by RLS. Everything falls back to the code defaults,
// so the page renders even if the database is unreachable or a migration isn't applied yet.

export interface PlanInfo {
  tier: UserTier;
  label: string;
  /** null = no daily limit. */
  dailyCapUsd: number | null;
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

const FALLBACK: PublicSiteData = {
  plans: [
    { tier: "trial", label: "Trial", dailyCapUsd: 0.5, includedDaily: 3, description: "Try every workflow at draft resolution." },
    { tier: "paid", label: "Studio", dailyCapUsd: 5, includedDaily: 25, description: "Daily headroom for real project work." },
  ],
  signupsOpen: true,
  autoApprove: false,
};

export async function getPublicSiteData(): Promise<PublicSiteData> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return FALLBACK;
  try {
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const [plansRes, siteRes] = await Promise.all([
      // "*" so this reads before and after 0035 adds included_daily.
      sb.from("tier_limits").select("*"),
      // "*" so this works before and after 0029 adds auto_approve_signups.
      sb.from("site_settings").select("*").eq("id", true).maybeSingle(),
    ]);
    const plans = (
      (plansRes.data ?? []) as {
        tier: UserTier;
        daily_cap_usd: number | string | null;
        included_daily?: number | null;
        label: string | null;
        description: string | null;
      }[]
    )
      .filter((p) => p.tier !== "admin")
      .map((p) => ({
        tier: p.tier,
        label: p.label?.trim() || defaultPlanLabel(p.tier),
        dailyCapUsd: p.daily_cap_usd === null ? null : Number(p.daily_cap_usd),
        // Before 0035 there is no allowance: the tools are metered like any model.
        includedDaily: p.included_daily === undefined ? 0 : p.included_daily,
        description: p.description,
      }))
      .sort((a, b) => (a.dailyCapUsd ?? Infinity) - (b.dailyCapUsd ?? Infinity));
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
