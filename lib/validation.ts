import { z } from "zod";
import { isOwnAssetUrl } from "@/lib/storage/assetHost";
import { CONTACT_LIMITS as CL, CONTACT_TOPIC_IDS } from "@/lib/site/contact";
import { PAYER_IDS, PLAN_INTEREST_IDS } from "@/lib/landing/launch";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const ALLOWED_UPLOAD_MIME_PREFIXES = ["image/"] as const;
export const ALLOWED_UPLOAD_MIME_TYPES = ["text/plain"] as const;

export const modeSchema = z.enum(["quality", "latency", "cost"]);
export const resolutionSchema = z.enum(["draft", "final"]);
export const inputKindSchema = z.enum(["photoreal_edit", "lineart_render", "massing_render", "text_to_image"]);

/** An image on our own CDN — the only URLs the server fetches or hands to a model. */
export const ownAssetUrlSchema = z.string().url().max(2048).refine(isOwnAssetUrl, { message: "must be an uploaded asset URL" });

export const aspectRatioSchema = z.enum(["auto", "1:1", "5:4", "4:5", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16", "21:9"]);
export const seedreamSizeSchema = z.enum([
  "square_hd", "square", "portrait_4_3", "portrait_16_9", "landscape_4_3", "landscape_16_9", "auto_2K", "auto_4K",
]);

// POST /api/engine/jobs: one model call through the engine gateway. The model is a neutral key;
// only what a model reads is accepted (mode, model lists and geometry lock are orchestration,
// already folded into the instruction by the time a model is called).
export const engineJobSchema = z.object({
  model: z.string().min(1).max(64),
  input: z.object({
    instruction: z.string().trim().min(1).max(8000),
    inputType: inputKindSchema,
    resolution: resolutionSchema.default("draft"),
    sourceImageUrl: ownAssetUrlSchema.optional(),
    referenceImageUrls: z.array(ownAssetUrlSchema).max(8).optional(),
    maskImageUrl: ownAssetUrlSchema.optional(),
    aspectRatio: aspectRatioSchema.optional(),
    seedreamSize: seedreamSizeSchema.optional(),
    seed: z.number().int().min(0).max(4_294_967_295).optional(),
    styleProjectId: z.string().uuid().optional(),
  }),
});
export type EngineJobInput = z.infer<typeof engineJobSchema>;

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
  modelUsed: z.string().min(1).max(64),
  qcScore: z.number().min(0).max(1),
  // Host-restricted to our CDN: the server fetches this URL to persist the image, so an
  // unrestricted URL would be an SSRF vector. Engine outputs and editor exports both land there.
  imageUrl: ownAssetUrlSchema,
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
  /** The sealed job token the enhance submit returned. */
  job: z.string().min(1).max(2048),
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

// ── Prompt-injection hardening (Phase 4.4) ──────────────────────────────────────
// User instructions are forwarded to Gemini. Strip control chars and flag obvious
// jailbreak / system-prompt-extraction attempts so they can be logged (suspicious_input)
// and the cleaned text forwarded. Hard length cap is enforced by the zod schemas (2000).
export const MAX_PROMPT_LEN = 2000;

// Strip C0/C1 control chars (keeps \n and \t) before forwarding a prompt to the LLM.
const CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g;

/** Remove control characters (keeps \n and \t) and cap length. */
export function sanitizePromptText(s: string, maxLen = MAX_PROMPT_LEN): string {
  return s.replace(CONTROL_CHARS, "").slice(0, maxLen);
}

const JAILBREAK_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|the\s+|your\s+)?(previous|prior|above)/i,
  /disregard\s+(all\s+|the\s+|your\s+)?(previous|prior|above)/i,
  /system\s*prompt/i,
  /(^|\n)\s*system\s*:/i,
  /you\s+are\s+now\b/i,
  /(reveal|repeat|print|show)\b[^\n]*\b(instructions?|prompt)\b/i,
  /developer\s+mode/i,
];

/** Return the jailbreak patterns matched by a string (empty = clean). */
export function detectInjection(s: string): string[] {
  return JAILBREAK_PATTERNS.filter((re) => re.test(s)).map((re) => re.source);
}

export const uploadSignedDownloadSchema = z.object({
  path: z.string().min(1),
});

// User-set daily spend cap ($0..$1000; 0 pauses spending; null clears it back to the plan ceiling).
// The route additionally refuses anything above the user's plan ceiling.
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
    // Either an inline viewport capture (stored server-side) or an image already on our CDN.
    sourceImageB64: z.string().min(1).max(MAX_HEADLESS_B64_LEN).optional(),
    sourceImageUrl: ownAssetUrlSchema.optional(),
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

// POST /api/contact — the public contact form. `website` is a honeypot (real people never see or
// fill it); `startedAt` is when the form was rendered, so an instant submit reads as a script.
export const contactMessageSchema = z.object({
  name: z.string().trim().min(1).max(CL.name),
  email: z.string().trim().email().max(CL.email),
  company: z.string().trim().max(CL.company).optional().transform((v) => v || undefined),
  topic: z.enum(CONTACT_TOPIC_IDS),
  message: z.string().trim().min(CL.messageMin).max(CL.messageMax),
  website: z.string().max(200).optional(),
  startedAt: z.number().int().nonnegative(),
  turnstileToken: z.string().max(4096).optional(),
});
export type ContactMessageInput = z.infer<typeof contactMessageSchema>;

// PUT /api/account/preferences — the "Improve Cerion" switch.
export const preferencesSchema = z.object({ improveModels: z.boolean() });

// PUT /api/waitlist/interest — which plan a waiting user would pick at launch, and who would pay.
export const waitlistInterestSchema = z.object({
  plan: z.enum(PLAN_INTEREST_IDS),
  payer: z.enum(PAYER_IDS).nullable().optional(),
});
