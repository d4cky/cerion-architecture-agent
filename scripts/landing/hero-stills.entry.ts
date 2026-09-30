// Browser entry for scripts/landing/render-hero-stills.mjs. Bundled with esbuild at render time and
// run in headless Chromium; never shipped to users.
import { createStillRenderer } from "@/lib/landing/hero/heroScene";
import { HERO_STILLS, STILL_CAMERA_P } from "@/lib/landing/hero/story";
import type { CameraSpec, PavilionMood } from "@/lib/landing/hero/pavilion";

declare global {
  interface Window {
    heroStills: typeof HERO_STILLS;
    stillCameraP: number;
    renderHeroFrame: (
      p: number,
      world: 0 | 1,
      width: number,
      height: number,
      sweep: number | null,
      cameraP?: number,
      shift?: boolean,
      camera?: CameraSpec,
      mood?: PavilionMood,
      cladding?: string | null,
    ) => string;
  }
}

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
void createStillRenderer(canvas).then((render) => {
  window.heroStills = HERO_STILLS;
  window.stillCameraP = STILL_CAMERA_P;
  window.renderHeroFrame = (p, world, width, height, sweep, cameraP, shift, camera, mood, cladding) => {
    render(p, world, width, height, sweep, cameraP ?? p, shift ?? true, camera, mood, cladding);
    return canvas.toDataURL("image/png");
  };
});
