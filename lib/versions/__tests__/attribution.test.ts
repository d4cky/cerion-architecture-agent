import { describe, it, expect } from "vitest";
import { versionAuthor, authoredByYou } from "@/lib/versions/attribution";
import { userColor } from "@/lib/presence/userColor";

describe("versionAuthor", () => {
  it("returns null when the version has no author (pre-attribution rows)", () => {
    expect(versionAuthor({})).toBeNull();
    expect(versionAuthor({ author_email: null })).toBeNull();
    expect(versionAuthor({ author_email: "   " })).toBeNull();
  });

  it("derives name, initials and a stable color from the email", () => {
    const a = versionAuthor({ author_email: "alice.smith@studio.com" });
    expect(a).toEqual({
      email: "alice.smith@studio.com",
      name: "alice.smith",
      initials: "AS",
      color: userColor("alice.smith@studio.com"),
    });
  });

  it("handles a single-token local part", () => {
    expect(versionAuthor({ author_email: "bob@x.com" })?.initials).toBe("B");
  });
});

describe("authoredByYou", () => {
  it("matches the signed-in user case-insensitively", () => {
    expect(authoredByYou({ author_email: "Alice@X.com" }, "alice@x.com")).toBe(true);
  });
  it("is false for a different author or missing data", () => {
    expect(authoredByYou({ author_email: "alice@x.com" }, "bob@x.com")).toBe(false);
    expect(authoredByYou({ author_email: null }, "bob@x.com")).toBe(false);
    expect(authoredByYou({ author_email: "alice@x.com" }, null)).toBe(false);
  });
});
