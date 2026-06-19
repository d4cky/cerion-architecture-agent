import type { Adjustments } from "@/lib/editor/types";

// One-click looks — partial adjustment overlays applied on top of current values.
export const EDITOR_PRESETS: { name: string; adjustments: Partial<Adjustments> }[] = [
  { name: "Punch", adjustments: { contrast: 25, vibrance: 30, shadows: 10 } },
  { name: "Warm", adjustments: { temperature: 25, tint: 5, highlights: -8 } },
  { name: "Cool", adjustments: { temperature: -25, tint: -5, shadows: 8 } },
  { name: "Matte", adjustments: { contrast: -15, blacks: 18, highlights: -10 } },
  { name: "B&W", adjustments: { saturation: -100, contrast: 15 } },
  { name: "Soft", adjustments: { exposure: 6, contrast: -10, highlights: -12, shadows: 12 } },
];
