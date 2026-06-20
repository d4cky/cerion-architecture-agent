import { describe, it, expect } from "vitest";
import { isFalAssetUrl } from "../assetHost";

describe("isFalAssetUrl (SSRF guard)", () => {
  it("accepts https fal asset hosts", () => {
    expect(isFalAssetUrl("https://v3.fal.media/files/abc.png")).toBe(true);
    expect(isFalAssetUrl("https://fal.media/x.png")).toBe(true);
    expect(isFalAssetUrl("https://queue.fal.run/result/x")).toBe(true);
    expect(isFalAssetUrl("https://fal.ai/x")).toBe(true);
  });

  it("rejects non-fal and internal hosts", () => {
    expect(isFalAssetUrl("https://evil.com/x.png")).toBe(false);
    expect(isFalAssetUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isFalAssetUrl("https://notfal.media.evil.com/x")).toBe(false);
    expect(isFalAssetUrl("https://fal.media.evil.com/x")).toBe(false);
  });

  it("rejects non-https and malformed", () => {
    expect(isFalAssetUrl("http://fal.media/x.png")).toBe(false);
    expect(isFalAssetUrl("ftp://fal.media/x")).toBe(false);
    expect(isFalAssetUrl("not a url")).toBe(false);
    expect(isFalAssetUrl("")).toBe(false);
  });
});
