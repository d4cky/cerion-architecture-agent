import { describe, it, expect, afterEach } from "vitest";
import { renderPath, thumbKeyFor, publicUrl, renderUrls, renderUrlsMap } from "../storage";

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
});

describe("renderPath / thumbKeyFor", () => {
  it("builds a UUID-pathed key and its thumbnail sibling", () => {
    expect(renderPath("u1", "p1", "v1")).toBe("u1/p1/v1.png");
    expect(thumbKeyFor("u1/p1/v1.png")).toBe("u1/p1/v1.thumb.jpg");
    expect(thumbKeyFor("u1/originals/abc.jpeg")).toBe("u1/originals/abc.thumb.jpg");
  });
});

describe("publicUrl", () => {
  it("joins the configured CDN base with the encoded key", () => {
    process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com/";
    expect(publicUrl("u1/p1/v1.png")).toBe("https://cdn.example.com/u1/p1/v1.png");
  });

  it("encodes unsafe characters per path segment but keeps slashes", () => {
    process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com";
    expect(publicUrl("u1/originals/a b+c.png")).toBe("https://cdn.example.com/u1/originals/a%20b%2Bc.png");
  });

  it("falls back to a root-relative path when the base is unset", () => {
    delete process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;
    expect(publicUrl("u1/p1/v1.png")).toBe("/u1/p1/v1.png");
  });

  it("returns empty string for an empty key", () => {
    expect(publicUrl("")).toBe("");
  });
});

describe("renderUrls / renderUrlsMap", () => {
  it("returns full + thumbnail URLs for a key", () => {
    process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com";
    expect(renderUrls("u1/p1/v1.png")).toEqual({
      url: "https://cdn.example.com/u1/p1/v1.png",
      thumbUrl: "https://cdn.example.com/u1/p1/v1.thumb.jpg",
    });
  });

  it("dedupes keys and skips falsy entries", () => {
    process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com";
    const m = renderUrlsMap(["u1/p1/v1.png", "u1/p1/v1.png", ""]);
    expect(m.size).toBe(1);
    expect(m.get("u1/p1/v1.png")?.thumbUrl).toContain("v1.thumb.jpg");
  });
});
