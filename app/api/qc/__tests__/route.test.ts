import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  generate: (async () => ({
    candidates: [
      {
        content: {
          parts: [
            { text: '{"adherence":0.9,"consistency":0.9,"realism":0.85,"artifact_free":0.95,"format":1,"reasons":["clean"]}' },
          ],
        },
      },
    ],
  })) as () => Promise<unknown>,
  generateCalls: 0,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: () => {
        state.generateCalls += 1;
        return state.generate();
      },
    };
  },
  createPartFromText: (t: string) => ({ text: t }),
  createPartFromBase64: (b: string, m: string) => ({ b, m }),
}));

import { POST } from "@/app/api/qc/route";

const GEMINI_KEYS = [
  "GOOGLE_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_ACCESS_TOKEN",
  "GOOGLE_GENAI_ACCESS_TOKEN",
  "GEMINI_USE_ENTERPRISE",
  "GOOGLE_GENAI_USE_ENTERPRISE",
  "GOOGLE_CLOUD_PROJECT",
  "GOOGLE_CLOUD_LOCATION",
] as const;
let snapshot: Record<string, string | undefined>;

function req(body: unknown): NextRequest {
  return new Request("http://localhost/api/qc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

// A tiny base64 blob — the route passes it straight through to the (mocked) model.
const B64 = Buffer.from("img").toString("base64");

beforeEach(() => {
  state.user = { id: "u1" };
  state.generateCalls = 0;
  state.generate = async () => ({
    candidates: [
      {
        content: {
          parts: [
            { text: '{"adherence":0.9,"consistency":0.9,"realism":0.85,"artifact_free":0.95,"format":1,"reasons":["clean"]}' },
          ],
        },
      },
    ],
  });
  snapshot = Object.fromEntries(GEMINI_KEYS.map((k) => [k, process.env[k]]));
  for (const k of GEMINI_KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of GEMINI_KEYS) {
    if (snapshot[k] === undefined) delete process.env[k];
    else process.env[k] = snapshot[k];
  }
});

describe("POST /api/qc", () => {
  it("401 when unauthenticated", async () => {
    state.user = null;
    process.env.GEMINI_API_KEY = "k";
    expect((await POST(req({ imageB64: B64, instruction: "x" }))).status).toBe(401);
  });

  it("400 when no image is provided", async () => {
    process.env.GEMINI_API_KEY = "k";
    expect((await POST(req({ instruction: "x" }))).status).toBe(400);
  });

  it("503 qc_unavailable when no Gemini credentials are configured", async () => {
    const res = await POST(req({ imageB64: B64, instruction: "x" }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("qc_unavailable");
  });

  it("scores a base64 image without fetching anything", async () => {
    process.env.GEMINI_API_KEY = "k";
    const res = await POST(req({ imageB64: B64, imageMime: "image/jpeg", instruction: "warmer" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.score).toBeGreaterThan(0.75);
    expect(json.pass).toBe(true);
    expect(json.dimensions.adherence).toBe(0.9);
  });

  it("caches by content: an identical request does not re-call the model", async () => {
    process.env.GEMINI_API_KEY = "k";
    const body = { imageB64: B64, imageMime: "image/jpeg", instruction: "cache me please" };
    await POST(req(body));
    const callsAfterFirst = state.generateCalls;
    await POST(req(body));
    expect(state.generateCalls).toBe(callsAfterFirst); // served from cache
  });

  it("returns 503 without the upstream's error text when the model throws", async () => {
    process.env.GEMINI_API_KEY = "k";
    state.generate = async () => { throw new Error("model boom"); };
    const res = await POST(req({ imageB64: B64, instruction: "unique-throw" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "qc_unavailable" });
  });
});
