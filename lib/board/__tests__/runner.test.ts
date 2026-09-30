import { describe, it, expect, vi, beforeEach } from "vitest";
import type { GeneratorSpec, CardUpdate } from "../runner";

// runBatch fetches /api/spend — stub globalThis.fetch before importing.
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// estimateLoopCost is imported inside runner; stub the module.
vi.mock("@/lib/engine/adapters", () => ({
  estimateLoopCost: ({ modelIds }: { modelIds: string[] }) => modelIds.length * 0.03,
}));

// Import AFTER stubs are in place.
const { runBatch, BatchOverBudget } = await import("../runner");

function spendOk(spentUsd = 0, capUsd: number | null = 2) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ spentUsd, capUsd }),
  });
}

function makeSpec(id: string, modelCount = 1): GeneratorSpec {
  return {
    id,
    label: `Image ${id}`,
    modelIds: Array.from({ length: modelCount }, (_, i) => `model-${i}`),
    resolution: "draft",
  };
}

beforeEach(() => mockFetch.mockReset());

describe("runBatch", () => {
  it("runs all specs and emits queued → generating → done", async () => {
    spendOk(0, 2);
    const updates: CardUpdate[] = [];
    const ran: string[] = [];

    await runBatch(
      [makeSpec("a"), makeSpec("b")],
      async (s) => { ran.push(s.id); },
      (u) => updates.push(u),
    );

    expect(ran).toContain("a");
    expect(ran).toContain("b");
    const statuses = (id: string) => updates.filter((u) => u.cardId === id).map((u) => u.status);
    expect(statuses("a")).toEqual(["queued", "generating", "done"]);
    expect(statuses("b")).toEqual(["queued", "generating", "done"]);
  });

  it("throws BatchOverBudget when estimate exceeds cap", async () => {
    spendOk(1.95, 2); // 1.95 spent, cap 2.00; 3×0.03=0.09 → 2.04 > 2.00
    const specs = [makeSpec("a"), makeSpec("b"), makeSpec("c")];

    await expect(
      runBatch(specs, async () => {}, () => {}),
    ).rejects.toBeInstanceOf(BatchOverBudget);
  });

  it("BatchOverBudget names the over-budget card IDs", async () => {
    spendOk(1.95, 2); // 0.05 remaining; each spec costs 0.03
    // spec "a" fits (1.95+0.03=1.98 ≤ 2.00); spec "b" doesn't (1.98+0.03=2.01 > 2.00)
    const specs = [makeSpec("a"), makeSpec("b")];

    let err!: InstanceType<typeof BatchOverBudget>;
    try {
      await runBatch(specs, async () => {}, () => {});
    } catch (e) {
      err = e as InstanceType<typeof BatchOverBudget>;
    }
    expect(err.overBudgetCardIds).toContain("b");
    expect(err.overBudgetCardIds).not.toContain("a");
  });

  it("never reports an uncapped (admin) batch as over budget", async () => {
    // Regression: cap was null for admins and `x > null` is `x > 0`, so every admin batch threw.
    spendOk(50, null);
    const ran: string[] = [];
    await runBatch([makeSpec("a", 3), makeSpec("b", 3)], async (s) => { ran.push(s.id); }, () => {});
    expect(ran.sort()).toEqual(["a", "b"]);
  });

  it("isolates a failing card — other cards still complete", async () => {
    spendOk(0, 2);
    const updates: CardUpdate[] = [];

    await runBatch(
      [makeSpec("ok"), makeSpec("boom")],
      async (s) => {
        if (s.id === "boom") throw new Error("model exploded");
      },
      (u) => updates.push(u),
    );

    const finalStatuses = Object.fromEntries(
      ["ok", "boom"].map((id) => {
        const last = [...updates].reverse().find((u) => u.cardId === id);
        return [id, last?.status];
      }),
    );
    expect(finalStatuses.ok).toBe("done");
    expect(finalStatuses.boom).toBe("failed");
  });

  it("respects concurrency limit (max 3 in flight)", async () => {
    spendOk(0, 10);
    let concurrent = 0;
    let maxConcurrent = 0;

    const specs = Array.from({ length: 6 }, (_, i) => makeSpec(String(i)));
    await runBatch(
      specs,
      async () => {
        concurrent++;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        await new Promise((r) => setTimeout(r, 5)); // small delay to overlap
        concurrent--;
      },
      () => {},
      { concurrency: 3 },
    );

    expect(maxConcurrent).toBeLessThanOrEqual(3);
  });
});
