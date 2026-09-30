// Logic behind the landing page's hands-on demos ("feature lab"). Pure and client-safe.

/** How many runs a daily budget buys: each run fans out to `width` models of this cost. */
export function runsPerDay(capUsd: number | null, costUsd: number, width: number): number | null {
  if (capUsd === null) return null;
  const perRun = Math.round(costUsd * Math.max(1, width) * 100);
  if (perRun <= 0) return null;
  return Math.floor(Math.round(capUsd * 100) / perRun);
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
