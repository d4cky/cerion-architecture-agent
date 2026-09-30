/**
 * Which models the studio offers, and which secondary controls they expose.
 *
 * Both used to be substring checks on model ids spread across the panel and the card
 * (`isNano`, `showSeedreamPicker`, `modeDefaultIds`), which meant adding a model required
 * editing the view layer. Both now read the model registry.
 */
import { MODEL_SPECS, specById, specsFor, type ModelControl } from "@/lib/engine/models/registry";
import type { InputType } from "@/lib/engine/types";

/** How many proven models the generic fan-out runs side by side. */
const FAN_OUT_WIDTH = 2;

/**
 * The model(s) a workflow starts with.
 *
 * A workflow with a dedicated structural renderer leads with it — sketches to Structural Lines,
 * massing to Structural Depth — but only when there is a source image to condition on, since
 * that is what those models read. Everything else fans out across the proven models so QC has
 * something to choose between.
 */
export function defaultModelIdsFor(inputType: InputType, hasSource: boolean): string[] {
  const eligible = specsFor(inputType, hasSource);

  const lead = eligible.find((s) => s.defaultFor?.includes(inputType));
  if (lead) return [lead.id];

  return eligible
    .filter((s) => s.fanOut)
    .slice(0, FAN_OUT_WIDTH)
    .map((s) => s.id);
}

/**
 * Secondary pickers to show for the current selection. Only when exactly one model is selected:
 * while comparing, two models' controls would disagree about the same output, and the compare
 * path deliberately derives one shared framing for all of them instead.
 */
export function controlsFor(modelIds: string[]): ModelControl[] {
  if (modelIds.length !== 1) return [];
  return specById(modelIds[0])?.controls ?? [];
}

/**
 * The model to fall back to when nothing the user picked can run in the current workflow.
 *
 * Cheapest capable model (fewest credits): an involuntary substitution the user did not ask for
 * should never cost them more than it has to. (This reproduces the previous hand-written preference —
 * Seedream everywhere, Ideogram for a fresh concept — without sniffing ids for it.)
 */
export function fallbackModelIdFor(inputType: InputType, hasSource: boolean): string | undefined {
  const eligible = specsFor(inputType, hasSource);
  if (eligible.length === 0) return undefined;
  return eligible.reduce((cheapest, s) => (s.credits < cheapest.credits ? s : cheapest)).id;
}

/** Every model the studio may offer for a workflow, in registry order. */
export function selectableModelIds(inputType: InputType, hasSource: boolean): string[] {
  return specsFor(inputType, hasSource).map((s) => s.id);
}

/** Registry-order index, so UI lists stay stable as the catalog grows. */
export const MODEL_ORDER: string[] = MODEL_SPECS.map((s) => s.id);
