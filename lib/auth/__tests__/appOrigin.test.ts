import { afterEach, describe, expect, it, vi } from "vitest";
import { authAppOrigin, authCallbackUrl } from "@/lib/auth/appOrigin";

describe("authAppOrigin", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefers runtime origin over baked localhost in the browser", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    vi.stubGlobal("window", { location: { origin: "https://architect-loop.vercel.app" } });
    expect(authAppOrigin()).toBe("https://architect-loop.vercel.app");
    expect(authCallbackUrl()).toBe("https://architect-loop.vercel.app/auth/callback");
  });

  it("uses configured origin when it matches production", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://architect-loop.vercel.app");
    vi.stubGlobal("window", { location: { origin: "https://architect-loop.vercel.app" } });
    expect(authAppOrigin()).toBe("https://architect-loop.vercel.app");
  });

  it("carries an encoded next path for the callback to validate", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubGlobal("window", { location: { origin: "https://architect-loop.vercel.app" } });
    expect(authCallbackUrl("/projects/p1?v=2")).toBe(
      "https://architect-loop.vercel.app/auth/callback?next=%2Fprojects%2Fp1%3Fv%3D2",
    );
  });

  it("falls back to runtime when configured is empty", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubGlobal("window", { location: { origin: "https://architect-loop.vercel.app" } });
    expect(authAppOrigin()).toBe("https://architect-loop.vercel.app");
  });
});
