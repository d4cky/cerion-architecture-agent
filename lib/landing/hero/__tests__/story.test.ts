import { describe, it, expect } from "vitest";
import {
  HERO_STAGES,
  HERO_STILLS,
  heroCamera,
  heroLookAt,
  heroOrbitAt,
  heroStageAt,
  stillTransform,
  sweepAt,
  worldAt,
  SWEEP_END,
  SWEEP_START,
} from "@/lib/landing/hero/story";

const sample = (n = 300) => Array.from({ length: n + 1 }, (_, i) => i / n);

describe("hero stages", () => {
  it("cover [0, 1] contiguously, sketch first, render last", () => {
    expect(HERO_STAGES[0].id).toBe("sketch");
    expect(HERO_STAGES.at(-1)!.id).toBe("render");
    for (let i = 1; i < HERO_STAGES.length; i++) expect(HERO_STAGES[i].start).toBe(HERO_STAGES[i - 1].end);
    expect(heroStageAt(0)).toBe(0);
    expect(heroStageAt(1)).toBe(HERO_STAGES.length - 1);
  });
});

describe("heroLookAt", () => {
  it("starts as pure linework and ends as a fully materialised model", () => {
    expect(heroLookAt(0)).toMatchObject({ lines: 1, lineOpacity: 1, solid: 0, materials: 0 });
    const end = heroLookAt(SWEEP_START);
    expect(end.solid).toBe(1);
    expect(end.materials).toBe(1);
  });

  it("draws the lines with the intro, independent of scroll", () => {
    expect(heroLookAt(0, 0).lines).toBe(0);
    expect(heroLookAt(0, 0.5).lines).toBe(0.5);
  });

  it("never runs a stage backwards as you scroll down", () => {
    let prev = heroLookAt(0);
    for (const p of sample()) {
      const l = heroLookAt(p);
      expect(l.solid).toBeGreaterThanOrEqual(prev.solid);
      expect(l.materials).toBeGreaterThanOrEqual(prev.materials);
      expect(l.lineOpacity).toBeLessThanOrEqual(prev.lineOpacity);
      prev = l;
    }
  });

  it("finishes massing before materials start", () => {
    expect(heroLookAt(0.38).solid).toBe(1);
    expect(heroLookAt(0.38).materials).toBe(0);
  });
});

describe("the render sweep", () => {
  it("only runs between SWEEP_START and SWEEP_END, left to right", () => {
    expect(sweepAt(SWEEP_START - 0.01)).toBeNull();
    expect(sweepAt(SWEEP_END + 0.01)).toBeNull();
    let prev = -1;
    for (const p of sample()) {
      const s = sweepAt(p);
      if (s === null) continue;
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
  });

  it("hands over to the finished world exactly when it ends", () => {
    expect(worldAt(SWEEP_END - 0.001)).toBe(0);
    expect(worldAt(SWEEP_END)).toBe(1);
  });
});

describe("camera", () => {
  it("orbits smoothly and keeps the building centred", () => {
    for (const p of sample()) {
      const c = heroCamera(heroOrbitAt(p), 16 / 9);
      expect(c.target).toEqual([-1.5, 3.2, 3]);
      expect(c.position.every(Number.isFinite)).toBe(true);
      expect(c.position[1]).toBeGreaterThan(0); // never below the ground
    }
  });

  it("backs off on narrow frames", () => {
    const wide = heroCamera(heroOrbitAt(0), 16 / 9).position;
    const tall = heroCamera(heroOrbitAt(0), 0.6).position;
    expect(Math.hypot(...tall)).toBeGreaterThan(Math.hypot(...wide));
  });
});

describe("stills", () => {
  it("one per stage, the last is the finished render", () => {
    expect(HERO_STILLS.map((s) => s.id)).toEqual(HERO_STAGES.map((s) => s.id));
    expect(HERO_STILLS.at(-1)!.world).toBe(1);
  });
});

describe("stillTransform", () => {
  it("gives the opening still the live camera's lens shift, then releases it and dollies in", () => {
    expect(stillTransform(0)).toEqual({ translateY: heroOrbitAt(0).shift, scale: 1 });
    const end = stillTransform(1);
    expect(end.translateY).toBe(0);
    expect(end.scale).toBeGreaterThan(1);
    let prev = 0;
    for (const p of sample()) {
      const { scale } = stillTransform(p);
      expect(scale).toBeGreaterThanOrEqual(prev);
      prev = scale;
    }
  });
});
