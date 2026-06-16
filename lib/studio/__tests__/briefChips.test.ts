import { describe, it, expect } from "vitest";
import {
  BRIEF_CHIP_GROUPS,
  toggleBriefPhrase,
  addBriefKeyword,
  mergeBrief,
  composeBrief,
} from "../briefChips";

describe("BRIEF_CHIP_GROUPS", () => {
  it("every group has a label and non-empty options", () => {
    for (const g of BRIEF_CHIP_GROUPS) {
      expect(g.label).toBeTruthy();
      expect(g.options.length).toBeGreaterThan(0);
    }
  });
});

describe("toggleBriefPhrase", () => {
  it("adds a phrase that isn't selected", () => {
    expect(toggleBriefPhrase(["golden hour"], "dusk")).toEqual(["golden hour", "dusk"]);
  });
  it("removes a phrase that is selected (case-insensitive)", () => {
    expect(toggleBriefPhrase(["Golden Hour", "dusk"], "golden hour")).toEqual(["dusk"]);
  });
  it("ignores blanks", () => {
    expect(toggleBriefPhrase(["dusk"], "  ")).toEqual(["dusk"]);
  });
});

describe("addBriefKeyword", () => {
  it("adds a trimmed keyword", () => {
    expect(addBriefKeyword(["dusk"], "  oak floors ")).toEqual(["dusk", "oak floors"]);
  });
  it("does not duplicate (case-insensitive)", () => {
    expect(addBriefKeyword(["Oak Floors"], "oak floors")).toEqual(["Oak Floors"]);
  });
});

describe("mergeBrief", () => {
  it("unions two briefs without duplicates", () => {
    expect(mergeBrief(["dusk"], ["dusk", "concrete"])).toEqual(["dusk", "concrete"]);
  });
});

describe("composeBrief", () => {
  it("returns the prompt alone when no brief", () => {
    expect(composeBrief("modern loft", [])).toBe("modern loft");
  });
  it("joins prompt + brief tags with a comma", () => {
    expect(composeBrief("modern loft", ["exposed concrete", "dusk"])).toBe("modern loft, exposed concrete, dusk");
  });
  it("avoids a double separator when the prompt ends with punctuation", () => {
    expect(composeBrief("a tower,", ["dusk"])).toBe("a tower, dusk");
  });
  it("returns just the tags when prompt is empty", () => {
    expect(composeBrief("  ", ["dusk", "concrete"])).toBe("dusk, concrete");
  });
});
