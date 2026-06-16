import type { InputType } from "@/lib/engine/types";

/**
 * Architect-facing framing of the three generation modes. Users think in workflows
 * ("I have a sketch", "refine this render", "start a concept"), not ML input types — so
 * the UI speaks in these labels while `kind` stays the stored `input_kind` value.
 */
export interface WorkflowMode {
  kind: InputType;
  /** Short workflow label shown on cards and the mode chip. */
  label: string;
  /** One-line "what / best for" description. */
  description: string;
  /** Whether this workflow needs a source image to start. */
  needsImage: boolean;
  /** Whether the Geometry Lock control applies (only when there's existing geometry). */
  supportsGeometryLock: boolean;
}

export const WORKFLOW_MODES: Record<InputType, WorkflowMode> = {
  photoreal_edit: {
    kind: "photoreal_edit",
    label: "Refine a render",
    description:
      "Edit an existing render or photo — change materials, lighting, or details while keeping the building.",
    needsImage: true,
    supportsGeometryLock: true,
  },
  lineart_render: {
    kind: "lineart_render",
    label: "Render a sketch",
    description: "Turn a line drawing or sketch into a photoreal architectural render.",
    needsImage: true,
    supportsGeometryLock: true,
  },
  text_to_image: {
    kind: "text_to_image",
    label: "Concept from a brief",
    description: "Generate a fresh architectural concept from a written brief — no image needed.",
    needsImage: false,
    supportsGeometryLock: false,
  },
};

/** Display order for cards / chips. */
export const WORKFLOW_ORDER: InputType[] = ["photoreal_edit", "lineart_render", "text_to_image"];

/**
 * Derive the workflow from what the user brings in: no image ⇒ concept from a brief;
 * an image ⇒ refine a render, unless they flag it as a sketch ⇒ render a sketch.
 */
export function deriveInputKind(opts: { hasImage: boolean; isSketch?: boolean }): InputType {
  if (!opts.hasImage) return "text_to_image";
  return opts.isSketch ? "lineart_render" : "photoreal_edit";
}

export function workflowLabel(kind: InputType): string {
  return WORKFLOW_MODES[kind].label;
}

export function workflowNeedsImage(kind: InputType): boolean {
  return WORKFLOW_MODES[kind].needsImage;
}

export function supportsGeometryLock(kind: InputType): boolean {
  return WORKFLOW_MODES[kind].supportsGeometryLock;
}
