/**
 * The golden set: fixed architectural cases every candidate model is measured against.
 *
 * These are deliberately *our* cases — real sketches, massing models and renders from the
 * workflows we serve — not generic prompts. A public benchmark tells you which model makes
 * nicer pictures; only this tells you which model keeps a building's geometry intact.
 */
import { z } from "zod";
import type { GoldenCase } from "./types";

/** Below this, a workflow's result is an anecdote rather than a measurement. */
export const GOLDEN_MIN_PER_WORKFLOW = 5;

const ALL_WORKFLOWS = ["photoreal_edit", "lineart_render", "massing_render", "text_to_image"] as const;

/** Every workflow but text_to_image starts from an existing image. */
const NEEDS_SOURCE = ALL_WORKFLOWS.filter((w) => w !== "text_to_image");

const caseSchema = z
  .object({
    id: z.string().min(1),
    workflow: z.enum(ALL_WORKFLOWS),
    instruction: z.string().min(1),
    sourceImageUrl: z.string().url().optional(),
    maskImageUrl: z.string().url().optional(),
    mustPreserve: z.array(z.string()).optional(),
  })
  .refine((c) => !NEEDS_SOURCE.includes(c.workflow as never) || !!c.sourceImageUrl, {
    message: "sourceImageUrl is required for workflows that edit an existing image",
  });

/** Parse and validate a golden-set manifest. Throws rather than silently running a broken set. */
export function parseGoldenSet(raw: unknown): GoldenCase[] {
  const cases = z.array(caseSchema).min(1, "golden set is empty").parse(raw);
  const seen = new Set<string>();
  for (const c of cases) {
    if (seen.has(c.id)) throw new Error(`golden set: duplicate case id "${c.id}"`);
    seen.add(c.id);
  }
  return cases as GoldenCase[];
}

export interface Coverage {
  total: number;
  byWorkflow: Record<string, number>;
  /** Workflows with too few cases to support a promotion decision. */
  underCovered: string[];
}

/**
 * How well the set covers each workflow. Reported before every run so a thin set can't be
 * mistaken for evidence — a model that "wins" on two cases has won nothing.
 */
export function coverageReport(cases: GoldenCase[], min = GOLDEN_MIN_PER_WORKFLOW): Coverage {
  const byWorkflow: Record<string, number> = Object.fromEntries(ALL_WORKFLOWS.map((w) => [w, 0]));
  for (const c of cases) byWorkflow[c.workflow] = (byWorkflow[c.workflow] ?? 0) + 1;
  return {
    total: cases.length,
    byWorkflow,
    underCovered: ALL_WORKFLOWS.filter((w) => byWorkflow[w] < min),
  };
}
