// Browser entry for scripts/landing/render-stills.mjs. Bundled with esbuild at render time and run
// in headless Chromium; never shipped to users.
import { WebGLRenderer } from "three";
import { buildPavilion } from "./pavilion";
import { CAMERA, CAMERA_PORTRAIT, STILL_SPECS } from "./stills";

declare global {
  interface Window {
    stillSpecs: typeof STILL_SPECS;
    renderStill: (id: string, width: number, height: number, portrait: boolean) => { png: string; mask?: { x0: number; y0: number; x1: number; y1: number } };
  }
}

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const pavilion = buildPavilion(renderer);

window.stillSpecs = STILL_SPECS;
window.renderStill = (id, width, height, portrait) => {
  const spec = STILL_SPECS.find((s) => s.id === id);
  if (!spec) throw new Error(`unknown still ${id}`);
  renderer.setSize(width, height, false);
  pavilion.setCamera(portrait ? CAMERA_PORTRAIT : CAMERA, width / height);
  pavilion.apply(spec.look);
  renderer.render(pavilion.scene, pavilion.camera);
  return { png: canvas.toDataURL("image/png"), mask: spec.mask && !portrait ? pavilion.upperMaskRect() : undefined };
};
