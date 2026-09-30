// AI (LLM) cost estimation for in-product Gemini calls (QC, prompt enhance/compile, titles).
// Image generation is priced separately, per model, in lib/engine/models/registry.ts.
//
// Prices are USD per 1,000,000 tokens, split input/output. Gemini bills image inputs as tokens
// too, and usageMetadata.promptTokenCount already includes them, so a single input rate suffices.
//
// VERIFY against ai.google.dev/pricing before raising any cap — these are flash-lite-tier figures
// (sub-cent per call at our token caps). Order-of-magnitude correct; flagged for periodic review.
// Last reviewed: 2026-06-23.

export interface ModelPrice {
  inputPerM: number;
  outputPerM: number;
}

const DEFAULT_PRICE: ModelPrice = { inputPerM: 0.1, outputPerM: 0.4 };

// Keyed by the exact model id passed to GoogleGenAI.models.generateContent.
export const AI_MODEL_PRICES: Record<string, ModelPrice> = {
  "gemini-3.1-flash-lite": { inputPerM: 0.1, outputPerM: 0.4 },
};

export function priceForModel(model: string): ModelPrice {
  return AI_MODEL_PRICES[model] ?? DEFAULT_PRICE;
}

/** Estimate the USD cost of one call from its token usage. Defensive against missing counts. */
export function estimateAiCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = priceForModel(model);
  const i = Number.isFinite(inputTokens) && inputTokens > 0 ? inputTokens : 0;
  const o = Number.isFinite(outputTokens) && outputTokens > 0 ? outputTokens : 0;
  return (i / 1_000_000) * p.inputPerM + (o / 1_000_000) * p.outputPerM;
}

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

/** Pull input/output token counts out of a Gemini response's usageMetadata. */
export function tokensFromGeminiResponse(resp: unknown): { inputTokens: number; outputTokens: number } {
  const u = (resp as { usageMetadata?: GeminiUsageMetadata } | null)?.usageMetadata ?? {};
  return {
    inputTokens: u.promptTokenCount ?? 0,
    outputTokens: u.candidatesTokenCount ?? 0,
  };
}
