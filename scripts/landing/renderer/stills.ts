// The frames the landing page shows inside the product. One camera for every landscape frame —
// the sketch, the massing model and each render line up pixel for pixel, as Cerion's geometry lock
// promises — plus a portrait crop of the hero for phones and the auth screens.
import type { CameraSpec, RenderLook } from "./pavilion";

export const CAMERA: CameraSpec = { position: [23, 5.4, 38], target: [-4, 3.6, 2], fov: 38 };
// Portrait is a detail frame, not a squeezed wide shot: the cantilevered lantern over its reflection.
export const CAMERA_PORTRAIT: CameraSpec = { position: [9, 2.4, 40], target: [-6, 5.4, 6], fov: 50 };

const base: RenderLook = { mode: "render", time: "dusk", cladding: "timber", glow: 1, cool: 0 };

export interface StillSpec {
  id: string;
  look: RenderLook;
  portrait?: boolean;
  /** Also export a small thumbnail (version timeline, candidate grid). */
  thumb?: boolean;
  /** Report the masked-edit region for this frame. */
  mask?: boolean;
}

export const STILL_SPECS: StillSpec[] = [
  { id: "input-sketch", look: { ...base, mode: "sketch" }, thumb: true },
  { id: "input-massing", look: { ...base, mode: "massing" }, thumb: true },
  { id: "render-day", look: { ...base, time: "day" }, thumb: true },
  { id: "render-dusk", look: base, portrait: true, thumb: true, mask: true },
  { id: "render-dusk-cool", look: { ...base, cool: 1, glow: 0.8 }, thumb: true },
  { id: "render-twilight", look: { ...base, time: "twilight" }, thumb: true },
  { id: "render-dusk-charred", look: { ...base, cladding: "charred" }, thumb: true },
  { id: "render-overcast", look: { ...base, time: "overcast" }, thumb: true },
];
