// The landing page's "under the hood" section, as data. Everything here describes what the product
// actually does — the steps are the real code path (hooks/useGenerateLoop.ts → lib/engine →
// app/api/fal → spend_reserve → /api/qc → title → version), the weights are the QC grader's own,
// and the concurrency numbers are the ones scripts/test-migrations.sh asserts. Pure, so it's tested.
import { MODEL_SPECS } from "@/lib/engine/models/registry";
import { MODE_WEIGHTS } from "@/lib/engine/qc";
import { WORKFLOW_MODES, WORKFLOW_ORDER } from "@/lib/studio/modeConfig";
import { V1, V2 } from "@/lib/landing/session";

// ── One revision, traced ─────────────────────────────────────────────────────────────────────────

export type SpanLayer = "studio" | "edge" | "postgres" | "gemini" | "fal" | "storage";

export interface TraceSpan {
  id: string;
  layer: SpanLayer;
  /** What the span is called in the code. */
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
    name: "composeInstruction()",
    title: "Your words, plus the version you're on",
    detail: "The instruction is composed in the browser, so you can read exactly what will be sent before you press Generate. The same instruction on the same version is served from cache: not re-rendered, not charged.",
    start: 0,
    end: 0.03,
  },
  {
    id: "compile",
    layer: "gemini",
    name: "POST /api/prompt/compile",
    title: "Compiled into a structured brief",
    detail: "Informal words become discrete blocks — structure, materials, light, foliage, camera — plus one dense prompt for the model. Geometry stays locked. If the compiler is unavailable, the raw instruction goes through unchanged.",
    start: 0.03,
    end: 0.12,
    optional: true,
  },
  {
    id: "route",
    layer: "studio",
    name: "selectAdapters()",
    title: `Routed to ${V2.modelLabel}`,
    detail: "Revising a render leads with Nano Banana Pro; line drawings go to Seedream; a painted mask goes to Surgical Fill, the only model that honours it. Compare runs fan out to several models at once.",
    start: 0.12,
    end: 0.14,
  },
  {
    id: "reserve",
    layer: "postgres",
    name: "spend_reserve()",
    title: `${cost(V2.costUsd)} reserved before anything runs`,
    detail: "One transaction-scoped lock per UTC day; today's total plus this render is checked against your cap and the reservation is written in the same critical section. Over the cap, the request stops here and costs nothing.",
    start: 0.14,
    end: 0.16,
  },
  {
    id: "generate",
    layer: "fal",
    name: "fal queue",
    title: "Generated",
    detail: "The job runs on fal's GPU queue behind Cerion's proxy — the key never reaches the browser. If fal rejects the submit, the reservation is released.",
    start: 0.16,
    end: 0.74,
  },
  {
    id: "persist",
    layer: "storage",
    name: "persistRenderWithThumb()",
    title: "Stored, with a thumbnail",
    detail: "The full image and a 512 px thumbnail go to Cloudflare R2 behind a CDN, under unguessable paths. Grids load the thumbnail; the viewer loads the full render.",
    start: 0.74,
    end: 0.8,
  },
  {
    id: "qc",
    layer: "gemini",
    name: "POST /api/qc",
    title: `Graded ${V2.qc?.toFixed(2) ?? "—"} on five dimensions`,
    detail: "A vision model compares before and after for adherence, consistency, realism, artefacts and format, weighted by workflow. It ranks results; it never silently regenerates one.",
    start: 0.8,
    end: 0.92,
  },
  {
    id: "title",
    layer: "gemini",
    name: "POST /api/versions/:id/title",
    title: `Titled “${V2.title}”`,
    detail: "Every version gets a short descriptive title, so a history of twelve revisions is still readable.",
    start: 0.92,
    end: 0.97,
  },
  {
    id: "version",
    layer: "postgres",
    name: "render_versions",
    title: `${V2.label}, branched from ${V1.label}`,
    detail: "Nothing is overwritten. Every revision keeps its parent, instruction, model, score and cost.",
    start: 0.97,
    end: 1,
  },
];

export const LAYER_LABEL: Record<SpanLayer, string> = {
  studio: "Studio",
  edge: "Edge",
  postgres: "Postgres",
  gemini: "Gemini",
  fal: "fal",
  storage: "R2",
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

export function qcWeightsByWorkflow() {
  return WORKFLOW_ORDER.map((k) => ({
    workflow: k,
    label: WORKFLOW_MODES[k].label,
    weights: QC_DIMENSIONS.map((d) => ({ key: d.key, label: d.label, weight: MODE_WEIGHTS[k][d.key] })),
  }));
}

// ── Facts for the stats band ─────────────────────────────────────────────────────────────────────

export function productFacts() {
  const models = MODEL_SPECS.filter((m) => m.status !== "retired");
  return {
    models: models.length,
    workflows: WORKFLOW_ORDER.length,
    qcDimensions: QC_DIMENSIONS.length,
    cheapestUsd: Math.min(...models.map((m) => m.costUsd)),
  };
}
