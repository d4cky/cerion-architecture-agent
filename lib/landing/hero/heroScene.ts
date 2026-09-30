// The hero's live WebGL scene: drives the pavilion (./pavilion.ts) from scroll progress using the
// pure story (./story.ts). Desktop only; phones, tablets and reduced motion get pre-rendered stills.
//
// Render on demand: frames are drawn when progress changes or during the line draw-on intro, and
// the loop sleeps otherwise. The render sweep is a scissor split — the left of the frame is drawn
// as the finished render, the right as the model — so there is no second scene and no post pass.
import { WebGLRenderer } from "three";
import { buildPavilion } from "./pavilion";
import { heroCamera, heroLookAt, heroOrbitAt, sweepAt, worldAt } from "./story";

export interface HeroScene {
  setProgress(p: number): void;
  /** Start the line draw-on (after the loader); `instant` shows the finished drawing. */
  playIntro(instant?: boolean): void;
  resize(width: number, height: number): void;
  /** Compile shaders + first frame; resolves when the canvas can be shown. */
  warmup(): Promise<void>;
  dispose(): void;
}

export function createHeroScene(
  canvas: HTMLCanvasElement,
  opts: { onSweep?: (x: number | null) => void; onContextLost?: () => void } = {},
): HeroScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setClearColor(0x0b0d10, 1);
  const pav = buildPavilion(renderer, { shadowSize: 2048, reflectionSize: 1024 });

  let width = 1;
  let height = 1;
  let target = 0;
  let current = 0;
  let intro = 0;
  let introStart = -1;
  const INTRO_MS = 1600;
  let raf = 0;
  let last = 0;
  let disposed = false;
  let lastSweep: number | null | undefined;

  function draw() {
    const look = heroLookAt(current, intro);
    const sweep = sweepAt(current);
    pav.setCamera(heroCamera(heroOrbitAt(current), width / height), width / height);
    if (sweep === null) {
      pav.apply(look, worldAt(current));
      renderer.render(pav.scene, pav.camera);
    } else {
      const split = Math.round(width * sweep);
      renderer.setScissorTest(true);
      pav.apply(look, 1);
      renderer.setScissor(0, 0, split, height);
      renderer.setViewport(0, 0, width, height);
      renderer.render(pav.scene, pav.camera);
      pav.apply(look, 0);
      renderer.setScissor(split, 0, width - split, height);
      renderer.render(pav.scene, pav.camera);
      renderer.setScissorTest(false);
    }
    if (sweep !== lastSweep) {
      lastSweep = sweep;
      opts.onSweep?.(sweep);
    }
  }

  function frame(now: number) {
    raf = 0;
    if (disposed) return;
    // dt is capped generously so a slow GPU still converges in a few frames rather than crawling.
    const dt = last ? Math.min(0.2, (now - last) / 1000) : 1 / 60;
    last = now;
    current += (target - current) * (1 - Math.exp(-8 * dt));
    if (Math.abs(target - current) < 0.0002) current = target;
    let introRunning = false;
    if (introStart >= 0) {
      const t = Math.min(1, (now - introStart) / INTRO_MS);
      intro = 1 - Math.pow(1 - t, 2.2);
      introRunning = t < 1;
      if (!introRunning) introStart = -1;
    }
    draw();
    if (introRunning || current !== target) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => {
    if (!raf && !disposed) raf = requestAnimationFrame(frame);
  };

  const onLost = (e: Event) => {
    e.preventDefault();
    opts.onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  return {
    setProgress(p) {
      const next = Math.max(0, Math.min(1, p));
      if (next === target) return; // scrolled elsewhere on the page: nothing to draw
      target = next;
      kick();
    },
    playIntro(instant = false) {
      if (introStart >= 0 || intro >= 1) return;
      if (instant) intro = 1;
      else introStart = performance.now();
      kick();
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
      renderer.setSize(width, height, false);
      kick();
    },
    async warmup() {
      pav.setCamera(heroCamera(heroOrbitAt(0), width / height), width / height);
      // Compile both looks (stage and finished world) up front so the sweep never hitches.
      pav.apply({ lines: 1, lineOpacity: 1, solid: 1, materials: 1 }, 1);
      try {
        await renderer.compileAsync(pav.scene, pav.camera);
      } catch {
        renderer.compile(pav.scene, pav.camera);
      }
      pav.apply({ lines: 1, lineOpacity: 1, solid: 1, materials: 1 }, 0);
      try {
        await renderer.compileAsync(pav.scene, pav.camera);
      } catch {
        renderer.compile(pav.scene, pav.camera);
      }
      draw();
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      canvas.removeEventListener("webglcontextlost", onLost);
      pav.dispose();
      renderer.dispose();
    },
  };
}

/** Offline stills (scripts/landing/render-hero-stills.mjs): one renderer, many frames. */
export function createStillRenderer(
  canvas: HTMLCanvasElement,
): (p: number, world: 0 | 1, width: number, height: number, sweep?: number | null, cameraP?: number, shift?: boolean) => void {
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x0b0d10, 1);
  renderer.setPixelRatio(1);
  const pav = buildPavilion(renderer, { shadowSize: 4096, reflectionSize: 2048 });
  return (p, world, width, height, sweep = null, cameraP = p, shift = true) => {
    renderer.setSize(width, height, false);
    const cam = heroCamera(heroOrbitAt(cameraP), width / height);
    // Stills are rendered centred; the page applies the lens shift as a CSS translate (Hero.tsx).
    pav.setCamera(shift ? cam : { ...cam, shiftY: 0 }, width / height);
    const look = heroLookAt(p, 1);
    if (sweep === null) {
      pav.apply(look, world);
      renderer.render(pav.scene, pav.camera);
      return;
    }
    const split = Math.round(width * sweep);
    renderer.setScissorTest(true);
    pav.apply(look, 1);
    renderer.setScissor(0, 0, split, height);
    renderer.render(pav.scene, pav.camera);
    pav.apply(look, 0);
    renderer.setScissor(split, 0, width - split, height);
    renderer.render(pav.scene, pav.camera);
    renderer.setScissorTest(false);
  };
}
