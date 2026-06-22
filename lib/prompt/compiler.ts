// Parametric architectural prompt compiler — pure logic, no LLM/network imports so it's
// fully unit-testable (the route supplies the Gemini I/O, exactly like enhance.ts).
//
// Where enhance.ts rewrites an instruction into a single prose prompt, the compiler turns
// informal input into a DETERMINISTIC, structured spec: discrete blocks for structure,
// materials, lighting, foliage and camera, plus one dense optimised string for the diffusion
// model. Structured blocks keep materials/lighting consistent across every version in the
// timeline and become editable "brief chips" in the studio UI.

import { z } from "zod";
import type { InputType } from "@/lib/engine/types";
import { type KbEntry } from "./knowledgeBase";
import { fallbackEnhance, MAX_ENHANCED_LEN, type EnhanceInput } from "./enhance";

export const ArchitecturalPromptSchema = z.object({
  structuralCore: z
    .string()
    .describe(
      "Strict geometric and architectural massing layout rules. E.g., 'Double-height ceiling, floating steel staircase on the right wall, brutalist concrete columns.'",
    ),
  materialPalette: z
    .array(z.string())
    .describe(
      "Specific materials and surface textures with descriptive finishes. E.g., ['Board-formed raw concrete', 'Polished Carrara marble countertops', 'Matte black powder-coated steel panels']",
    ),
  lightingEnvironment: z
    .string()
    .describe(
      "The exact volumetric and ambient light settings, using Kelvin temperatures or clear meteorological conditions. E.g., 'Overcast diffuse daylight, 3000K warm interior accent lighting hiding behind coves.'",
    ),
  contextFoliage: z
    .string()
    .describe(
      "Exterior or interior landscape elements. E.g., 'Minimalist Japanese maple in a concrete planter, floor-to-ceiling glass looking out onto a misty pine forest.'",
    ),
  cameraComposition: z
    .string()
    .describe(
      "Professional architectural photography framing terms. E.g., 'Eye-level wide-angle shot, strict two-point perspective, perfectly parallel vertical lines, architectural rendering style.'",
    ),
  optimizedFluxPrompt: z
    .string()
    .describe(
      "A unified, comma-separated string merging all above blocks into the absolute optimal dense token string for FLUX.1 models.",
    ),
});

export type ArchitecturalPrompt = z.infer<typeof ArchitecturalPromptSchema>;

export interface CompilerInput {
  rawInput: string;
  inputKind: InputType;
  geometryLock: boolean;
  /** Prior versions / instructions so the compiler keeps material continuity across the timeline. */
  projectContext?: string;
  /** Brief chips the user toggled in the studio. */
  brief?: string[];
}

export const COMPILER_SYSTEM_INSTRUCTION = `
You are an expert principal architect and prompt compiler for advanced diffusion models. Your job is to translate informal user enhancement requests or revision edits into highly specific, deterministic architectural specifications.
Convert vague terms like "make it look modern" or "add cool lighting" into precise technical specifications (e.g., "Minimalist Scandinavian design language, 4000K linear LED channels, cast-in-place concrete surfaces").
Never hallucinate structures the user did not request. Maintain strict spatial boundaries — when geometry is locked, do not alter massing, floor plan, or openings; only specify materials, lighting, foliage and camera.
Return ONLY the structured JSON object matching the provided schema.`.trim();

/**
 * The Gemini structured-output schema. Uses the REST/`@google/genai` Schema shape (uppercase
 * type names) so the route can pass it straight through as `config.responseSchema`. Kept here
 * next to the Zod schema so the two stay in sync.
 */
export const COMPILER_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    structuralCore: { type: "STRING" },
    materialPalette: { type: "ARRAY", items: { type: "STRING" } },
    lightingEnvironment: { type: "STRING" },
    contextFoliage: { type: "STRING" },
    cameraComposition: { type: "STRING" },
    optimizedFluxPrompt: { type: "STRING" },
  },
  required: [
    "structuralCore",
    "materialPalette",
    "lightingEnvironment",
    "contextFoliage",
    "cameraComposition",
    "optimizedFluxPrompt",
  ],
} as const;

/** Build the single user-turn text sent to Gemini alongside the system instruction. */
export function buildCompilerPrompt(input: CompilerInput, kb: KbEntry[]): string {
  const lines: string[] = [];
  lines.push(`Input mode: ${input.inputKind}.`);
  lines.push(
    input.geometryLock
      ? "Geometry is LOCKED: the building structure, massing, floor plan and openings must NOT change. Compile only materials, lighting, foliage and camera; structuralCore must restate the existing geometry as a preservation directive, not invent new structure."
      : "Geometry is FREE: you may specify new structure and massing to best realize the request.",
  );
  if (kb.length > 0) {
    lines.push(`Relevant architectural vocabulary you may draw on: ${kb.map((k) => k.prompt).join("; ")}.`);
  }
  if (input.brief && input.brief.length > 0) {
    lines.push(`User-selected brief tags: ${input.brief.join(", ")}.`);
  }
  if (input.projectContext && input.projectContext.trim().length > 0) {
    lines.push(`Project context / prior versions (keep material continuity): ${input.projectContext.trim()}`);
  }
  lines.push(`User request: "${input.rawInput.trim()}"`);
  return lines.join("\n");
}

/**
 * Parse + validate raw Gemini JSON. Strips code fences defensively (some models wrap JSON in
 * ```json fences despite responseMimeType). Returns null when nothing usable validates so the
 * caller can fall back deterministically rather than throw.
 */
export function parseCompilerOutput(raw: string): ArchitecturalPrompt | null {
  if (!raw) return null;
  const text = raw.trim().replace(/^```[a-z]*\s*/i, "").replace(/\s*```$/i, "").trim();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // Last resort: extract the outermost {...} block.
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      json = JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
  const parsed = ArchitecturalPromptSchema.safeParse(json);
  if (!parsed.success) return null;
  // Cap the dense prompt so a runaway generation can't blow past model limits.
  const out = parsed.data;
  if (out.optimizedFluxPrompt.length > MAX_ENHANCED_LEN) {
    out.optimizedFluxPrompt = out.optimizedFluxPrompt.slice(0, MAX_ENHANCED_LEN).trim();
  }
  return out;
}

const CAMERA_DEFAULT =
  "Eye-level wide-angle architectural shot, corrected verticals, two-point perspective, photorealistic render";
const LIGHTING_DEFAULT = "Natural balanced daylight, soft realistic shadows";

/**
 * Deterministic, LLM-free compilation used when Gemini is unavailable/rate-limited (free tier).
 * Buckets matched KB phrases into the structured blocks and reuses fallbackEnhance for the dense
 * optimised string, so the structured studio UI always has something to render.
 */
export function fallbackCompile(input: CompilerInput, kb: KbEntry[]): ArchitecturalPrompt {
  const byCategory = (cats: KbEntry["category"][]) =>
    kb.filter((k) => cats.includes(k.category)).map((k) => k.prompt);

  const materials = byCategory(["material"]);
  const lighting = byCategory(["lighting", "time", "weather"]);
  const foliage = kb.filter((k) => k.term === "biophilic").map((k) => k.prompt);
  const camera = byCategory(["camera"]);

  const enhanceInput: EnhanceInput = {
    instruction: input.rawInput,
    inputKind: input.inputKind,
    geometryLock: input.geometryLock,
    brief: input.brief,
  };

  return ArchitecturalPromptSchema.parse({
    structuralCore: input.geometryLock
      ? "Preserve the existing building geometry, massing, proportions, layout and openings exactly; change only finishes as instructed."
      : input.rawInput.trim(),
    materialPalette: materials,
    lightingEnvironment: lighting.length > 0 ? lighting.join("; ") : LIGHTING_DEFAULT,
    contextFoliage: foliage.join("; "),
    cameraComposition: camera.length > 0 ? camera.join("; ") : CAMERA_DEFAULT,
    optimizedFluxPrompt: fallbackEnhance(enhanceInput, kb),
  });
}
