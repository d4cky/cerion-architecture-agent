import { describe, it, expect } from "vitest";
import {
  buildEnhancePrompt,
  parseEnhancedPrompt,
  fallbackEnhance,
  MAX_ENHANCED_LEN,
  type EnhanceInput,
} from "../enhance";
import type { KbEntry } from "../knowledgeBase";

function entry(term: string, prompt: string): KbEntry {
  return { term, prompt, keywords: [term], category: "material" };
}

const baseInput = (over: Partial<EnhanceInput> = {}): EnhanceInput => ({
  instruction: "make the lobby warmer",
  inputKind: "photoreal_edit",
  geometryLock: true,
  ...over,
});

describe("buildEnhancePrompt", () => {
  it("includes the user instruction", () => {
    expect(buildEnhancePrompt(baseInput(), [])).toContain("make the lobby warmer");
  });

  it("states geometry is locked when geometryLock is true", () => {
    const p = buildEnhancePrompt(baseInput({ geometryLock: true }), []);
    expect(p).toMatch(/LOCKED/);
    expect(p).not.toMatch(/enrich composition.*freely/i);
  });

  it("allows free reinterpretation when geometryLock is false", () => {
    const p = buildEnhancePrompt(baseInput({ geometryLock: false }), []);
    expect(p).toMatch(/freely/);
  });

  it("weaves in KB vocabulary only when provided", () => {
    const withKb = buildEnhancePrompt(baseInput(), [entry("timber", "warm natural timber")]);
    expect(withKb).toContain("warm natural timber");
    expect(withKb).toMatch(/vocabulary/i);
    expect(buildEnhancePrompt(baseInput(), [])).not.toMatch(/vocabulary/i);
  });

  it("includes brief tags when present", () => {
    const p = buildEnhancePrompt(baseInput({ brief: ["soft light", "oak floor"] }), []);
    expect(p).toContain("soft light");
    expect(p).toContain("oak floor");
  });
});

describe("parseEnhancedPrompt", () => {
  const ORIGINAL = "make the lobby warmer";

  it("passes clean text through unchanged", () => {
    expect(parseEnhancedPrompt("A warm sunlit lobby", ORIGINAL)).toBe("A warm sunlit lobby");
  });

  it("strips Markdown code fences", () => {
    expect(parseEnhancedPrompt("```\nA warm lobby\n```", ORIGINAL)).toBe("A warm lobby");
    expect(parseEnhancedPrompt("```text\nA warm lobby```", ORIGINAL)).toBe("A warm lobby");
  });

  it("strips leading labels", () => {
    expect(parseEnhancedPrompt("Enhanced prompt: A warm lobby", ORIGINAL)).toBe("A warm lobby");
    expect(parseEnhancedPrompt("Prompt: A warm lobby", ORIGINAL)).toBe("A warm lobby");
    expect(parseEnhancedPrompt("Here is the prompt: A warm lobby", ORIGINAL)).toBe("A warm lobby");
    expect(parseEnhancedPrompt("Here's your prompt: A warm lobby", ORIGINAL)).toBe("A warm lobby");
  });

  it("strips straight and smart surrounding quotes", () => {
    expect(parseEnhancedPrompt('"A warm lobby"', ORIGINAL)).toBe("A warm lobby");
    expect(parseEnhancedPrompt("'A warm lobby'", ORIGINAL)).toBe("A warm lobby");
    expect(parseEnhancedPrompt("“A warm lobby”", ORIGINAL)).toBe("A warm lobby");
  });

  it("collapses internal whitespace and newlines", () => {
    expect(parseEnhancedPrompt("A   warm\n\n  lobby", ORIGINAL)).toBe("A warm lobby");
  });

  it("handles fence + label together", () => {
    expect(parseEnhancedPrompt("```\nEnhanced prompt: A warm lobby\n```", ORIGINAL)).toBe("A warm lobby");
  });

  it("falls back to the original on empty / whitespace output", () => {
    expect(parseEnhancedPrompt("", ORIGINAL)).toBe(ORIGINAL);
    expect(parseEnhancedPrompt("   \n  ", ORIGINAL)).toBe(ORIGINAL);
    expect(parseEnhancedPrompt("```\n\n```", ORIGINAL)).toBe(ORIGINAL);
  });

  it("caps overly long output at MAX_ENHANCED_LEN", () => {
    const out = parseEnhancedPrompt("x".repeat(MAX_ENHANCED_LEN + 500), ORIGINAL);
    expect(out.length).toBe(MAX_ENHANCED_LEN);
  });
});

describe("fallbackEnhance", () => {
  it("appends KB phrases not already present", () => {
    const out = fallbackEnhance(baseInput(), [entry("timber", "warm natural timber"), entry("glass", "clear glazing")]);
    expect(out).toBe("make the lobby warmer, warm natural timber, clear glazing");
  });

  it("skips phrases already in the instruction (case-insensitive)", () => {
    const out = fallbackEnhance(
      baseInput({ instruction: "add WARM NATURAL TIMBER beams" }),
      [entry("timber", "warm natural timber"), entry("glass", "clear glazing")],
    );
    expect(out).toBe("add WARM NATURAL TIMBER beams, clear glazing");
  });

  it("dedupes identical phrases across entries", () => {
    const out = fallbackEnhance(baseInput(), [entry("a", "soft light"), entry("b", "soft light")]);
    expect(out).toBe("make the lobby warmer, soft light");
  });

  it("uses default boosters when no KB matched", () => {
    const out = fallbackEnhance(baseInput(), []);
    expect(out).toContain("photorealistic architectural rendering");
  });

  it("uses a space separator when the base already ends with punctuation", () => {
    const out = fallbackEnhance(baseInput({ instruction: "warm lobby," }), [entry("g", "clear glazing")]);
    expect(out).toBe("warm lobby, clear glazing");
  });

  it("returns the base unchanged when every phrase is already present", () => {
    const out = fallbackEnhance(baseInput({ instruction: "a scene with clear glazing" }), [entry("g", "clear glazing")]);
    expect(out).toBe("a scene with clear glazing");
  });

  it("handles an empty base by joining phrases", () => {
    const out = fallbackEnhance(baseInput({ instruction: "" }), [entry("g", "clear glazing")]);
    expect(out).toBe("clear glazing");
  });

  it("caps length", () => {
    const long = entry("x", "y".repeat(MAX_ENHANCED_LEN + 100));
    const out = fallbackEnhance(baseInput(), [long]);
    expect(out.length).toBeLessThanOrEqual(MAX_ENHANCED_LEN);
  });
});
