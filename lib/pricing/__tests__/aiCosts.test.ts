import { describe, it, expect } from "vitest";
import { estimateAiCostUsd, priceForModel, tokensFromGeminiResponse } from "@/lib/pricing/aiCosts";

describe("estimateAiCostUsd", () => {
  it("prices input + output by the per-model rate", () => {
    const p = priceForModel("gemini-3.1-flash-lite");
    const cost = estimateAiCostUsd("gemini-3.1-flash-lite", 1_000_000, 1_000_000);
    expect(cost).toBeCloseTo(p.inputPerM + p.outputPerM, 6);
  });

  it("falls back to a default price for unknown models", () => {
    expect(estimateAiCostUsd("some-unknown-model", 1_000_000, 0)).toBeGreaterThan(0);
  });

  it("is zero for zero tokens and defends against negatives/NaN", () => {
    expect(estimateAiCostUsd("gemini-3.1-flash-lite", 0, 0)).toBe(0);
    expect(estimateAiCostUsd("gemini-3.1-flash-lite", -5, Number.NaN)).toBe(0);
  });
});

describe("tokensFromGeminiResponse", () => {
  it("reads prompt/candidates token counts from usageMetadata", () => {
    const r = tokensFromGeminiResponse({ usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30 } });
    expect(r).toEqual({ inputTokens: 120, outputTokens: 30 });
  });

  it("defaults to zero when usageMetadata is missing", () => {
    expect(tokensFromGeminiResponse({})).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(tokensFromGeminiResponse(null)).toEqual({ inputTokens: 0, outputTokens: 0 });
  });
});
