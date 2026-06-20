import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanEnvValue, resolveGeminiAuth, geminiClientOptions } from "../auth";

const KEYS = [
  "GOOGLE_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_ACCESS_TOKEN",
  "GOOGLE_GENAI_ACCESS_TOKEN",
  "GEMINI_USE_ENTERPRISE",
  "GOOGLE_GENAI_USE_ENTERPRISE",
  "GOOGLE_CLOUD_PROJECT",
  "GOOGLE_CLOUD_LOCATION",
] as const;

describe("cleanEnvValue", () => {
  it("returns undefined for empty/undefined", () => {
    expect(cleanEnvValue(undefined)).toBeUndefined();
    expect(cleanEnvValue("")).toBeUndefined();
  });
  it("strips trailing inline comments, backslashes and whitespace", () => {
    expect(cleanEnvValue("abc   # a comment")).toBe("abc");
    expect(cleanEnvValue("abc\\\\")).toBe("abc");
    expect(cleanEnvValue("  abc  ")).toBe("abc");
  });
  it("leaves a clean value untouched", () => {
    expect(cleanEnvValue("AIzaXYZ")).toBe("AIzaXYZ");
  });
});

describe("resolveGeminiAuth", () => {
  let snapshot: Record<string, string | undefined>;
  beforeEach(() => {
    snapshot = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
    for (const k of KEYS) delete process.env[k];
  });
  afterEach(() => {
    for (const k of KEYS) {
      if (snapshot[k] === undefined) delete process.env[k];
      else process.env[k] = snapshot[k];
    }
  });

  it("is unavailable when nothing is configured", () => {
    expect(resolveGeminiAuth()).toEqual({ mode: "unavailable" });
  });

  it("uses an API key when present", () => {
    process.env.GEMINI_API_KEY = "k1";
    expect(resolveGeminiAuth()).toEqual({ mode: "apiKey", apiKey: "k1" });
  });

  it("prefers GOOGLE_API_KEY over GEMINI_API_KEY", () => {
    process.env.GOOGLE_API_KEY = "dev";
    process.env.GEMINI_API_KEY = "other";
    expect(resolveGeminiAuth()).toEqual({ mode: "apiKey", apiKey: "dev" });
  });

  it("infers enterprise from an access token + project + location", () => {
    process.env.GEMINI_ACCESS_TOKEN = "tok";
    process.env.GOOGLE_CLOUD_PROJECT = "proj";
    process.env.GOOGLE_CLOUD_LOCATION = "us-central1";
    expect(resolveGeminiAuth()).toEqual({
      mode: "enterprise",
      project: "proj",
      location: "us-central1",
      accessToken: "tok",
    });
  });

  it("honours an explicit enterprise flag even without an access token", () => {
    process.env.GEMINI_USE_ENTERPRISE = "true";
    process.env.GOOGLE_CLOUD_PROJECT = "proj";
    process.env.GOOGLE_CLOUD_LOCATION = "eu";
    expect(resolveGeminiAuth()).toEqual({
      mode: "enterprise",
      project: "proj",
      location: "eu",
      accessToken: undefined,
    });
  });

  it("falls back to apiKey when enterprise is wanted but project/location are missing", () => {
    process.env.GEMINI_ACCESS_TOKEN = "tok";
    process.env.GEMINI_API_KEY = "k";
    // no project/location
    expect(resolveGeminiAuth()).toEqual({ mode: "apiKey", apiKey: "k" });
  });

  it("an explicit false flag overrides access-token inference", () => {
    process.env.GEMINI_USE_ENTERPRISE = "false";
    process.env.GEMINI_ACCESS_TOKEN = "tok";
    process.env.GOOGLE_CLOUD_PROJECT = "proj";
    process.env.GOOGLE_CLOUD_LOCATION = "eu";
    process.env.GEMINI_API_KEY = "k";
    expect(resolveGeminiAuth()).toEqual({ mode: "apiKey", apiKey: "k" });
  });
});

describe("geminiClientOptions", () => {
  it("maps apiKey mode", () => {
    expect(geminiClientOptions({ mode: "apiKey", apiKey: "k" })).toEqual({ apiKey: "k" });
  });
  it("maps enterprise with credentials when a token is present", () => {
    const opts = geminiClientOptions({ mode: "enterprise", project: "p", location: "l", accessToken: "t" });
    expect(opts).toMatchObject({ enterprise: true, project: "p", location: "l" });
    expect(opts).toHaveProperty("googleAuthOptions");
  });
  it("maps enterprise without credentials when no token", () => {
    expect(geminiClientOptions({ mode: "enterprise", project: "p", location: "l" })).toEqual({
      enterprise: true,
      project: "p",
      location: "l",
    });
  });
  it("returns null when unavailable", () => {
    expect(geminiClientOptions({ mode: "unavailable" })).toBeNull();
  });
});
