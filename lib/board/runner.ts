"use client";

import { estimateLoopCost } from "@/lib/engine/adapters";
import type { Resolution } from "@/lib/engine/types";

export type CardStatus = "idle" | "queued" | "generating" | "done" | "failed";

export interface CardUpdate {
  cardId: string;
  status: CardStatus;
  failReason?: string;
}

export interface GeneratorSpec {
  id: string;
  label: string;        // "Image 1", etc. — stored as generator_label
  modelIds: string[];   // resolved model IDs (compare mode already expanded)
  resolution: Resolution;
}

export class BatchOverBudget extends Error {
  constructor(
    public readonly batchEstimate: number,
    public readonly todaySpend: number,
    public readonly cap: number,
    public readonly overBudgetCardIds: string[],
  ) {
    super(`Batch estimate $${batchEstimate.toFixed(2)} would exceed daily cap ($${cap.toFixed(2)})`);
    this.name = "BatchOverBudget";
  }
}

// Simple concurrency limiter — runs at most `limit` tasks in parallel.
// Stops pulling new items once `signal` is aborted (in-flight tasks finish).
async function concurrentForEach<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (queue.length > 0 && !signal?.aborted) {
      const item = queue.shift();
      if (item !== undefined) await fn(item);
    }
  });
  await Promise.all(workers);
}

export async function runBatch(
  specs: GeneratorSpec[],
  run: (spec: GeneratorSpec) => Promise<void>,
  onUpdate: (update: CardUpdate) => void,
  options: { concurrency?: number; signal?: AbortSignal } = {},
): Promise<void> {
  const concurrency = options.concurrency ?? 3;
  const { signal } = options;

  // 1. Preflight: today's usage (server-computed) vs the batch estimate. A courtesy check so the
  //    user hears "these cards won't fit" up front — the engine gateway's reservations are the real gate.
  const spendRes = await fetch("/api/spend", { cache: "no-store" });
  if (!spendRes.ok) throw new Error("spend_check_failed");
  const { spentUsd, capUsd } = (await spendRes.json()) as { spentUsd: number; capUsd: number | null };
  const todaySpend = spentUsd;

  const batchEstimate = specs.reduce(
    (sum, s) => sum + estimateLoopCost({ modelIds: s.modelIds, resolution: s.resolution }),
    0,
  );

  // Uncapped (admin): nothing to preflight. This used to compare against `null`, which JS coerces
  // to 0, so every admin batch was reported over budget.
  const cap = capUsd;
  if (cap !== null && todaySpend + batchEstimate > cap + 1e-9) {
    // Identify which cards tip us over the cap (greedy from first to last).
    const overBudget: string[] = [];
    let running = todaySpend;
    for (const s of specs) {
      const est = estimateLoopCost({ modelIds: s.modelIds, resolution: s.resolution });
      if (running + est > cap) overBudget.push(s.id);
      else running += est;
    }
    throw new BatchOverBudget(batchEstimate, todaySpend, cap, overBudget);
  }

  // 2. Mark all as queued before any generation starts.
  for (const s of specs) onUpdate({ cardId: s.id, status: "queued" });

  // 3. Run with bounded concurrency. Failures are isolated per card.
  await concurrentForEach(specs, concurrency, async (s) => {
    if (signal?.aborted) return;
    onUpdate({ cardId: s.id, status: "generating" });
    try {
      await run(s);
      onUpdate({ cardId: s.id, status: "done" });
    } catch (e) {
      const failReason = e instanceof Error ? e.message : "unknown";
      onUpdate({ cardId: s.id, status: "failed", failReason });
    }
  }, signal);
}
