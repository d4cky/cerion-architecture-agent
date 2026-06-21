// Daily spend cap resolution. A user may set their own cap (Account → Usage); when unset
// we fall back to the system default (DAILY_SPEND_CAP_USD env). Pure + testable so the
// fal proxy, the usage/spend APIs and the account page all agree on the effective cap.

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
