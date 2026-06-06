import { z } from "zod";

export const modeSchema = z.enum(["quality", "latency", "cost"]);
export const resolutionSchema = z.enum(["draft", "final"]);
export const inputKindSchema = z.enum(["photoreal_edit", "lineart_render", "text_in_image"]);

export const createProjectSchema = z.object({
  title: z.string().min(1),
  inputKind: inputKindSchema,
  sourcePath: z.string().min(1),
});

// POST /api/versions: the browser already generated + QC'd; the server persists the
// winning image (short op) and records the row.
export const recordVersionSchema = z.object({
  projectId: z.string().uuid(),
  parentVersionId: z.string().uuid().optional(),
  instruction: z.string().min(1),
  modelUsed: z.string(),
  qcScore: z.number().min(0).max(1),
  falImageUrl: z.string().url(),
  costUsd: z.number().min(0),
  passedThreshold: z.boolean(),
  resolution: resolutionSchema.default("draft"),
  // Framing — stored so Render Final knows the ratio to reproduce
  aspectRatio: z.string().optional(),
  seedreamSize: z.string().optional(),
  // Board mode / compare mode
  batchId: z.string().uuid().optional(),
  generatorLabel: z.string().optional(),
  source: z.enum(["revise", "board", "compare"]).default("revise"),
  isWinner: z.boolean().default(true),
});
export type RecordVersionInput = z.infer<typeof recordVersionSchema>;
