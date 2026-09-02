import { describe, it, expect } from "vitest";
import { qcPromptFor, parseAndScore } from "../grader";

describe("qcPromptFor", () => {
  it("scores against the description alone when there is no source image", () => {
    const p = qcPromptFor("text_to_image", false);
    expect(p).toContain("not applicable");
    expect(p).not.toContain("FIRST image is the source");
  });

  it("compares before and after when a source image is present", () => {
    expect(qcPromptFor("photoreal_edit", true)).toContain("FIRST image is the source");
  });

  it("asks a sketch to be respected, not reproduced", () => {
    const p = qcPromptFor("lineart_render", true);
    expect(p).toContain("sketch composition");
    expect(p).toContain("photoreal interpretation");
  });

  it("asks massing renders to preserve volumes, proportions and camera", () => {
    const p = qcPromptFor("massing_render", true);
    expect(p).toContain("massing volumes");
    expect(p).toContain("camera");
  });

  it("guards the building's identity on a photoreal edit", () => {
    expect(qcPromptFor("photoreal_edit", true)).toContain("identity preserved");
  });

  it("always demands bare JSON, so the parser has one shape to handle", () => {
    for (const [kind, hasSource] of [
      ["photoreal_edit", true], ["lineart_render", true],
      ["massing_render", true], ["text_to_image", false],
    ] as const) {
      expect(qcPromptFor(kind, hasSource), kind).toContain("Respond ONLY with this JSON");
    }
  });
});

describe("parseAndScore", () => {
  const good = '{"adherence":0.90,"consistency":0.85,"realism":0.80,"artifact_free":0.95,"format":1.00,"reasons":["ok","fine"]}';

  it("scores a well-formed response and marks a clear pass", () => {
    const r = parseAndScore(good, "photoreal_edit");
    expect(r.dimensions.adherence).toBe(0.9);
    expect(r.score).toBeGreaterThan(0.75);
    expect(r.pass).toBe(true);
    expect(r.reasons).toEqual(["ok", "fine"]);
  });

  it("tolerates a response wrapped in markdown fences", () => {
    const fenced = parseAndScore("```json\n" + good + "\n```", "photoreal_edit");
    expect(fenced.score).toBe(parseAndScore(good, "photoreal_edit").score);
  });

  it("fails closed on unparseable output rather than inventing a passing score", () => {
    const r = parseAndScore("the model rambled", "photoreal_edit");
    expect(r.pass).toBe(false);
    expect(r.score).toBeLessThan(0.75);
    expect(r.reasons).toEqual([]);
    // Not 0: parseDimensions defaults consistency to 1.0 ("N/A"), which a failed parse
    // inherits. Harmless — the adherence veto still sinks it — but it means score alone
    // can't distinguish "QC failed to parse" from "QC judged it bad".
    expect(r.dimensions).toEqual({ adherence: 0, consistency: 1, realism: 0, artifact_free: 0, format: 0 });
  });

  it("applies the mode's own weighting", () => {
    // text_to_image ignores consistency entirely; photoreal_edit weights it at 0.25.
    const lowConsistency = '{"adherence":1,"consistency":0,"realism":1,"artifact_free":1,"format":1}';
    expect(parseAndScore(lowConsistency, "text_to_image").score)
      .toBeGreaterThan(parseAndScore(lowConsistency, "photoreal_edit").score);
  });

  it("honours the consistency veto — a wrong building cannot pass on looks", () => {
    const prettyWrongBuilding = '{"adherence":1,"consistency":0.1,"realism":1,"artifact_free":1,"format":1}';
    expect(parseAndScore(prettyWrongBuilding, "photoreal_edit").pass).toBe(false);
  });
});
