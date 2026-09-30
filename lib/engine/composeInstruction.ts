import type { GenerationInput } from "./types";

export const GEOMETRY_LOCK_PREAMBLE =
  "Preserve the existing building geometry, camera angle, proportions, layout, and openings exactly. Change only what the instruction requests.";
export const GEOMETRY_FREE_PREAMBLE =
  "You may reinterpret the structure, massing, and composition freely to best realize the instruction.";
export const LINEART_PREAMBLE =
  "Architectural lineart-to-render: convert the lineart sketch into a photorealistic architectural render. Preserve the geometry, proportions, and layout of the sketch exactly.";
export const MASSING_PREAMBLE =
  "Architectural massing-to-render: render the untextured massing model / 3D viewport into a photorealistic image. Preserve the volumes, massing, proportions, and camera exactly — add only materials, lighting, and context.";

/**
 * The exact instruction sent to the model. For image edits a geometry directive is prepended
 * so the building stays intact (lock on) or can be reinterpreted (lock off). Text-to-image has
 * nothing to preserve, so it passes through untouched. Shared so the UI can preview it — kept
 * free of any model/provider imports so it's safe to use in client components.
 */
export function composeInstruction(
  inputType: GenerationInput["inputType"],
  instruction: string,
  geometryLock = true,
): string {
  if (inputType === "text_to_image") return instruction;
  if (inputType === "lineart_render") return `${LINEART_PREAMBLE}\n\nUser instruction: ${instruction}`;
  if (inputType === "massing_render") return `${MASSING_PREAMBLE}\n\nUser instruction: ${instruction}`;
  const preamble = geometryLock ? GEOMETRY_LOCK_PREAMBLE : GEOMETRY_FREE_PREAMBLE;
  return `${preamble}\n\nInstruction: ${instruction}`;
}
