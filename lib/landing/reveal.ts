/**
 * Render passes for the landing's "rendering" reveal: the pixel size (in CSS px) a render is drawn
 * at while `reveal` rises from 0 to 1, then 1 = the finished image.
 */
export const PASSES = [72, 48, 32, 22, 14, 9, 6, 4, 2] as const;

/**
 * The pass for a reveal value. Animation frames are stamped with the frame's start time, which can
 * fall just before the `performance.now()` an animation started from, so callers can hand in a
 * slightly negative reveal (or NaN). Out-of-range values clamp instead of indexing past the array.
 */
export function revealPass(reveal: number): number {
  if (!Number.isFinite(reveal) || reveal >= 0.999) return 1;
  const i = Math.floor(Math.max(0, reveal) * PASSES.length);
  return PASSES[Math.min(PASSES.length - 1, i)];
}

/** Progress of a time-based reveal, always within [0, 1]. */
export function revealAt(now: number, start: number, durationMs: number): number {
  const r = (now - start) / durationMs;
  return Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 1;
}
