// Non-destructive edit model. An EditRecipe is small JSON stored alongside a
// version so any edit can be reopened, tweaked, reproduced, or fed to the
// render pipeline. Pixels are only flattened on commit.

/** A single point on a tone curve, normalized 0..1 in both axes. */
export interface CurvePoint {
  x: number;
  y: number;
}

export type CurveChannel = "rgb" | "r" | "g" | "b";

/** Per-channel curve control points (always sorted by x, endpoints implied). */
export type Curves = Record<CurveChannel, CurvePoint[]>;

/** One of the eight HSL color bands the user can shift independently. */
export type HslBand =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "aqua"
  | "blue"
  | "purple"
  | "magenta";

/** Hue (-100..100), saturation (-100..100), luminance (-100..100) per band. */
export interface HslShift {
  h: number;
  s: number;
  l: number;
}

export type HslShifts = Record<HslBand, HslShift>;

/** Global tone/color sliders. All default to 0 (identity). */
export interface Adjustments {
  temperature: number; // -100..100  (cool <-> warm)
  tint: number;        // -100..100  (green <-> magenta)
  exposure: number;    // -100..100
  contrast: number;    // -100..100
  highlights: number;  // -100..100
  shadows: number;     // -100..100
  whites: number;      // -100..100
  blacks: number;      // -100..100
  vibrance: number;    // -100..100
  saturation: number;  // -100..100
  hue: number;         // -180..180 (global hue rotate, degrees)
}

/** A painted mask. Stored as a data URL (PNG, white=selected on black). */
export interface MaskLayer {
  dataUrl: string;     // baked alpha mask
  width: number;       // mask resolution (matches source natural size)
  height: number;
  invert: boolean;
  feather: number;     // px blur applied at flatten time
}

export interface EditRecipe {
  version: 1;
  adjustments: Adjustments;
  curves: Curves;
  hsl: HslShifts;
  mask: MaskLayer | null;
}

export const HSL_BANDS: HslBand[] = [
  "red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta",
];

// Center hue (degrees) for each band — used by the shader to weight pixels.
export const HSL_BAND_HUES: Record<HslBand, number> = {
  red: 0, orange: 30, yellow: 60, green: 120, aqua: 180, blue: 240, purple: 270, magenta: 300,
};

export const HSL_BAND_LABELS: Record<HslBand, string> = {
  red: "Red", orange: "Orange", yellow: "Yellow", green: "Green",
  aqua: "Aqua", blue: "Blue", purple: "Purple", magenta: "Magenta",
};
