import { z } from "zod";

export const modeSchema = z.enum(["quality", "latency", "cost"]);
export const resolutionSchema = z.enum(["draft", "final"]);
export const inputKindSchema = z.enum(["photoreal_edit", "lineart_render", "text_in_image"]);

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
});
export type RecordVersionInput = z.infer<typeof recordVersionSchema>;
