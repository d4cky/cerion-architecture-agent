// Daily spend cap resolution. A user may set their own cap (Account → Usage); when unset
// we fall back to the system default (DAILY_SPEND_CAP_USD env). Pure + testable so the
// engine gateway, the usage/spend APIs and the account page all agree on the effective cap.

/** Hard ceiling on any user-set cap, as a sanity bound. */
export const MAX_DAILY_CAP_USD = 1000;

/** Is a candidate user cap a sane value to store ($0..$1000)? */
export function isValidCap(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_DAILY_CAP_USD;
}

/**
 * Effective daily cap for a user: their stored cap if set and valid, otherwise the system
 * fallback. A stored cap is clamped to [0, MAX] so a bad row can never lift the ceiling.
 */
export function resolveDailyCap(profileCap: number | null | undefined, fallback: number): number {
  if (profileCap === null || profileCap === undefined) return fallback;
  if (!Number.isFinite(profileCap) || profileCap < 0) return fallback;
  return Math.min(profileCap, MAX_DAILY_CAP_USD);
}

/** Whether a user has overridden the default (for "custom"/"default" labelling). */
export function isCustomCap(profileCap: number | null | undefined): boolean {
  return profileCap !== null && profileCap !== undefined && Number.isFinite(profileCap) && profileCap >= 0;
}

// ── Tier-based caps ───────────────────────────────────────────────────────────
// The tier sets the ceiling; a user-set daily_spend_cap_usd can only LOWER it.

export type UserTier = "trial" | "paid" | "admin";

/** Coerce an unknown DB value to a valid tier (defaults to the most restrictive: trial). */
export function asTier(v: unknown): UserTier {
  return v === "paid" || v === "admin" ? v : "trial";
}

/** Per-tier daily ceiling from env (conservative defaults). Admin is uncapped. */
export function tierCapUsd(tier: UserTier): number {
  switch (tier) {
    case "admin":
      return Infinity;
    case "paid":
      return Number(process.env.DAILY_SPEND_CAP_PAID_USD ?? 5);
    case "trial":
    default:
      return Number(
        process.env.DAILY_SPEND_CAP_PER_USER_USD ??
          // Back-compat: honour the legacy single-cap env if the new one is unset.
          process.env.DAILY_SPEND_CAP_USD ??
          0.5,
      );
  }
}

/**
 * Effective per-user daily cap: the tier ceiling, optionally lowered by the user's own cap.
 * Admins are always uncapped (Infinity), regardless of any stored value.
 */
export function effectiveUserCap(tier: UserTier, profileCap: number | null | undefined): number {
  const ceiling = tierCapUsd(tier);
  if (tier === "admin") return ceiling;
  if (profileCap === null || profileCap === undefined || !Number.isFinite(profileCap) || profileCap < 0) {
    return ceiling;
  }
  return Math.min(Math.min(profileCap, MAX_DAILY_CAP_USD), ceiling);
}

/** Global backstop across ALL users for one UTC day (Phase 4.3). */
export function globalCapUsd(): number {
  return Number(process.env.DAILY_SPEND_CAP_GLOBAL_USD ?? 10);
}
