// Logic behind the landing page's hands-on demos ("feature lab"). Pure and client-safe: the
// vocabulary arrives as data from a server component (terms, keywords and categories only — never
// the phrasing the compiler adds), so nothing internal ships to the browser.

export type VocabCategory = "lighting" | "material" | "camera" | "time" | "mood" | "weather";

export interface VocabEntry {
  term: string;
  keywords: string[];
  category: VocabCategory;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The concepts an instruction mentions, in vocabulary order, deduped, capped — the same matching
 * rule the product's compiler uses (whole words or phrases, case-insensitive; "sun" doesn't fire on
 * "sunday"). Kept in step with lib/prompt/knowledgeBase.ts retrieveKnowledge by a test.
 */
export function matchVocabulary(text: string, vocab: readonly VocabEntry[], max = 6): VocabEntry[] {
  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return [];
  const out: VocabEntry[] = [];
  for (const e of vocab) {
    if (out.length >= max) break;
    const hit = e.keywords.some((kw) => {
      const k = kw.toLowerCase().trim();
      return !!k && new RegExp(`(^|[^a-z0-9])${escape(k)}([^a-z0-9]|$)`, "i").test(t);
    });
    if (hit) out.push(e);
  }
  return out;
}

/** The structured brief's rows, in the order the studio shows them. */
export const BRIEF_ROWS: readonly { key: string; label: string; categories: VocabCategory[]; fallback: string }[] = [
  { key: "materials", label: "Materials", categories: ["material"], fallback: "As they are" },
  { key: "light", label: "Light & time", categories: ["lighting", "time"], fallback: "Natural, balanced daylight" },
  { key: "weather", label: "Weather", categories: ["weather"], fallback: "Clear" },
  { key: "camera", label: "Camera", categories: ["camera"], fallback: "Eye level, corrected verticals" },
  { key: "mood", label: "Mood", categories: ["mood"], fallback: "—" },
];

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
