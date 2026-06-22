import { describe, it, expect } from "vitest";
import { composeInstruction } from "../orchestrator";

describe("composeInstruction (Geometry Lock)", () => {
  it("prepends a preserve-geometry directive for edits when locked (default)", () => {
    const out = composeInstruction("photoreal_edit", "swap the chair");
    expect(out).toMatch(/Preserve the existing building geometry/i);
    expect(out).toContain("Instruction: swap the chair");
  });

  it("prepends a reinterpret directive when the lock is off", () => {
    const out = composeInstruction("photoreal_edit", "swap the chair", false);
    expect(out).toMatch(/reinterpret the structure/i);
    expect(out).not.toMatch(/Preserve the existing building geometry/i);
    expect(out).toContain("Instruction: swap the chair");
  });

  it("applies a lineart-specific preamble for lineart renders", () => {
    const out = composeInstruction("lineart_render", "render it", true);
    expect(out).toMatch(/Architectural lineart-to-render/i);
    expect(out).toContain("User instruction: render it");
  });

  it("applies a massing-specific preamble for massing renders", () => {
    const out = composeInstruction("massing_render", "warm dusk materials", true);
    expect(out).toMatch(/Architectural massing-to-render/i);
    expect(out).toContain("User instruction: warm dusk materials");
  });

  it("passes text-to-image through untouched (nothing to preserve)", () => {
    expect(composeInstruction("text_to_image", "a glass tower", true)).toBe("a glass tower");
    expect(composeInstruction("text_to_image", "a glass tower", false)).toBe("a glass tower");
  });
});
