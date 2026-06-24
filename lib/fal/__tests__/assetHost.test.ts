import { describe, it, expect, afterEach } from "vitest";
import { isFalAssetUrl, isPublicCdnHost } from "../assetHost";

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});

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

  it("accepts our own R2 public CDN host when configured (uploaded originals)", () => {
    process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com";
    expect(isFalAssetUrl("https://cdn.example.com/u/p/v.png")).toBe(true);
    // a lookalike host must NOT pass
    expect(isFalAssetUrl("https://cdn.example.com.evil.com/x")).toBe(false);
  });

  it("does not accept arbitrary hosts when the CDN base is unset", () => {
    delete process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;
    expect(isFalAssetUrl("https://cdn.example.com/u/p/v.png")).toBe(false);
  });
});

describe("isPublicCdnHost", () => {
  it("matches only the configured CDN hostname", () => {
    process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com";
    expect(isPublicCdnHost("cdn.example.com")).toBe(true);
    expect(isPublicCdnHost("CDN.EXAMPLE.COM")).toBe(true);
    expect(isPublicCdnHost("other.com")).toBe(false);
  });
  it("is false when unconfigured", () => {
    delete process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;
    expect(isPublicCdnHost("cdn.example.com")).toBe(false);
  });
});
