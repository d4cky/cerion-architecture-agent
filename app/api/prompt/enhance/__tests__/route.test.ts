import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// Mutable mock state, hoisted so the vi.mock factories (which run when the route's
// imports resolve) can close over it safely.
const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  rateOk: true,
  clientOptions: { apiKey: "k" } as object | null,
  generate: (async () => ({
    candidates: [{ content: { parts: [{ text: "A grand sunlit marble lobby" }] } }],
  })) as () => Promise<unknown>,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}));
vi.mock("@/lib/ratelimit", () => ({ consumeRateLimit: async () => state.rateOk }));
vi.mock("@/lib/gemini/auth", () => ({
  GEMINI_TEXT_MODEL: "gemini-test",
  cleanEnvValue: (v?: string) => v?.trim() || undefined,
  resolveGeminiAuth: () => ({ mode: "apiKey", apiKey: "k" }),
  geminiClientOptions: () => state.clientOptions,
}));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent: () => state.generate() };
  },
  createPartFromText: (t: string) => ({ text: t }),
  createPartFromBase64: (b: string) => ({ inlineData: b }),
}));

import { POST } from "@/app/api/prompt/enhance/route";

function req(body: unknown): NextRequest {
  return new Request("http://localhost/api/prompt/enhance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

const VALID = { instruction: "make the lobby warmer", inputKind: "photoreal_edit", geometryLock: true };

beforeEach(() => {
  state.user = { id: "u1" };
  state.rateOk = true;
  state.clientOptions = { apiKey: "k" };
  state.generate = async () => ({ candidates: [{ content: { parts: [{ text: "A grand sunlit marble lobby" }] } }] });
});

describe("POST /api/prompt/enhance", () => {
  it("401 when unauthenticated", async () => {
    state.user = null;
    const res = await POST(req(VALID));
    expect(res.status).toBe(401);
  });

  it("429 when rate limited", async () => {
    state.rateOk = false;
    const res = await POST(req(VALID));
    expect(res.status).toBe(429);
  });

  it("400 on invalid body (empty instruction)", async () => {
    const res = await POST(req({ instruction: "   " }));
    expect(res.status).toBe(400);
  });

  it("returns the LLM enhancement on success", async () => {
    const res = await POST(req(VALID));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.source).toBe("llm");
    expect(json.enhanced).toBe("A grand sunlit marble lobby");
  });

  it("falls back deterministically when Gemini is unavailable", async () => {
    state.clientOptions = null;
    const res = await POST(req(VALID));
    const json = await res.json();
    expect(json.source).toBe("fallback");
    expect(json.reason).toBe("ai_unavailable");
    expect(json.enhanced).toContain("make the lobby warmer");
  });

  it("falls back when Gemini throws (e.g. free-tier rate limit)", async () => {
    state.generate = async () => { throw new Error("429 quota exceeded"); };
    const res = await POST(req(VALID));
    const json = await res.json();
    expect(json.source).toBe("fallback");
    expect(json.reason).toBe("ai_error");
  });

  it("strips a labelled/quoted model response", async () => {
    state.generate = async () => ({
      candidates: [{ content: { parts: [{ text: 'Enhanced prompt: "A warm lobby"' }] } }],
    });
    const json = await (await POST(req(VALID))).json();
    expect(json.enhanced).toBe("A warm lobby");
  });

  it("surfaces matched knowledge terms", async () => {
    const json = await (await POST(req({ ...VALID, instruction: "golden hour marble lobby" }))).json();
    expect(json.knowledge).toEqual(expect.arrayContaining(["golden hour", "marble"]));
  });
});
