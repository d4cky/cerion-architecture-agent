/** True for real finite numbers — excludes null, undefined, NaN, and non-numbers. */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Safe fixed-decimal formatting; returns fallback when value is not a finite number. */
export function formatFixed(value: unknown, digits = 2, fallback = "—"): string {
  return isFiniteNumber(value) ? value.toFixed(digits) : fallback;
}

/** QC score label (0..1) or null when unscored / invalid. */
export function formatQcScore(value: unknown, digits = 2): string | null {
  return isFiniteNumber(value) ? value.toFixed(digits) : null;
}

/** Coerce API/DB values (number, numeric string, null) to a finite score or null. */
export function normalizeQcScore(value: unknown): number | null {
  if (value == null) return null;
  if (isFiniteNumber(value)) return value;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
