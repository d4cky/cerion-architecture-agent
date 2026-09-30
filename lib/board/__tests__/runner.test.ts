import { describe, it, expect, vi, beforeEach } from "vitest";
import type { GeneratorSpec, CardUpdate } from "../runner";

// runBatch fetches /api/spend — stub globalThis.fetch before importing.
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// Import AFTER stubs are in place.
const { runBatch, BatchOverBudget } = await import("../runner");

/** GET /api/spend: `used` of `limit` credits (null = unlimited), no included allowance. */
function spendOk(used = 0, limit: number | null = 200) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      state: "ok",
      credits: { used, limit, remaining: limit === null ? null : Math.max(0, limit - used), period: "month", resetsAt: null },
      included: { used: 0, limit: 0, remaining: 0 },
    }),
  });
}

function makeSpec(id: string, modelCount = 1): GeneratorSpec {
  return {
    id,
    label: `Image ${id}`,
    modelIds: Array.from({ length: modelCount }, () => "seedream-4.5"), // 3 credits each
    resolution: "draft",
  };
}

beforeEach(() => mockFetch.mockReset());

describe("runBatch", () => {
  it("runs all specs and emits queued → generating → done", async () => {
    spendOk(0, 200);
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
    spendOk(195, 200); // 5 left; 3 cards × 3 credits = 9
    const specs = [makeSpec("a"), makeSpec("b"), makeSpec("c")];

    await expect(
      runBatch(specs, async () => {}, () => {}),
    ).rejects.toBeInstanceOf(BatchOverBudget);
  });

  it("BatchOverBudget names the over-budget card IDs", async () => {
    spendOk(195, 200); // 5 left; each card takes 3
    // card "a" fits (195+3=198 ≤ 200); card "b" doesn't (198+3=201 > 200)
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
    spendOk(5000, null);
    const ran: string[] = [];
    await runBatch([makeSpec("a", 3), makeSpec("b", 3)], async (s) => { ran.push(s.id); }, () => {});
    expect(ran.sort()).toEqual(["a", "b"]);
  });

  it("isolates a failing card — other cards still complete", async () => {
    spendOk(0, 200);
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
    spendOk(0, 100);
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
