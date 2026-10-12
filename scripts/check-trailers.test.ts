import { describe, expect, it } from "vitest";
import { findForbiddenTrailer } from "./check-trailers.mjs";

describe("findForbiddenTrailer", () => {
  it("allows a clean conventional commit", () => {
    expect(findForbiddenTrailer("fix: thing\n\nBody text.\n")).toBeNull();
  });
  it("rejects Co-Authored-By in any case", () => {
    expect(findForbiddenTrailer("feat: x\n\nCo-Authored-By: A <a@b.c>")).toMatch(/co-authored-by/i);
    expect(findForbiddenTrailer("feat: x\n\nco-authored-by: A <a@b.c>")).not.toBeNull();
    expect(findForbiddenTrailer("feat: x\n\nCO-AUTHORED-BY: A")).not.toBeNull();
  });
  it("rejects Claude-Session trailers", () => {
    expect(findForbiddenTrailer("chore: y\n\nclaude-session: https://x/abc")).not.toBeNull();
  });
  it("ignores git comment lines and mid-sentence mentions", () => {
    expect(findForbiddenTrailer("docs: z\n# Co-Authored-By: ignored")).toBeNull();
    expect(findForbiddenTrailer("docs: we ban the Co-Authored-By: trailer")).toBeNull();
  });
});
