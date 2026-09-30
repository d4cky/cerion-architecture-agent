import { describe, expect, it } from "vitest";
import { safeUpscaleFactor } from "../providers/catalog";
import { parseImageSize } from "../imageSize";

const MAX_MP = 32 * 1024 * 1024;

describe("safeUpscaleFactor", () => {
  it("keeps the default 2x for small images", () => {
    expect(safeUpscaleFactor({ w: 1024, h: 1024 })).toBe(2);
  });

  it("caps the factor so a large render stays under 32 MP (the reported bug)", () => {
    const size = { w: 4096, h: 2304 }; // 2x -> 36 MP, which 422'd before
    const factor = safeUpscaleFactor(size);
    expect(factor).toBeLessThan(2);
    expect(size.w * factor * (size.h * factor)).toBeLessThanOrEqual(MAX_MP);
  });

  it("never goes below 1x and falls back to 2x without dimensions", () => {
    expect(safeUpscaleFactor({ w: 8000, h: 8000 })).toBe(1);
    expect(safeUpscaleFactor(null)).toBe(2);
  });
});

describe("parseImageSize", () => {
  it("reads PNG dimensions from the IHDR header", () => {
    const buf = Buffer.alloc(24);
    buf.writeUInt32BE(0x89504e47, 0); // PNG signature start
    buf.writeUInt32BE(4096, 16);
    buf.writeUInt32BE(2304, 20);
    expect(parseImageSize(buf)).toEqual({ w: 4096, h: 2304 });
  });

  it("returns null for unrecognised data", () => {
    expect(parseImageSize(Buffer.alloc(24))).toBeNull();
  });
});
