import { describe, it, expect } from "vitest";
import { shortModelName, resolutionLabel } from "../modelLabel";

describe("shortModelName", () => {
  it("maps fal endpoint ids to display names", () => {
    expect(shortModelName("fal-ai/bytedance/seedream/v4.5/edit")).toBe("Seedream 4.5");
    expect(shortModelName("fal-ai/nano-banana-pro/edit")).toBe("Nano Banana Pro");
    expect(shortModelName("fal-ai/nano-banana-pro")).toBe("Nano Banana Pro");
    expect(shortModelName("fal-ai/ideogram/v2")).toBe("Ideogram v2");
  });

  it("does not return bare path segments like edit", () => {
    expect(shortModelName("fal-ai/bytedance/seedream/v4.5/edit")).not.toBe("edit");
  });
});

describe("resolutionLabel", () => {
  it("labels draft and final consistently", () => {
    expect(resolutionLabel("draft")).toBe("Draft");
    expect(resolutionLabel("final")).toBe("Final render");
  });
});
