// The landing page's "how it works" section, as data. Client-safe: no model registry, no vendor or
// infrastructure names — the page explains what Cerion does, not whose machines it runs on. The
// steps are the real generation path, the concurrency figures are what the test suite asserts.
// Build-time facts that need the model registry live in ./facts.ts (server components only).
import { V1, V2 } from "@/lib/landing/session";

// ── One revision, traced ─────────────────────────────────────────────────────────────────────────

export type SpanLayer = "studio" | "compiler" | "budget" | "engine" | "vault" | "critic";

export interface TraceSpan {
  id: string;
  layer: SpanLayer;
  /** Stage name as the trace shows it. */
  name: string;
  title: string;
  detail: string;
  /** Position on the illustrative time axis (0..1). Order is real; lengths are indicative. */
  start: number;
  end: number;
  optional?: boolean;
}

const cost = (n: number) => `$${n.toFixed(2)}`;

/** The v2 revision of the replayed session ("Nordic Concrete Oak Harmony"), step by step. */
export const TRACE: readonly TraceSpan[] = [
  {
    id: "compose",
    layer: "studio",
    name: "studio.brief",
    title: "Your words, plus the version you're on",
    detail: "The instruction is composed in the studio, so you can read exactly what will run before you press Generate. The same instruction on the same version comes back from cache — not re-rendered, not charged.",
    start: 0,
    end: 0.03,
  },
  {
    id: "compile",
    layer: "compiler",
    name: "compiler.structure",
    title: "Compiled into a structured brief",
    detail: "Informal words become structure, materials, light, planting and camera, matched against an architectural vocabulary. The building's geometry stays locked unless you unlock it. If the compiler is busy, your words go through unchanged.",
    start: 0.03,
    end: 0.12,
    optional: true,
  },
  {
    id: "route",
    layer: "compiler",
    name: "router.pick",
    title: `Routed to ${V2.modelLabel}`,
    detail: "Every workflow has a lead model: revisions go to the one that best keeps the building, line drawings to the one that best keeps the lines, a painted mask to a fill model that touches nothing else. Compare runs fan out to several at once.",
    start: 0.12,
    end: 0.14,
  },
  {
    id: "reserve",
    layer: "budget",
    name: "budget.reserve",
    title: `${cost(V2.costUsd)} reserved before anything runs`,
    detail: "Today's total plus this render is checked against your cap and the reservation is written in the same locked step, so simultaneous clicks can't overspend. Over the cap, the request stops here and costs nothing.",
    start: 0.14,
    end: 0.16,
  },
  {
    id: "generate",
    layer: "engine",
    name: "engine.render",
    title: "Rendered",
    detail: "The job runs on dedicated GPU capacity behind Cerion's gateway; credentials never reach the browser. If the job is rejected, the reservation is released.",
    start: 0.16,
    end: 0.74,
  },
  {
    id: "persist",
    layer: "vault",
    name: "vault.store",
    title: "Stored, with a thumbnail",
    detail: "The full image and a 512 px thumbnail go to a global CDN under unguessable addresses. Grids load the thumbnail; the viewer loads the full render.",
    start: 0.74,
    end: 0.8,
  },
  {
    id: "qc",
    layer: "critic",
    name: "critic.grade",
    title: `Graded ${V2.qc?.toFixed(2) ?? "—"} on five dimensions`,
    detail: "A vision critic compares before and after for adherence, consistency, realism, artefacts and format, weighted for the workflow. It ranks results; it never quietly re-runs one on your budget.",
    start: 0.8,
    end: 0.92,
  },
  {
    id: "title",
    layer: "critic",
    name: "critic.title",
    title: `Titled “${V2.title}”`,
    detail: "Every version gets a short descriptive title, so a history of twelve revisions is still readable.",
    start: 0.92,
    end: 0.97,
  },
  {
    id: "version",
    layer: "studio",
    name: "graph.commit",
    title: `${V2.label}, branched from ${V1.label}`,
    detail: "Nothing is overwritten. Every revision keeps its parent, instruction, model, score and cost.",
    start: 0.97,
    end: 1,
  },
];

export const LAYER_LABEL: Record<SpanLayer, string> = {
  studio: "Studio",
  compiler: "Compiler",
  budget: "Budget guard",
  engine: "Render engine",
  vault: "Vault",
  critic: "Critic",
};

// ── The ledger race ──────────────────────────────────────────────────────────────────────────────

export interface RaceResult {
  /** Per request, in arrival order: admitted or refused. */
  admitted: boolean[];
  spentUsd: number;
}

/**
 * N requests hit one budget at the same moment.
 *
 * - `checkThenWrite` (the old way): every request reads today's total before any of them has
 *   written, so each sees the same starting figure — the worst case admits all of them.
 * - `atomic` (spend_reserve): requests are serialised; each is checked against what the ones
 *   before it reserved, so exactly floor(cap / cost) get through.
 */
export function race(mode: "checkThenWrite" | "atomic", n: number, costUsd: number, capUsd: number): RaceResult {
  const admitted: boolean[] = [];
  let spent = 0;
  const cents = (x: number) => Math.round(x * 100);
  for (let i = 0; i < n; i++) {
    const seen = mode === "atomic" ? spent : 0;
    const ok = cents(seen + costUsd) <= cents(capUsd);
    admitted.push(ok);
    if (ok) spent += costUsd;
  }
  return { admitted, spentUsd: Math.round(spent * 100) / 100 };
}

/** The scenario scripts/test-migrations.sh runs against Postgres: 20 parallel $0.15 submits, $0.50 cap. */
export const RACE = { requests: 20, costUsd: 0.15, capUsd: 0.5 } as const;

// ── What "good" means, per workflow ──────────────────────────────────────────────────────────────

export const QC_DIMENSIONS = [
  { key: "adherence", label: "Did what you asked" },
  { key: "consistency", label: "Kept the building" },
  { key: "realism", label: "Looks physically real" },
  { key: "artifact_free", label: "No artefacts" },
  { key: "format", label: "Right format" },
] as const;
