import { describe, it, expect } from "vitest";
import {
  friendlyAuthError,
  isValidEmail,
  passwordProblem,
  passwordStrength,
  safeNextPath,
} from "@/lib/auth/flow";

describe("safeNextPath", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeNextPath("/projects/abc?tab=history#v3")).toBe("/projects/abc?tab=history#v3");
  });

  it("falls back for missing or non-path values", () => {
    expect(safeNextPath(null)).toBe("/dashboard");
    expect(safeNextPath("")).toBe("/dashboard");
    expect(safeNextPath("dashboard")).toBe("/dashboard");
    expect(safeNextPath("https://evil.com")).toBe("/dashboard");
    expect(safeNextPath("javascript:alert(1)")).toBe("/dashboard");
  });

  it("refuses protocol-relative open redirects that pass a naive startsWith('/')", () => {
    expect(safeNextPath("//evil.com")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(safeNextPath("//evil.com/%2F..")).toBe("/dashboard");
  });

  it("refuses control characters", () => {
    expect(safeNextPath("/dashboard\r\nSet-Cookie: x=1")).toBe("/dashboard");
  });

  it("never sends the user back to an auth page or an API route", () => {
    expect(safeNextPath("/login")).toBe("/dashboard");
    expect(safeNextPath("/signup?x=1")).toBe("/dashboard");
    expect(safeNextPath("/auth/callback?code=1")).toBe("/dashboard");
    expect(safeNextPath("/api/spend")).toBe("/dashboard");
  });

  it("uses the caller's fallback", () => {
    expect(safeNextPath("//x", "/account")).toBe("/account");
  });
});

describe("isValidEmail", () => {
  it("accepts ordinary addresses, trimming and case-folding", () => {
    expect(isValidEmail("  Ana@Studio.co ")).toBe(true);
  });
  it("rejects malformed ones", () => {
    for (const bad of ["", "ana", "ana@", "@studio.com", "ana@studio", "a b@studio.com"]) expect(isValidEmail(bad)).toBe(false);
  });
});

describe("passwords", () => {
  it("grades strength", () => {
    expect(passwordStrength("short")).toBe("too_short");
    expect(passwordStrength("aaaaaaaaaa")).toBe("weak");
    expect(passwordStrength("abcdefgh")).toBe("weak");
    expect(passwordStrength("abcdefg1")).toBe("fair");
    expect(passwordStrength("Timber-Facade-2026")).toBe("strong");
  });

  it("explains the first problem", () => {
    expect(passwordProblem("short")).toMatch(/at least 8/);
    expect(passwordProblem("aaaaaaaaaaaa")).toMatch(/easy to guess/);
    expect(passwordProblem("ana.lopez99!", "ana.lopez@studio.com")).toMatch(/email name/);
    expect(passwordProblem("x".repeat(40) + "1".repeat(40))).toMatch(/at most 72/);
    expect(passwordProblem("concrete-and-oak-7")).toBeNull();
  });
});

describe("friendlyAuthError", () => {
  it("maps Supabase messages to actionable copy", () => {
    expect(friendlyAuthError("Invalid login credentials", "signin")).toMatch(/don't match/);
    expect(friendlyAuthError("Email not confirmed", "signin")).toMatch(/Confirm your email/);
    expect(friendlyAuthError("User already registered", "signup")).toMatch(/already exists/);
    expect(friendlyAuthError("Signups not allowed for this instance", "signup")).toMatch(/paused/);
    expect(friendlyAuthError("email rate limit exceeded", "signup")).toMatch(/Wait a minute/);
    expect(friendlyAuthError("For security purposes, you can only request this after 42 seconds.", "resend")).toMatch(/42 seconds/);
    expect(friendlyAuthError("captcha protection: request disallowed", "signin")).toMatch(/bot check/);
    expect(friendlyAuthError("Invalid TOTP code entered", "mfa")).toMatch(/30 seconds/);
    expect(friendlyAuthError("TypeError: Failed to fetch", "signin")).toMatch(/connection/);
  });

  it("passes unknown messages through instead of hiding them", () => {
    expect(friendlyAuthError("Database error saving new user", "signup")).toBe("Database error saving new user");
  });
});
