import type { AspectRatio, SeedreamImageSize } from "@/lib/engine/types";

/**
 * Architect-facing "what's this render for" presets. Each maps to both a Nano aspect ratio
 * and the matching Seedream size, so one click frames the output correctly regardless of model
 * — friendlier than raw ratio dropdowns.
 */
export interface OutputPreset {
  id: string;
  label: string;
  hint: string;
  aspectRatio: AspectRatio;
  seedreamSize: SeedreamImageSize;
}

export const OUTPUT_PRESETS: OutputPreset[] = [
  { id: "hero", label: "Hero 16:9", hint: "Wide presentation render", aspectRatio: "16:9", seedreamSize: "landscape_16_9" },
  { id: "board", label: "Board 3:4", hint: "Portrait board panel", aspectRatio: "3:4", seedreamSize: "portrait_4_3" },
  { id: "square", label: "Square 1:1", hint: "Social / thumbnail", aspectRatio: "1:1", seedreamSize: "square_hd" },
];

/** Which preset (if any) the current ratio/size correspond to — for highlighting the active chip. */
export function matchOutputPreset(aspectRatio: AspectRatio, seedreamSize: SeedreamImageSize): string | null {
  const byBoth = OUTPUT_PRESETS.find((p) => p.aspectRatio === aspectRatio && p.seedreamSize === seedreamSize);
  if (byBoth) return byBoth.id;
  const byEither = OUTPUT_PRESETS.find((p) => p.aspectRatio === aspectRatio || p.seedreamSize === seedreamSize);
  return byEither?.id ?? null;
}
