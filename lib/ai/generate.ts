import "server-only";
import { GoogleGenAI, createPartFromBase64, createPartFromText } from "@google/genai";
import { GEMINI_TEXT_MODEL, cleanEnvValue, geminiClientOptions, resolveGeminiAuth } from "@/lib/gemini/auth";
import { tokensFromGeminiResponse } from "@/lib/pricing/aiCosts";
import { isRetryable, shortError, withRetry } from "@/lib/ai/retry";
import { logServerError } from "@/lib/ops/logServerError";

/**
 * One way to call the text/vision AI behind Cerion's QC critic, brief compiler, prompt enhancer
 * and version titles — whichever host serves it.
 *
 * Two kinds of host:
 *   gemini   Google's SDK (API key or Vertex), as before.
 *   compat   any OpenAI-compatible chat-completions API (an LLM marketplace such as Vilao, a
 *            gateway, a self-hosted server): AI_COMPAT_BASE_URL + AI_COMPAT_API_KEY + AI_COMPAT_MODEL
 *            (and AI_COMPAT_VISION_MODEL for image inputs, defaulting to AI_COMPAT_MODEL).
 *
 * AI_PROVIDER picks the first choice ("gemini" by default, or "compat"); every other configured
 * host is the fallback, so an outage or a quota wall at one never takes the feature down.
 */

export interface AiImage {
  b64: string;
  mime: string;
}

export interface AiRequest {
  system?: string;
  text: string;
  images?: AiImage[];
  temperature: number;
  maxTokens: number;
  /** Structured output: Gemini gets the schema; compat hosts get JSON mode and an explicit ask. */
  json?: { geminiSchema?: unknown };
}

export type AiHost = "gemini" | "compat";

export interface AiResult {
  text: string;
  provider: AiHost;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export class AiUnavailableError extends Error {
  constructor() {
    super("ai_unavailable");
    this.name = "AiUnavailableError";
  }
}

function compatConfig(kind: "text" | "vision") {
  const baseUrl = cleanEnvValue(process.env.AI_COMPAT_BASE_URL);
  const apiKey = cleanEnvValue(process.env.AI_COMPAT_API_KEY);
  const textModel = cleanEnvValue(process.env.AI_COMPAT_MODEL);
  const model = kind === "vision" ? cleanEnvValue(process.env.AI_COMPAT_VISION_MODEL) ?? textModel : textModel;
  if (!baseUrl || !apiKey || !model) return null;
  return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, model };
}

/** Configured hosts, first choice first. */
export function aiHosts(kind: "text" | "vision" = "text"): AiHost[] {
  const hosts: AiHost[] = [];
  if (geminiClientOptions(resolveGeminiAuth())) hosts.push("gemini");
  if (compatConfig(kind)) hosts.push("compat");
  const first = cleanEnvValue(process.env.AI_PROVIDER)?.toLowerCase();
  return first === "compat" ? [...hosts.filter((h) => h === "compat"), ...hosts.filter((h) => h !== "compat")] : hosts;
}

export const aiAvailable = (kind: "text" | "vision" = "text") => aiHosts(kind).length > 0;

const isServiceDisabled = (e: unknown) =>
  /SERVICE_DISABLED|has not been used|aiplatform\.googleapis\.com/i.test(e instanceof Error ? e.message : String(e));

/** Used once retries on GEMINI_TEXT_MODEL run out (429/5xx). Override with GEMINI_FALLBACK_MODEL. */
export const GEMINI_FALLBACK_MODEL = "gemini-2.5-flash";

async function viaGemini(req: AiRequest): Promise<AiResult> {
  const auth = resolveGeminiAuth();
  const options = geminiClientOptions(auth);
  if (!options) throw new AiUnavailableError();
  const call = (opts: NonNullable<typeof options>, model: string) =>
    new GoogleGenAI(opts).models.generateContent({
      model,
      contents: [{ role: "user", parts: [createPartFromText(req.text), ...(req.images ?? []).map((i) => createPartFromBase64(i.b64, i.mime))] }] as never,
      config: {
        ...(req.system ? { systemInstruction: req.system } : {}),
        temperature: req.temperature,
        maxOutputTokens: req.maxTokens,
        ...(req.json ? { responseMimeType: "application/json", ...(req.json.geminiSchema ? { responseSchema: req.json.geminiSchema as never } : {}) } : {}),
      },
    });
  const once = async (model: string) => {
    try {
      return await call(options, model);
    } catch (e) {
      // Vertex not enabled on the project, but a plain API key is configured too: use that.
      const apiKey = cleanEnvValue(process.env.GOOGLE_API_KEY) ?? cleanEnvValue(process.env.GEMINI_API_KEY);
      if (auth.mode === "enterprise" && apiKey && isServiceDisabled(e)) return call({ apiKey }, model);
      throw e;
    }
  };
  const baseDelayMs = Number(cleanEnvValue(process.env.GEMINI_RETRY_BASE_MS) ?? 500);
  const maxAttempts = Number(cleanEnvValue(process.env.GEMINI_RETRY_ATTEMPTS) ?? 3);
  const fallback = cleanEnvValue(process.env.GEMINI_FALLBACK_MODEL) ?? GEMINI_FALLBACK_MODEL;
  const models = fallback && fallback !== GEMINI_TEXT_MODEL ? [GEMINI_TEXT_MODEL, fallback] : [GEMINI_TEXT_MODEL];
  let response;
  let model = GEMINI_TEXT_MODEL;
  for (let i = 0; i < models.length; i++) {
    model = models[i];
    try {
      response = await withRetry(() => once(model), { maxAttempts, baseDelayMs, label: `gemini:${model}` });
      break;
    } catch (e) {
      if (i === models.length - 1 || !isRetryable(e)) throw e;
      console.warn(`[ai] gemini:${model} exhausted retries (${shortError(e)}); falling back to ${models[i + 1]}`);
    }
  }
  if (!response) throw new AiUnavailableError();
  const text = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
  return { text, provider: "gemini", model, ...tokensFromGeminiResponse(response) };
}

type ChatContent = string | { type: string; text?: string }[] | null | undefined;

async function viaCompat(req: AiRequest, kind: "text" | "vision", fetcher: typeof fetch): Promise<AiResult> {
  const cfg = compatConfig(kind);
  if (!cfg) throw new AiUnavailableError();
  const system = [req.system, req.json ? "Respond with a single JSON object and nothing else." : ""].filter(Boolean).join("\n\n");
  const user = req.images?.length
    ? [{ type: "text", text: req.text }, ...req.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.b64}` } }))]
    : req.text;
  const body = (jsonMode: boolean) =>
    JSON.stringify({
      model: cfg.model,
      messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: user }],
      temperature: req.temperature,
      max_tokens: req.maxTokens,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    });
  const post = (jsonMode: boolean) =>
    fetcher(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: body(jsonMode),
      signal: AbortSignal.timeout(45_000),
    });
  let res = await post(!!req.json);
  // Not every host supports JSON mode; the instruction in the system message still stands.
  if (res.status === 400 && req.json) res = await post(false);
  if (!res.ok) throw new Error(`compat ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: ChatContent } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => p.text ?? "").join("") : "";
  return {
    text,
    provider: "compat",
    model: cfg.model,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
  };
}

/**
 * Run the request on the first configured host, falling back to the next on any failure. Throws
 * AiUnavailableError when nothing is configured, or the last host's error when all of them fail.
 */
export async function generate(req: AiRequest, kind: "text" | "vision" = "text", fetcher: typeof fetch = fetch): Promise<AiResult> {
  const hosts = aiHosts(kind);
  if (hosts.length === 0) throw new AiUnavailableError();
  let last: unknown;
  for (const host of hosts) {
    try {
      return host === "gemini" ? await viaGemini(req) : await viaCompat(req, kind, fetcher);
    } catch (e) {
      last = e;
      console.error(`[ai] ${host} failed${hosts.length > 1 ? ", trying the next host" : ""}:`, e instanceof Error ? e.message.slice(0, 200) : e);
    }
  }
  logServerError({ route: "ai:generate", code: "ai_exhausted", error: last });
  throw last;
}
