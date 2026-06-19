import type {
  Adjustments,
  Curves,
  EditRecipe,
  HslShifts,
} from "./types";
import { HSL_BANDS } from "./types";

export const DEFAULT_ADJUSTMENTS: Adjustments = {
  temperature: 0,
  tint: 0,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  vibrance: 0,
  saturation: 0,
  hue: 0,
};

/** A linear identity curve: bottom-left to top-right. */
export function identityCurve() {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];
}

export function defaultCurves(): Curves {
  return {
    rgb: identityCurve(),
    r: identityCurve(),
    g: identityCurve(),
    b: identityCurve(),
  };
}

export function defaultHsl(): HslShifts {
  return HSL_BANDS.reduce((acc, band) => {
    acc[band] = { h: 0, s: 0, l: 0 };
    return acc;
  }, {} as HslShifts);
}

export function defaultRecipe(): EditRecipe {
  return {
    version: 1,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    curves: defaultCurves(),
    hsl: defaultHsl(),
    mask: null,
  };
}

/** True when the recipe makes no visible change (used to skip flatten). */
export function isIdentityRecipe(r: EditRecipe): boolean {
  const adjUntouched = (Object.keys(DEFAULT_ADJUSTMENTS) as (keyof Adjustments)[]).every(
    (k) => r.adjustments[k] === DEFAULT_ADJUSTMENTS[k],
  );
  const curvesUntouched = (Object.keys(r.curves) as (keyof Curves)[]).every((ch) => {
    const pts = r.curves[ch];
    return pts.length === 2 && pts[0].x === 0 && pts[0].y === 0 && pts[1].x === 1 && pts[1].y === 1;
  });
  const hslUntouched = HSL_BANDS.every((b) => {
    const s = r.hsl[b];
    return s.h === 0 && s.s === 0 && s.l === 0;
  });
  return adjUntouched && curvesUntouched && hslUntouched && !r.mask;
}

/** Tolerant parse: fills any missing fields with defaults so old recipes still load. */
export function parseRecipe(raw: unknown): EditRecipe {
  const base = defaultRecipe();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<EditRecipe>;
  return {
    version: 1,
    adjustments: { ...base.adjustments, ...(r.adjustments ?? {}) },
    curves: { ...base.curves, ...(r.curves ?? {}) },
    hsl: { ...base.hsl, ...(r.hsl ?? {}) },
    mask: r.mask ?? null,
  };
}
