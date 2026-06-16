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
  { id: "tall", label: "Tall 9:16", hint: "Stories / vertical screens", aspectRatio: "9:16", seedreamSize: "portrait_16_9" },
  { id: "wide", label: "Wide 21:9", hint: "Cinematic / panorama", aspectRatio: "21:9", seedreamSize: "landscape_16_9" },
  { id: "classic", label: "Classic 4:3", hint: "Landscape 4:3", aspectRatio: "4:3", seedreamSize: "landscape_4_3" },
];

/**
 * Which preset is active — matched against the field the chosen model actually uses
 * (Seedream reads image_size; Nano/Ideogram read aspect_ratio). Matching the wrong field
 * would light a chip that doesn't reflect the real output framing.
 */
export function activeOutputPresetId(
  usesSeedreamSize: boolean,
  aspectRatio: AspectRatio,
  seedreamSize: SeedreamImageSize,
): string | null {
  const match = OUTPUT_PRESETS.find((p) =>
    usesSeedreamSize ? p.seedreamSize === seedreamSize : p.aspectRatio === aspectRatio,
  );
  return match?.id ?? null;
}
