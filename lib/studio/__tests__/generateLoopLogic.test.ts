import { describe, it, expect } from "vitest";
import {
  classifyOrchestrationFailure,
  classifySaveFailure,
  classifyThrownError,
  resetCandidatesForRun,
  upsertProgressCandidate,
  upsertReadyCandidate,
  applyGradeToCandidates,
  appendCachedCandidate,
  type LiveCandidate,
} from "../generateLoopLogic";

describe("classifyOrchestrationFailure", () => {
  it("maps proxy limits before generic failures (spend/resolution read as themselves)", () => {
    expect(classifyOrchestrationFailure(["fal: spend_cap_exceeded_per_user"])).toBe("daily_cap");
    expect(classifyOrchestrationFailure(["DAILY_CAP hit"])).toBe("daily_cap");
    expect(classifyOrchestrationFailure(["proxy: resolution_exceeded"])).toBe("resolution_exceeded");
  });

  it("maps QC/service, balance and timeout failures", () => {
    expect(classifyOrchestrationFailure(["qc_unavailable"])).toBe("qc_unavailable");
    expect(classifyOrchestrationFailure(["Service disabled for project"])).toBe("qc_unavailable");
    expect(classifyOrchestrationFailure(["blocked by aiplatform.googleapis.com"])).toBe("qc_unavailable");
    expect(classifyOrchestrationFailure(["Exhausted balance — top up at fal.ai"])).toBe("fal_balance");
    expect(classifyOrchestrationFailure(["User is locked"])).toBe("fal_balance");
    expect(classifyOrchestrationFailure(["request timed out after 90s"])).toBe("model_timeout");
  });

  it("defaults to all_models_failed (also for empty/missing failures)", () => {
    expect(classifyOrchestrationFailure(["something else broke"])).toBe("all_models_failed");
    expect(classifyOrchestrationFailure([])).toBe("all_models_failed");
    expect(classifyOrchestrationFailure(undefined)).toBe("all_models_failed");
  });
});

describe("classifySaveFailure", () => {
  it("recognises the daily cap by body error or 402", () => {
    expect(classifySaveFailure(500, { error: "daily_spend_cap_exceeded" })).toBe("daily_cap");
    expect(classifySaveFailure(402, {})).toBe("daily_cap");
  });
  it("recognises the resolution cap by body error or 403", () => {
    expect(classifySaveFailure(500, { error: "resolution_exceeded" })).toBe("resolution_exceeded");
    expect(classifySaveFailure(403, {})).toBe("resolution_exceeded");
  });
  it("falls back to save_failed", () => {
    expect(classifySaveFailure(500, {})).toBe("save_failed");
    expect(classifySaveFailure(400, { error: "weird" })).toBe("save_failed");
  });
});

describe("classifyThrownError", () => {
  it("maps known messages and defaults to unknown", () => {
    expect(classifyThrownError("proxy said resolution_exceeded")).toBe("resolution_exceeded");
    expect(classifyThrownError("model timed out")).toBe("model_timeout");
    expect(classifyThrownError("TypeError: x is not a function")).toBe("unknown");
  });
});

function candidate(over: Partial<LiveCandidate> & { id: string }): LiveCandidate {
  return { runId: "r", modelId: "m", imageUrl: "", ...over };
}

describe("resetCandidatesForRun", () => {
  const prev = [
    candidate({ id: "a", generatorId: "g1" }),
    candidate({ id: "b", generatorId: "g2" }),
    candidate({ id: "c" }),
  ];

  it("clears only the running generator's cards", () => {
    expect(resetCandidatesForRun(prev, { generatorId: "g1" }).map((c) => c.id)).toEqual(["b", "c"]);
  });
  it("keeps everything when appending", () => {
    expect(resetCandidatesForRun(prev, { generatorId: "g1", appendResults: true })).toBe(prev);
    expect(resetCandidatesForRun(prev, { appendResults: true })).toBe(prev);
  });
  it("clears all cards for a global (no-generator) run", () => {
    expect(resetCandidatesForRun(prev, {})).toEqual([]);
  });
});

describe("upsertProgressCandidate", () => {
  it("adds a placeholder for a new model and updates queue state on repeat", () => {
    const one = upsertProgressCandidate([], {
      runId: "r1", generatorId: "g1", modelId: "nano", prompt: "p", queueStatus: "IN_QUEUE", queuePosition: 3,
    });
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ id: "r1-nano", imageUrl: "", queueStatus: "IN_QUEUE", queuePosition: 3 });

    const two = upsertProgressCandidate(one, {
      runId: "r1", modelId: "nano", queueStatus: "IN_PROGRESS", queuePosition: undefined,
    });
    expect(two).toHaveLength(1);
    expect(two[0]).toMatchObject({ queueStatus: "IN_PROGRESS", queuePosition: undefined });
  });
});

describe("upsertReadyCandidate", () => {
  it("replaces the placeholder in place and clears queue state", () => {
    const placeholder = upsertProgressCandidate([], {
      runId: "r1", modelId: "nano", queueStatus: "IN_QUEUE", queuePosition: 1,
    });
    const ready = upsertReadyCandidate(placeholder, {
      runId: "r1", modelId: "nano", imageUrl: "https://img/x.png", returnedAtMs: 1200,
    });
    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({
      id: "r1-nano", imageUrl: "https://img/x.png", queueStatus: undefined, returnedAtMs: 1200,
    });
  });

  it("appends when no placeholder exists (model returned before any progress event)", () => {
    const out = upsertReadyCandidate([], { runId: "r1", modelId: "seedream", imageUrl: "u", returnedAtMs: 5 });
    expect(out).toHaveLength(1);
  });
});

describe("applyGradeToCandidates", () => {
  it("scores only the matching run+model, leaving other runs untouched", () => {
    const prev = [
      candidate({ id: "r1-nano", runId: "r1", modelId: "nano", imageUrl: "u" }),
      candidate({ id: "r2-nano", runId: "r2", modelId: "nano", imageUrl: "u" }),
      candidate({ id: "r1-seedream", runId: "r1", modelId: "seedream", imageUrl: "u" }),
    ];
    const out = applyGradeToCandidates(prev, { runId: "r1", modelId: "nano", score: 0.9, gradedAtMs: 40 });
    expect(out[0]).toMatchObject({ score: 0.9, gradedAtMs: 40 });
    expect(out[1].score).toBeUndefined();
    expect(out[2].score).toBeUndefined();
  });
});

describe("appendCachedCandidate", () => {
  it("is idempotent by id", () => {
    const cached = candidate({ id: "cache-v1", imageUrl: "u" });
    const once = appendCachedCandidate([], cached);
    expect(appendCachedCandidate(once, cached)).toBe(once);
  });
});
