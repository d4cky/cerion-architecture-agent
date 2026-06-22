import { describe, it, expect } from "vitest";
import { orchestrate } from "@/lib/engine/orchestrator";
import type { ModelAdapter } from "@/lib/engine/adapters";
import type { GenerationInput, QcVerdict } from "@/lib/engine/types";

const base: GenerationInput = {
  instruction: "white marble island",
  inputType: "photoreal_edit",
  mode: "quality",
  resolution: "draft",
};

function fakeAdapter(id: string, costUsd = 0.05): ModelAdapter {
  return {
    id,
    supports: () => true,
    estimateCostUsd: () => costUsd,
    generate: async () => ({ modelId: id, imageUrl: `https://x/${id}.png`, latencyMs: 5, costUsd }),
  };
}
const gradeBy = (scores: Record<string, number>) =>
  async (url: string): Promise<QcVerdict> => {
    const id = url.split("/").pop()!.replace(".png", "");
    const score = scores[id] ?? 0;
    return { score, pass: score >= 0.75, reasons: score < 0.75 ? ["too dark"] : [] };
  };

describe("orchestrate", () => {
  it("returns the highest-scoring passing candidate", async () => {
    const out = await orchestrate(base, {}, {
      adapters: [fakeAdapter("a"), fakeAdapter("b")],
      grade: gradeBy({ a: 0.6, b: 0.9 }),
    });
    expect(out.winner?.modelId).toBe("b");
    expect(out.passedThreshold).toBe(true);
  });

  it("does NOT regenerate when none pass — returns the best-effort candidate (no loop)", async () => {
    let calls = 0;
    const out = await orchestrate(base, {}, {
      adapters: [fakeAdapter("a")],
      grade: async () => {
        calls++;
        return { score: 0.4, pass: false, reasons: ["too dark"] };
      },
    });
    expect(out.passedThreshold).toBe(false);
    expect(out.winner).not.toBeNull(); // QC ranks; we still surface the best candidate
    expect(calls).toBe(1); // MAX_RETRIES defaults to 0 — no "make it again and again" loop
  });

  it("cost mode runs exactly one cheapest model", async () => {
    const ran: string[] = [];
    const track = (id: string, c: number): ModelAdapter => ({
      id,
      supports: () => true,
      estimateCostUsd: () => c,
      generate: async () => {
        ran.push(id);
        return { modelId: id, imageUrl: `https://x/${id}.png`, latencyMs: 5, costUsd: c };
      },
    });
    await orchestrate({ ...base, mode: "cost" }, {}, {
      adapters: [track("cheap", 0.01), track("pricey", 0.1)],
      grade: gradeBy({ cheap: 0.9, pricey: 0.9 }),
    });
    expect(ran).toEqual(["cheap"]);
  });

  it("keeps the image as a soft draft when QC throws, without wasting a retry", async () => {
    let calls = 0;
    const out = await orchestrate(base, {}, {
      adapters: [fakeAdapter("a")],
      grade: async () => {
        calls++;
        throw new Error("qc_unavailable: 503");
      },
    });
    expect(out.winner?.modelId).toBe("a");
    expect(out.passedThreshold).toBe(false);
    expect(out.qcUnavailable).toBe(true);
    expect(calls).toBe(1); // QC won't recover on retry, so don't re-generate
  });

  it("returns no winner when generation fails for every model", async () => {
    const failing: ModelAdapter = {
      id: "x",
      supports: () => true,
      estimateCostUsd: () => 0.05,
      generate: async () => {
        throw new Error("exhausted balance");
      },
    };
    const out = await orchestrate(base, {}, { adapters: [failing], grade: gradeBy({}) });
    expect(out.winner).toBeNull();
    expect(out.failures?.join(" ")).toContain("exhausted balance");
  });

  it("fires onCandidate before onGraded", async () => {
    const order: string[] = [];
    await orchestrate(base, {
      onCandidate: () => order.push("candidate"),
      onGraded: () => order.push("graded"),
    }, { adapters: [fakeAdapter("a")], grade: gradeBy({ a: 0.9 }) });
    expect(order).toEqual(["candidate", "graded"]);
  });
});
