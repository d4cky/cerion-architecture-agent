import { describe, it, expect } from "vitest";
import { hashApiToken, generateApiToken, bearerFromHeader, API_TOKEN_PREFIX } from "../auth";

describe("hashApiToken", () => {
  it("is a stable 64-char sha256 hex digest", () => {
    const h = hashApiToken("cer_abc");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiToken("cer_abc")).toBe(h); // deterministic
    expect(hashApiToken("cer_abd")).not.toBe(h);
  });
});

describe("generateApiToken", () => {
  it("mints a prefixed token whose hash matches and whose prefix is a slice of it", () => {
    const { raw, hash, prefix } = generateApiToken();
    expect(raw.startsWith(API_TOKEN_PREFIX)).toBe(true);
    expect(hash).toBe(hashApiToken(raw));
    expect(raw.startsWith(prefix)).toBe(true);
    expect(prefix.length).toBe(12);
  });

  it("produces unique tokens", () => {
    expect(generateApiToken().raw).not.toBe(generateApiToken().raw);
  });
});

describe("bearerFromHeader", () => {
  it("extracts the token from a Bearer header (case-insensitive)", () => {
    expect(bearerFromHeader("Bearer cer_xyz")).toBe("cer_xyz");
    expect(bearerFromHeader("bearer   cer_xyz")).toBe("cer_xyz");
  });
  it("returns null for missing or malformed headers", () => {
    expect(bearerFromHeader(null)).toBeNull();
    expect(bearerFromHeader("Token cer_xyz")).toBeNull();
    expect(bearerFromHeader("")).toBeNull();
  });
});
