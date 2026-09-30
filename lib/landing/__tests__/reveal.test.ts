import { describe, it, expect } from "vitest";
import { PASSES, revealAt, revealPass } from "@/lib/landing/reveal";

describe("revealPass", () => {
  it("walks the passes from coarse to fine, then the finished image", () => {
    expect(revealPass(0)).toBe(PASSES[0]);
    expect(revealPass(0.5)).toBe(PASSES[4]);
    expect(revealPass(0.99)).toBe(PASSES[PASSES.length - 1]);
    expect(revealPass(1)).toBe(1);
  });

  // A negative reveal used to index PASSES[-1] → undefined → a NaN-sized canvas, and drawImage
  // threw "canvas element with a width or height of 0", taking the landing page down.
  it("never returns a missing pass for out-of-range input", () => {
    expect(revealPass(-0.02)).toBe(PASSES[0]);
    expect(revealPass(-5)).toBe(PASSES[0]);
    expect(revealPass(Number.NaN)).toBe(1);
    expect(revealPass(7)).toBe(1);
  });
});

describe("revealAt", () => {
  it("clamps a frame stamped before the animation started", () => {
    expect(revealAt(990, 1000, 650)).toBe(0);
    expect(revealAt(1325, 1000, 650)).toBe(0.5);
    expect(revealAt(5000, 1000, 650)).toBe(1);
    expect(revealAt(1000, 1000, 0)).toBe(1);
  });
});
