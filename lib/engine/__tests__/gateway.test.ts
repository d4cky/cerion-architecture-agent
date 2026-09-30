import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { JOB_TOKEN_TTL_MS, openJob, resetSealingKeyForTests, sealJob } from "../gateway/token";
import { scrubDetail } from "../gateway/jobs";
import { withinDraftCap } from "../providers/catalog";
import { runOnGateway } from "../adapters";

const claims = { u: "u1", k: "seedream-4.5", p: "fal" as const, e: "vendor/endpoint", r: "req-1", t: Date.now() };

describe("job tokens", () => {
  beforeEach(() => {
    process.env.ENGINE_JOB_SECRET = "secret-a";
    resetSealingKeyForTests();
  });

  it("round-trips for the owner and reveals nothing in the clear", () => {
    const token = sealJob(claims);
    expect(openJob(token, "u1")).toEqual(claims);
    const decoded = Buffer.from(token, "base64url").toString("latin1");
    for (const secret of ["vendor/endpoint", "req-1", "seedream", "u1"]) expect(decoded).not.toContain(secret);
  });

  it("never opens for another user, after expiry, or under a rotated secret", () => {
    const token = sealJob(claims);
    expect(openJob(token, "u2")).toBeNull();
    expect(openJob(token, "u1", claims.t + JOB_TOKEN_TTL_MS + 1)).toBeNull();
    process.env.ENGINE_JOB_SECRET = "secret-b";
    resetSealingKeyForTests();
    expect(openJob(token, "u1")).toBeNull();
  });

  it("rejects junk without throwing", () => {
    for (const junk of ["", "!!", "a".repeat(3000), Buffer.from("x").toString("base64url")]) expect(openJob(junk, "u1")).toBeNull();
  });
});

describe("scrubDetail", () => {
  it("removes URLs and the upstream's name from anything we keep", () => {
    const out = scrubDetail("422 from https://queue.fal.run/fal-ai/flux-lora-fill: fal.media rejected fal-ai/flux-lora-fill input");
    expect(out).not.toMatch(/fal|https?:/i);
    expect(out).toContain("422");
  });
});

describe("withinDraftCap", () => {
  it("admits draft sizes and refuses final-quality ones in either vocabulary", () => {
    expect(withinDraftCap({ resolution: "1K" })).toBe(true);
    expect(withinDraftCap({ resolution: "4K" })).toBe(false);
    expect(withinDraftCap({ image_size: "landscape_16_9" })).toBe(true);
    expect(withinDraftCap({ image_size: "auto_2K" })).toBe(false);
    expect(withinDraftCap({ image_size: "2048x2048" })).toBe(false);
    expect(withinDraftCap({ image_size: "1024x1024" })).toBe(true);
  });
});

describe("runOnGateway (browser adapter loop)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const input = { instruction: "x", inputType: "photoreal_edit" as const, mode: "cost" as const, resolution: "draft" as const };

  function fakeFetch(polls: { status: number; body: unknown }[]) {
    const calls: { url: string; body?: unknown }[] = [];
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url === "/api/engine/jobs") return new Response(JSON.stringify({ job: "tok", status: "queued" }), { status: 202 });
      const next = polls.shift() ?? { status: 200, body: { status: "running" } };
      return new Response(JSON.stringify(next.body), { status: next.status });
    });
    return { fetcher: fetcher as unknown as typeof fetch, calls };
  }

  it("sends only the model key and what a model reads, then resolves our CDN URL", async () => {
    const { fetcher, calls } = fakeFetch([
      { status: 200, body: { status: "queued", position: 2 } },
      { status: 200, body: { status: "running" } },
      { status: 200, body: { status: "done", imageUrl: "https://cdn.example.com/outputs/u1/a.png" } },
    ]);
    const progress: string[] = [];
    const run = runOnGateway("nano-banana-pro", { ...input, models: ["nano-banana-pro"], geometryLock: true }, (s, p) => progress.push(`${s}${p ?? ""}`), fetcher);
    await vi.runAllTimersAsync();
    await expect(run).resolves.toMatchObject({ imageUrl: "https://cdn.example.com/outputs/u1/a.png" });
    expect(calls[0].body).toEqual({ model: "nano-banana-pro", input: { instruction: "x", inputType: "photoreal_edit", resolution: "draft" } });
    expect(calls[1].url).toBe("/api/engine/jobs/tok");
    expect(progress).toEqual(["IN_QUEUE", "IN_QUEUE2", "IN_PROGRESS"]);
  });

  it("surfaces a refused submit as `${key}: ${code}` for the loop's classifier", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: "spend_cap_exceeded_per_user" }), { status: 402 }));
    await expect(runOnGateway("seedream-4.5", input, undefined, fetcher as unknown as typeof fetch)).rejects.toThrow(
      "seedream-4.5: spend_cap_exceeded_per_user",
    );
  });

  it("rides out a few transient 503s, but fails on a job failure", async () => {
    const { fetcher } = fakeFetch([
      { status: 503, body: { error: "engine_unavailable" } },
      { status: 503, body: { error: "engine_unavailable" } },
      { status: 200, body: { status: "failed", error: "content_blocked" } },
    ]);
    const run = runOnGateway("seedream-4.5", input, undefined, fetcher);
    const assertion = expect(run).rejects.toThrow("seedream-4.5: content_blocked");
    await vi.runAllTimersAsync();
    await assertion;
  });
});
