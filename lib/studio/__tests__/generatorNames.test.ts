import { describe, it, expect } from "vitest";
import { nextGeneratorName } from "../generatorNames";

describe("nextGeneratorName", () => {
  it("picks the lowest unused Generator N", () => {
    expect(nextGeneratorName(["Generator 1", "Generator 2"])).toBe("Generator 3");
  });

  it("fills gaps when a generator was removed", () => {
    expect(nextGeneratorName(["Generator 1", "Generator 3"])).toBe("Generator 2");
  });

  it("ignores legacy copy names", () => {
    expect(nextGeneratorName(["Generator 2 copy copy"])).toBe("Generator 1");
  });
});
