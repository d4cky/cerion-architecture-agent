import { describe, it, expect } from "vitest";
import { parseGoldenSet, GOLDEN_MIN_PER_WORKFLOW, coverageReport } from "../golden";

const validCase = {
  id: "sketch-terrace-01",
  workflow: "lineart_render",
  instruction: "Render this elevation in warm afternoon light, brick and glass.",
  sourceImageUrl: "https://example.com/sketch.png",
};

describe("parseGoldenSet", () => {
  it("accepts a well-formed case", () => {
    expect(parseGoldenSet([validCase])).toHaveLength(1);
  });

  it("rejects a case with no instruction — there would be nothing to score against", () => {
    expect(() => parseGoldenSet([{ ...validCase, instruction: "" }])).toThrow();
  });

  it("rejects an unknown workflow", () => {
    expect(() => parseGoldenSet([{ ...validCase, workflow: "not_a_workflow" }])).toThrow();
  });

  it("requires a source image for every workflow that edits one", () => {
    for (const workflow of ["lineart_render", "massing_render", "photoreal_edit"]) {
      expect(() => parseGoldenSet([{ ...validCase, workflow, sourceImageUrl: undefined }]), workflow).toThrow();
    }
  });

  it("allows text_to_image to have no source image", () => {
    const t2i = { id: "concept-01", workflow: "text_to_image", instruction: "A civic library, brick." };
    expect(parseGoldenSet([t2i])).toHaveLength(1);
  });

  it("rejects duplicate ids, which would collide in the scorecard", () => {
    expect(() => parseGoldenSet([validCase, { ...validCase }])).toThrow(/duplicate/i);
  });

  it("rejects an empty set", () => {
    expect(() => parseGoldenSet([])).toThrow();
  });
});

describe("coverageReport", () => {
  const cases = [
    { ...validCase, id: "a" },
    { ...validCase, id: "b" },
    { id: "c", workflow: "text_to_image", instruction: "x" },
  ];

  it("counts cases per workflow", () => {
    const r = coverageReport(parseGoldenSet(cases));
    expect(r.byWorkflow.lineart_render).toBe(2);
    expect(r.byWorkflow.text_to_image).toBe(1);
  });

  it("flags workflows below the minimum, so a thin set can't masquerade as evidence", () => {
    const r = coverageReport(parseGoldenSet(cases));
    expect(r.underCovered).toContain("photoreal_edit");
    expect(r.underCovered).toContain("massing_render");
    expect(GOLDEN_MIN_PER_WORKFLOW).toBeGreaterThan(0);
  });
});
