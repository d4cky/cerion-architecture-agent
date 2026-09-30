import { describe, it, expect } from "vitest";
import { shortModelName, resolutionLabel } from "../modelLabel";

describe("shortModelName", () => {
  it("maps model keys to display names", () => {
    expect(shortModelName("seedream-4.5")).toBe("Seedream 4.5");
    expect(shortModelName("nano-banana-pro")).toBe("Nano Banana Pro");
    expect(shortModelName("nano-banana-pro")).toBe("Nano Banana Pro");
    expect(shortModelName("ideogram-v2")).toBe("Ideogram v2");
  });

  it("does not return bare path segments like edit", () => {
    expect(shortModelName("seedream-4.5")).not.toBe("edit");
  });
});

describe("resolutionLabel", () => {
  it("labels draft and final consistently", () => {
    expect(resolutionLabel("draft")).toBe("Draft");
    expect(resolutionLabel("final")).toBe("Final render");
  });
});
