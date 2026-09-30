// Access inputs for the money paths (engine gateway, headless render): tier + approval + self-set cap,
// read from the user's profile. The spend decision itself lives in SQL (spend_reserve, 0030) with
// a legacy fallback in lib/usage/ledger.ts — see docs/ACCOUNTS_AND_USAGE.md §4.
import type { SupabaseClient } from "@supabase/supabase-js";
import { asTier, type UserTier } from "@/lib/usage/limits";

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
