import { describe, it, expect } from "vitest";
import { BRIEF_CHIP_GROUPS, appendBriefPhrase } from "../briefChips";

describe("BRIEF_CHIP_GROUPS", () => {
  it("every group has a label and non-empty options", () => {
    for (const g of BRIEF_CHIP_GROUPS) {
      expect(g.label).toBeTruthy();
      expect(g.options.length).toBeGreaterThan(0);
    }
  });
});

describe("appendBriefPhrase", () => {
  it("uses the phrase alone when the prompt is empty", () => {
    expect(appendBriefPhrase("", "golden hour")).toBe("golden hour");
    expect(appendBriefPhrase("   ", "golden hour")).toBe("golden hour");
  });

  it("appends with a comma separator", () => {
    expect(appendBriefPhrase("modern loft", "exposed concrete")).toBe("modern loft, exposed concrete");
  });

  it("does not double a separator when the prompt already ends with punctuation", () => {
    expect(appendBriefPhrase("modern loft,", "exposed concrete")).toBe("modern loft, exposed concrete");
    expect(appendBriefPhrase("a tower.", "dusk")).toBe("a tower. dusk");
  });

  it("is idempotent (case-insensitive) — no duplicate phrases", () => {
    expect(appendBriefPhrase("Loft with Exposed Concrete", "exposed concrete")).toBe("Loft with Exposed Concrete");
  });
});
