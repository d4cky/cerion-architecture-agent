import { describe, it, expect } from "vitest";
import { buildTitlePrompt, parseGeneratedTitle } from "@/lib/title/generate";

describe("parseGeneratedTitle", () => {
  it("strips quotes and trailing period", () => {
    expect(parseGeneratedTitle('"Glass Tower Dusk".')).toBe("Glass Tower Dusk");
    expect(parseGeneratedTitle("'Marble Kitchen'")).toBe("Marble Kitchen");
  });

  it("returns null for empty output", () => {
    expect(parseGeneratedTitle("   ")).toBeNull();
  });

  it("caps length at 80 chars", () => {
    const long = "A".repeat(100);
    expect(parseGeneratedTitle(long)?.length).toBe(80);
  });
});

describe("buildTitlePrompt", () => {
  it("includes the instruction text", () => {
    expect(buildTitlePrompt("warm oak floors and soft daylight")).toContain("warm oak floors");
  });
});
