"use client";

import type { Resolution } from "@/lib/engine/types";
import { isIncludedTool } from "@/lib/engine/models/registry";
import { includedLeftNow, meteredCredits, type UsageStatus } from "@/lib/usage/status";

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

/** The batch needs more credits than are left: which cards don't fit, in credits. */
export class BatchOverBudget extends Error {
  constructor(
    public readonly estimateCredits: number,
    public readonly usedCredits: number,
    public readonly limitCredits: number,
    public readonly overBudgetCardIds: string[],
  ) {
    super(`Batch needs ${estimateCredits} credits; ${Math.max(0, limitCredits - usedCredits)} left`);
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

  // 1. Preflight: the user's credits (server-computed) vs the batch estimate. A courtesy check so
  //    the user hears "these cards won't fit" up front — the engine gateway's reservations are the
  //    real gate. Plan-included tools cost nothing while today's allowance lasts, card by card.
  const spendRes = await fetch("/api/spend", { cache: "no-store" });
  if (!spendRes.ok) throw new Error("spend_check_failed");
  const status = (await spendRes.json()) as Pick<UsageStatus, "state" | "credits" | "included">;
  const used = status.credits.used;
  const limit = status.credits.limit;

  let includedLeft = includedLeftNow(status);
  const perCard = specs.map((s) => {
    const credits = meteredCredits(s.modelIds, includedLeft);
    if (includedLeft !== null) {
      includedLeft = Math.max(0, includedLeft - s.modelIds.filter((id) => isIncludedTool(id)).length);
    }
    return { id: s.id, credits };
  });
  const estimate = perCard.reduce((sum, c) => sum + c.credits, 0);

  // Unlimited (admin): nothing to preflight.
  if (limit !== null && used + estimate > limit) {
    // Identify which cards tip us over (greedy from first to last).
    const overBudget: string[] = [];
    let running = used;
    for (const c of perCard) {
      if (running + c.credits > limit) overBudget.push(c.id);
      else running += c.credits;
    }
    throw new BatchOverBudget(estimate, used, limit, overBudget);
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
