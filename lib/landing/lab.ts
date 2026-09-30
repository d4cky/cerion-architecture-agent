// Logic behind the landing page's hands-on demos ("feature lab"). Pure and client-safe.

/** How many runs a plan's credits buy: each run fans out to `width` models of this credit price. */
export function runsFor(credits: number | null, perModelCredits: number, width: number): number | null {
  if (credits === null) return null;
  const perRun = Math.round(perModelCredits) * Math.max(1, Math.round(width));
  if (perRun <= 0) return null;
  return Math.floor(Math.max(0, credits) / perRun);
}

/** A point along a closed loop of waypoints (0..1), smoothed — for the simulated cursors. */
export function alongLoop(points: readonly (readonly [number, number])[], t: number): [number, number] {
  const n = points.length;
  const f = (((t % 1) + 1) % 1) * n;
  const i = Math.floor(f);
  const u = f - i;
  const s = u * u * (3 - 2 * u);
  const [ax, ay] = points[i % n];
  const [bx, by] = points[(i + 1) % n];
  return [ax + (bx - ax) * s, ay + (by - ay) * s];
}

/**
 * What a painted mask will change: how much of the image is painted, how much of it is actually
 * the part being re-clad (the region a cladding change touches), and so whether the brush found
 * anything to change. Both inputs are RGBA pixels of the same size; a pixel counts when its alpha
 * (mask) or red (region) is over half.
 */
export function maskStats(
  mask: ArrayLike<number>,
  region: ArrayLike<number> | null,
): { painted: number; changed: number; onTarget: boolean } {
  const px = Math.floor(mask.length / 4);
  if (px === 0) return { painted: 0, changed: 0, onTarget: false };
  let painted = 0;
  let changed = 0;
  for (let i = 0; i < px; i++) {
    if (mask[i * 4 + 3] <= 127) continue;
    painted++;
    if (region && region[i * 4] > 127) changed++;
  }
  return { painted: painted / px, changed: changed / px, onTarget: changed > 0 };
}
