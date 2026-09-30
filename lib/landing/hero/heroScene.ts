// The hero's live WebGL scene: drives the pavilion (./pavilion.ts) from scroll progress using the
// pure story (./story.ts). Desktop only; phones, tablets and reduced motion get pre-rendered stills
// made by the same `createFrameRenderer` (scripts/landing/render-hero-stills.mjs).
//
// Render on demand: frames are drawn when progress changes or during the line draw-on intro, and
// the loop sleeps otherwise.
//
// The finished render goes through a photographic pipeline — ambient occlusion, bloom on the lit
// glass, then tone mapping and a lens pass (vignette, grain, a touch of chromatic aberration). The
// model on the dark stage is drawn plainly, as a studio model shot. During the render sweep the
// finished frame is drawn in full and the model is drawn over the part right of the sweep line.
import { HalfFloatType, Vector2, WebGLRenderTarget, WebGLRenderer } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { buildPavilion, type CameraSpec, type Pavilion, type PavilionMood } from "./pavilion";
import { paintPavilionMaps } from "./textures";
import { heroCamera, heroLookAt, heroOrbitAt, sweepAt, worldAt, type HeroLook } from "./story";

export interface HeroScene {
  setProgress(p: number): void;
  /** Start the line draw-on (after the loader); `instant` shows the finished drawing. */
  playIntro(instant?: boolean): void;
  resize(width: number, height: number): void;
  /** Compile shaders + first frame; resolves when the canvas can be shown. */
  warmup(): Promise<void>;
  dispose(): void;
}

// Applied after tone mapping, in display space.
const LensShader = {
  name: "CerionLens",
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new Vector2(1, 1) },
    uGrain: { value: 0.028 },
    uVignette: { value: 0.38 },
    uAberration: { value: 0.006 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uGrain; uniform float uVignette; uniform float uAberration;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * uAberration;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - uVignette * smoothstep(0.08, 0.55, r2);
      col += (hash(floor(vUv * uRes)) - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/** Draws one frame of the hero at a given look — shared by the live scene and the offline stills. */
export interface FrameRenderer {
  pavilion: Pavilion;
  setSize(width: number, height: number, pixelRatio: number): void;
  /** 0 = full (AO at full samples), 1 = lighter AO, 2 = no AO. Bloom and the lens stay on. */
  setQuality(tier: 0 | 1 | 2): void;
  /** `sweep` = the render line's position (0..1 of the width), or null for a single world. */
  render(look: HeroLook, world: 0 | 1, sweep: number | null): void;
  dispose(): void;
}

export async function createFrameRenderer(
  renderer: WebGLRenderer,
  opts: { shadowSize: number; reflectionSize: number; aoSamples: number },
): Promise<FrameRenderer> {
  const pav = buildPavilion(renderer, await paintPavilionMaps(), { shadowSize: opts.shadowSize, reflectionSize: opts.reflectionSize });
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(pav.scene, pav.camera));
  const ao = new GTAOPass(pav.aoScene, pav.camera, 1, 1);
  ao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.5, scale: 1.1, samples: opts.aoSamples });
  ao.blendIntensity = 0.85;
  composer.addPass(ao);
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.55, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const lens = new ShaderPass(LensShader);
  composer.addPass(lens);

  let width = 1;
  let height = 1;

  return {
    pavilion: pav,
    setQuality(tier) {
      ao.enabled = tier < 2;
      if (tier === 1) ao.updateGtaoMaterial({ samples: Math.min(8, opts.aoSamples) });
    },
    setSize(w, h, dpr) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      (lens.uniforms.uRes.value as Vector2).set(width * dpr, height * dpr);
    },
    render(look, world, sweep) {
      if (sweep === null && world === 0) {
        pav.apply(look, 0);
        renderer.render(pav.scene, pav.camera);
        return;
      }
      pav.apply(look, 1);
      composer.render();
      if (sweep === null) return;
      // The model on the stage, right of the sweep line, over the finished frame.
      const split = Math.round(width * sweep);
      pav.apply(look, 0);
      renderer.setScissorTest(true);
      renderer.setScissor(split, 0, width - split, height);
      renderer.setViewport(0, 0, width, height);
      renderer.render(pav.scene, pav.camera);
      renderer.setScissorTest(false);
    },
    dispose() {
      composer.dispose();
      ao.dispose();
      bloom.dispose();
      target.dispose();
      pav.dispose();
    },
  };
}

export function createHeroScene(
  canvas: HTMLCanvasElement,
  opts: { onSweep?: (x: number | null) => void; onContextLost?: () => void } = {},
): HeroScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setClearColor(0x0b0d10, 1);
  // Built in warmup(): the textures are painted a few at a time (see paintPavilionMaps).
  let frames: FrameRenderer | null = null;
  // Adaptive quality: if the frames we actually get while animating are slow, step down — lighter
  // AO at 1× pixels, then no AO. Never steps back up within a visit (no oscillation).
  let tier: 0 | 1 | 2 = 0;
  let slowFrames = 0;
  let sampled = 0;
  const dpr = () => (tier === 0 ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
  const degrade = () => {
    if (tier === 2 || !frames) return;
    tier = (tier + 1) as 1 | 2;
    frames.setQuality(tier);
    frames.setSize(width, height, dpr());
    slowFrames = sampled = 0;
  };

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
    if (!frames) return;
    const sweep = sweepAt(current);
    frames.pavilion.setCamera(heroCamera(heroOrbitAt(current), width / height), width / height);
    frames.render(heroLookAt(current, intro), worldAt(current), sweep);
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
    if (last) {
      // Sustained frames slower than ~30 fps while the scene is animating → lower the quality.
      sampled += 1;
      if (dt > 1 / 30) slowFrames += 1;
      if (sampled >= 24) {
        if (slowFrames > sampled * 0.5) degrade();
        slowFrames = sampled = 0;
      }
    }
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
      // The finished render runs AO + bloom at full resolution; 1.5× keeps it sharp without
      // tripling the fill cost on 2×–3× screens.
      frames?.setSize(width, height, dpr());
      kick();
    },
    async warmup() {
      frames = await createFrameRenderer(renderer, { shadowSize: 2048, reflectionSize: 1024, aoSamples: 12 });
      if (disposed) {
        frames.dispose();
        return;
      }
      const pav = frames.pavilion;
      frames.setSize(width, height, dpr());
      pav.setCamera(heroCamera(heroOrbitAt(0), width / height), width / height);
      // Compile every look up front — the stage (clay and finished materials) and the finished
      // world through the post pipeline — so neither the scroll nor the sweep ever hitches.
      const looks: [HeroLook, 0 | 1][] = [
        [{ lines: 1, lineOpacity: 1, solid: 1, materials: 0 }, 0],
        [{ lines: 1, lineOpacity: 1, solid: 1, materials: 1 }, 0],
        [{ lines: 1, lineOpacity: 1, solid: 1, materials: 1 }, 1],
      ];
      for (const [look, world] of looks) {
        pav.apply(look, world);
        try {
          await renderer.compileAsync(pav.scene, pav.camera);
        } catch {
          renderer.compile(pav.scene, pav.camera);
        }
      }
      if (disposed) return;
      frames.render(looks[2][0], 1, null); // the post passes compile on first use
      draw();
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      canvas.removeEventListener("webglcontextlost", onLost);
      frames?.dispose();
      renderer.dispose();
    },
  };
}

/** Offline stills (scripts/landing/render-hero-stills.mjs): one renderer, many frames. */
export async function createStillRenderer(
  canvas: HTMLCanvasElement,
): Promise<
  (
    p: number,
    world: 0 | 1,
    width: number,
    height: number,
    sweep?: number | null,
    cameraP?: number,
    shift?: boolean,
    camera?: CameraSpec,
    mood?: PavilionMood,
    cladding?: string | null,
  ) => void
> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x0b0d10, 1);
  const frames = await createFrameRenderer(renderer, { shadowSize: 4096, reflectionSize: 2048, aoSamples: 16 });
  return (p, world, width, height, sweep = null, cameraP = p, shift = true, camera, mood = "dusk", cladding = null) => {
    frames.setSize(width, height, 1);
    frames.pavilion.setMood(mood);
    frames.pavilion.setCladding(cladding);
    // `camera` overrides the story's camera — the stills tool's close-up mode, for detail work.
    const cam = camera ?? heroCamera(heroOrbitAt(cameraP), width / height);
    // Stills are rendered centred; the page applies the lens shift as a CSS translate (Hero.tsx).
    frames.pavilion.setCamera(shift ? cam : { ...cam, shiftY: 0 }, width / height);
    frames.render(heroLookAt(p, 1), sweep === null ? world : 1, sweep);
  };
}
