// The hero, as data: scroll progress p ∈ [0, 1] through the hero section → how far the building has
// come from sketch to render. Pure, so the live WebGL scene, the offline stills (phones, reduced
// motion) and the stage labels all agree, and the sequence is unit-tested.
//
//   sketch     the linework draws itself (on load), then holds
//   massing    surfaces rise floor by floor over the drawing
//   materials  clay becomes concrete, timber, glass
//   render     an orange render pass sweeps across: left of it, the finished dusk render

export interface HeroLook {
  /** 0..1 of the linework drawn. */
  lines: number;
  lineOpacity: number;
  /** 0..1: surfaces risen (a clip plane climbing the building). */
  solid: number;
  /** 0..1: clay → real materials. */
  materials: number;
}

export type HeroStageId = "sketch" | "massing" | "materials" | "render";

export const HERO_STAGES: readonly { id: HeroStageId; label: string; start: number; end: number }[] = [
  { id: "sketch", label: "Sketch", start: 0, end: 0.14 },
  { id: "massing", label: "Massing", start: 0.14, end: 0.38 },
  { id: "materials", label: "Materials", start: 0.38, end: 0.56 },
  { id: "render", label: "Render", start: 0.56, end: 1 },
];

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const SWEEP_START = 0.58;
export const SWEEP_END = 0.84;

/** `intro` is the time-driven draw-on after the loader (0..1); scroll takes it from there. */
export function heroLookAt(p: number, intro = 1): HeroLook {
  const x = clamp01(p);
  return {
    lines: clamp01(intro),
    lineOpacity: 1 - smoothstep(0.2, 0.46, x) * 0.8,
    solid: smoothstep(0.14, 0.36, x),
    materials: smoothstep(0.38, 0.54, x),
  };
}

/** The render pass's horizontal position (0..1 of the frame), or null outside the sweep. */
export function sweepAt(p: number): number | null {
  const x = clamp01(p);
  if (x <= SWEEP_START || x >= SWEEP_END) return null;
  return smoothstep(SWEEP_START, SWEEP_END, x);
}

/** 0 = the model on the dark stage, 1 = the finished render (after the sweep). */
export function worldAt(p: number): 0 | 1 {
  return clamp01(p) >= SWEEP_END ? 1 : 0;
}

export function heroStageAt(p: number): number {
  const x = clamp01(p);
  const i = HERO_STAGES.findIndex((s) => x >= s.start && x < s.end);
  return i < 0 ? HERO_STAGES.length - 1 : i;
}

export interface OrbitPose {
  azimuth: number;
  elevation: number;
  distance: number;
  /** Fraction of the frame the picture sits below centre (room for the headline above it). */
  shift: number;
}

const TARGET: [number, number, number] = [-1.5, 3.2, 3];

/** A slow orbit around the centred building as it's built. */
export function heroOrbitAt(p: number): OrbitPose {
  const x = clamp01(p);
  return {
    azimuth: lerp(34, 14, smoothstep(0, 1, x)),
    elevation: lerp(11, 7, smoothstep(0.1, 0.9, x)),
    // A slow dolly in from a wide opening frame, and the lens shift that keeps the building below
    // the headline releasing as the headline leaves.
    distance: lerp(80, 56, smoothstep(0, 1, x)),
    shift: lerp(0.2, 0, smoothstep(0.02, 0.22, x)),
  };
}

/** Camera for an orbit pose; narrow frames back off so the whole building stays in view. */
export function heroCamera(
  pose: OrbitPose,
  aspect: number,
): { position: [number, number, number]; target: [number, number, number]; fov: number; shiftY: number } {
  // (Capped: on a phone the long deck's ends may crop, but the building itself stays readable.)
  const fit = aspect >= 1.6 ? 1 : Math.min(2, 1.6 / Math.max(0.45, aspect));
  const d = pose.distance * fit;
  const az = (pose.azimuth * Math.PI) / 180;
  const el = (pose.elevation * Math.PI) / 180;
  return {
    position: [TARGET[0] + Math.sin(az) * Math.cos(el) * d, TARGET[1] + Math.sin(el) * d, TARGET[2] + Math.cos(az) * Math.cos(el) * d],
    target: TARGET,
    fov: 34,
    shiftY: pose.shift,
  };
}

/**
 * Fixed frames for the stills (phones, tablets, reduced motion, and the first paint under the live
 * canvas) — one per stage, all from the opening camera without its lens shift, so they cross-fade
 * without the building moving. The page applies the shift and the dolly to the pictures in CSS
 * (`stillTransform`), which makes the first still match the live scene's first frame.
 */
export const STILL_CAMERA_P = 0;
export const HERO_STILLS: readonly { id: HeroStageId; p: number; world: 0 | 1 }[] = [
  { id: "sketch", p: 0, world: 0 },
  { id: "massing", p: 0.37, world: 0 },
  { id: "materials", p: 0.56, world: 0 },
  { id: "render", p: 1, world: 1 },
];

/** Public path (no extension) of a stage still; `.webp` and `.avif` exist for both orientations. */
export const heroStillPath = (id: HeroStageId, portrait = false) => `/landing/hero/${id}${portrait ? "-portrait" : ""}`;

/**
 * CSS transform that gives a centred still the camera's lens shift and a gentle version of its dolly
 * at progress p. A lens shift is exactly a translate of the picture; a dolly toward a distant subject
 * is close to a scale about the frame centre — halved here, because a still can't reveal more of the
 * building as it grows and would crop it on narrow screens.
 */
export function stillTransform(p: number): { translateY: number; scale: number } {
  const open = heroOrbitAt(STILL_CAMERA_P);
  const now = heroOrbitAt(p);
  return { translateY: now.shift, scale: 1 + (open.distance / now.distance - 1) * 0.5 };
}
