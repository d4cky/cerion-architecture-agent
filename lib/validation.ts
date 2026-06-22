import { z } from "zod";
import { isFalAssetUrl } from "@/lib/fal/assetHost";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const ALLOWED_UPLOAD_MIME_PREFIXES = ["image/"] as const;
export const ALLOWED_UPLOAD_MIME_TYPES = ["text/plain"] as const;

export const modeSchema = z.enum(["quality", "latency", "cost"]);
export const resolutionSchema = z.enum(["draft", "final"]);
export const inputKindSchema = z.enum(["photoreal_edit", "lineart_render", "massing_render", "text_to_image"]);

export const createProjectSchema = z.object({
  title: z.string().trim().min(1).max(120),
  inputKind: inputKindSchema,
  // Optional for text_to_image — no source image is needed for pure text-to-image generation.
  sourcePath: z.string().min(1).optional(),
});

// POST /api/versions: the browser already generated + QC'd; the server persists the
// winning image (short op) and records the row.
export const recordVersionSchema = z.object({
  projectId: z.string().uuid(),
  parentVersionId: z.string().uuid().optional(),
  instruction: z.string().trim().min(1).max(2000),
  modelUsed: z.string(),
  qcScore: z.number().min(0).max(1),
  // Host-restricted to fal domains: the server fetches this URL to persist the image,
  // so an unrestricted URL would be an SSRF vector.
  falImageUrl: z.string().url().refine(isFalAssetUrl, { message: "must be a fal asset URL" }),
  costUsd: z.number().min(0),
  passedThreshold: z.boolean(),
  resolution: resolutionSchema.default("draft"),
  // Framing — stored so Render Final knows the ratio to reproduce
  aspectRatio: z.string().optional(),
  seedreamSize: z.string().optional(),
  // Board mode / compare mode
  batchId: z.string().uuid().optional(),
  generatorLabel: z.string().optional(),
  source: z.enum(["revise", "board", "compare", "final"]).default("revise"),
  isWinner: z.boolean().default(true),
  // Non-destructive editor recipe (lib/editor/types.ts) when produced in-app.
  editRecipe: z.unknown().optional(),
});
export type RecordVersionInput = z.infer<typeof recordVersionSchema>;

export const enhanceVersionSchema = z.object({
  projectId: z.string().uuid(),
});

export const enhanceResultSchema = z.object({
  projectId: z.string().uuid(),
  requestId: z.string().min(1).max(200),
  modelId: z.string().min(1).max(200),
});

export const renameVersionSchema = z.object({
  title: z.string().trim().min(1).max(80),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email().max(254),
  role: z.enum(["editor", "viewer"]).default("editor"),
});

export const removeMemberSchema = z.object({
  email: z.string().trim().email().max(254),
});

// Pinned render comments. x/y are normalised fractions (0..1) of the render viewport.
export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(1000),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const updateCommentSchema = z.object({
  resolved: z.boolean(),
});

export const enhancePromptSchema = z.object({
  instruction: z.string().trim().min(1).max(2000),
  inputKind: inputKindSchema.default("photoreal_edit"),
  geometryLock: z.boolean().default(true),
  brief: z.array(z.string().max(120)).max(40).optional(),
});

// POST /api/prompt/compile — parametric architectural compiler input.
export const compilePromptSchema = z.object({
  rawInput: z.string().trim().min(1).max(2000),
  inputKind: inputKindSchema.default("photoreal_edit"),
  geometryLock: z.boolean().default(true),
  brief: z.array(z.string().max(120)).max(40).optional(),
  projectContext: z.string().max(4000).optional(),
});

export const uploadSignSchema = z.object({
  filename: z.string().trim().min(1).max(180).default("upload.png"),
  contentType: z.string().trim().min(1),
  size: z.number().int().positive().max(MAX_UPLOAD_BYTES),
});

export function sanitizeFilename(filename: string) {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180) || "upload.png";
}

export const uploadSignedDownloadSchema = z.object({
  path: z.string().min(1),
});

// User-set daily spend cap ($0..$1000; 0 pauses spending).
export const updateLimitSchema = z.object({
  dailyCap: z.number().min(0).max(1000),
});

// Profile avatar upload: a small base64 image (client downscales first). ~2.7MB base64 cap
// ≈ 2MB binary.
export const MAX_AVATAR_B64_LEN = 2_800_000;
export const avatarUploadSchema = z.object({
  imageB64: z.string().min(1).max(MAX_AVATAR_B64_LEN),
  mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
});

// CAD viewport bridge (Epic 5).
export const createApiTokenSchema = z.object({
  name: z.string().trim().min(1).max(80).default("CAD plugin"),
});

// ~8MB binary as base64. The plugin captures a viewport (typically ≤2K) so this is ample.
export const MAX_HEADLESS_B64_LEN = 11_000_000;
export const headlessRenderSchema = z
  .object({
    projectId: z.string().uuid(),
    instruction: z.string().trim().min(1).max(2000),
    // Either an inline viewport capture (uploaded server-side) or an already-hosted fal URL.
    sourceImageB64: z.string().min(1).max(MAX_HEADLESS_B64_LEN).optional(),
    sourceImageUrl: z.string().url().refine(isFalAssetUrl, { message: "must be a fal asset URL" }).optional(),
    inputKind: inputKindSchema.default("photoreal_edit"),
    aspectRatio: z.string().max(12).optional(),
    mode: modeSchema.default("cost"),
    // Parallel-projection camera payload from the CAD viewport (stored for provenance).
    camera: z.record(z.unknown()).optional(),
  })
  .refine((d) => Boolean(d.sourceImageB64 || d.sourceImageUrl), {
    message: "sourceImageB64 or sourceImageUrl is required",
  });
export type HeadlessRenderInput = z.infer<typeof headlessRenderSchema>;

export const projectActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("trash") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("rename"), title: z.string().min(1).max(120) }),
]);
