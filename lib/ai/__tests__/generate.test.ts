import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const state = vi.hoisted(() => ({
  gemini: true,
  geminiCalls: 0,
  geminiFails: false,
  /** Per-call scripted failures (consumed first), e.g. [503, 503]. */
  geminiScript: [] as number[],
  models: [] as string[],
}));

vi.mock("@/lib/gemini/auth", () => ({
  GEMINI_TEXT_MODEL: "gemini-test",
  cleanEnvValue: (v?: string) => v?.trim() || undefined,
  resolveGeminiAuth: () => (state.gemini ? { mode: "apiKey", apiKey: "k" } : { mode: "unavailable" }),
  geminiClientOptions: () => (state.gemini ? { apiKey: "k" } : null),
}));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: async ({ model }: { model: string }) => {
        state.geminiCalls++;
        state.models.push(model);
        const scripted = state.geminiScript.shift();
        if (scripted) throw Object.assign(new Error(`got status ${scripted}`), { status: scripted });
        if (state.geminiFails) throw new Error("429 quota exceeded");
        return { candidates: [{ content: { parts: [{ text: "from gemini" }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 3 } };
      },
    };
  },
  createPartFromText: (t: string) => ({ text: t }),
  createPartFromBase64: (b: string, m: string) => ({ inlineData: { data: b, mimeType: m } }),
}));

import { aiHosts, generate, AiUnavailableError } from "../generate";

function compatFetch(responses: { status: number; body: unknown }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status });
  });
  return { f: f as unknown as typeof fetch, calls };
}
const ok = (text: string) => ({ status: 200, body: { choices: [{ message: { content: text } }], usage: { prompt_tokens: 7, completion_tokens: 2 } } });

beforeEach(() => {
  state.gemini = true;
  state.geminiCalls = 0;
  state.geminiFails = false;
  state.geminiScript = [];
  state.models = [];
  vi.stubEnv("GEMINI_RETRY_BASE_MS", "0");
  vi.stubEnv("GEMINI_FALLBACK_MODEL", "gemini-fallback");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("AI_COMPAT_BASE_URL", "https://llm.example.com/v1/");
  vi.stubEnv("AI_COMPAT_API_KEY", "sk-test");
  vi.stubEnv("AI_COMPAT_MODEL", "text-model");
  vi.stubEnv("AI_COMPAT_VISION_MODEL", "vision-model");
  vi.stubEnv("AI_PROVIDER", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("AI hosts", () => {
  it("orders hosts by AI_PROVIDER, with every other configured host as fallback", () => {
    expect(aiHosts()).toEqual(["gemini", "compat"]);
    vi.stubEnv("AI_PROVIDER", "compat");
    expect(aiHosts()).toEqual(["compat", "gemini"]);
    state.gemini = false;
    expect(aiHosts()).toEqual(["compat"]);
    vi.stubEnv("AI_COMPAT_API_KEY", "");
    expect(aiHosts()).toEqual([]);
  });

  it("throws AiUnavailableError when nothing is configured", async () => {
    state.gemini = false;
    vi.stubEnv("AI_COMPAT_BASE_URL", "");
    await expect(generate({ text: "x", temperature: 0, maxTokens: 10 })).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("falls back to the OpenAI-compatible host when Gemini fails", async () => {
    state.geminiFails = true;
    const { f, calls } = compatFetch([ok("from compat")]);
    const r = await generate({ text: "hello", temperature: 0.4, maxTokens: 24 }, "text", f);
    expect(r).toEqual({ text: "from compat", provider: "compat", model: "text-model", inputTokens: 7, outputTokens: 2 });
    // 3 attempts on the primary model, then 3 on the fallback model, then the compat host.
    expect(state.geminiCalls).toBe(6);
    expect(calls[0].url).toBe("https://llm.example.com/v1/chat/completions");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
  });

  it("sends images as data URLs to the vision model, with the system prompt first", async () => {
    vi.stubEnv("AI_PROVIDER", "compat");
    const { f, calls } = compatFetch([ok("{}")]);
    await generate({ system: "Be strict.", text: "Score this", images: [{ b64: "AAAA", mime: "image/jpeg" }], temperature: 0, maxTokens: 256 }, "vision", f);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.model).toBe("vision-model");
    expect(body.messages[0]).toEqual({ role: "system", content: "Be strict." });
    expect(body.messages[1].content).toEqual([
      { type: "text", text: "Score this" },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } },
    ]);
    expect(state.geminiCalls).toBe(0);
  });

  it("asks for JSON, and retries without JSON mode on hosts that reject it", async () => {
    vi.stubEnv("AI_PROVIDER", "compat");
    const { f, calls } = compatFetch([{ status: 400, body: { error: "response_format unsupported" } }, ok('{"a":1}')]);
    const r = await generate({ text: "compile", temperature: 0.4, maxTokens: 100, json: {} }, "text", f);
    expect(r.text).toBe('{"a":1}');
    expect(JSON.parse(String(calls[0].init.body)).response_format).toEqual({ type: "json_object" });
    expect(JSON.parse(String(calls[1].init.body)).response_format).toBeUndefined();
    expect(JSON.parse(String(calls[1].init.body)).messages[0].content).toMatch(/single JSON object/);
  });

  it("surfaces the last error when every host fails", async () => {
    state.geminiFails = true;
    const { f } = compatFetch([{ status: 503, body: {} }]);
    await expect(generate({ text: "x", temperature: 0, maxTokens: 10 }, "text", f)).rejects.toThrow(/compat 503/);
  });

  it("retries a transient Gemini 503 with backoff and succeeds on the same model", async () => {
    state.geminiScript = [503, 503];
    const r = await generate({ text: "x", temperature: 0, maxTokens: 10 });
    expect(r).toMatchObject({ text: "from gemini", provider: "gemini", model: "gemini-test" });
    expect(state.models).toEqual(["gemini-test", "gemini-test", "gemini-test"]);
    expect(String(vi.mocked(console.warn).mock.calls[0][0])).toMatch(/gemini:gemini-test attempt 1\/3 failed/);
  });

  it("switches to the fallback Gemini model once retries run out", async () => {
    state.geminiScript = [429, 500, 503];
    const r = await generate({ text: "x", temperature: 0, maxTokens: 10 });
    expect(r).toMatchObject({ text: "from gemini", provider: "gemini", model: "gemini-fallback" });
    expect(state.models).toEqual(["gemini-test", "gemini-test", "gemini-test", "gemini-fallback"]);
    const logs = vi.mocked(console.warn).mock.calls.map((c) => String(c[0])).join("\n");
    expect(logs).toMatch(/falling back to gemini-fallback/);
    expect(logs).not.toMatch(/\bk\b|apiKey/);
  });

  it("does not retry or fall back on a non-transient Gemini error", async () => {
    state.geminiScript = [400];
    const { f } = compatFetch([ok("from compat")]);
    const r = await generate({ text: "x", temperature: 0, maxTokens: 10 }, "text", f);
    expect(r.provider).toBe("compat");
    expect(state.models).toEqual(["gemini-test"]);
  });
});
