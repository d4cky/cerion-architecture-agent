import { describe, it, expect } from "vitest";
import { MODEL_SPECS, specById, ALL_SUBMIT_IDS, POLL_ROOTS, labelFor } from "../models/registry";
import { ALL_ADAPTERS } from "../adapters";

describe("model registry", () => {
  it("gives every spec a unique canonical id", () => {
    const ids = MODEL_SPECS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is the single source for the adapter list", () => {
    expect(ALL_ADAPTERS.map((a) => a.id).sort()).toEqual(MODEL_SPECS.map((s) => s.id).sort());
  });

  it("prices every adapter from its spec", () => {
    for (const spec of MODEL_SPECS) {
      const adapter = ALL_ADAPTERS.find((a) => a.id === spec.id);
      expect(adapter?.estimateCostUsd("draft"), spec.id).toBe(spec.costUsd);
    }
  });

  it("gives every submit id a poll root that prefixes it", () => {
    for (const s of MODEL_SPECS) {
      for (const id of [s.id, ...(s.aliases ?? [])]) {
        expect(id.startsWith(s.pollRoot), `${id} vs ${s.pollRoot}`).toBe(true);
      }
    }
  });

  it("exposes every submit id, aliases included, for the proxy allowlist", () => {
    for (const s of MODEL_SPECS) {
      expect(ALL_SUBMIT_IDS).toContain(s.id);
      for (const alias of s.aliases ?? []) expect(ALL_SUBMIT_IDS).toContain(alias);
    }
  });

  it("exposes deduplicated poll roots", () => {
    expect(new Set(POLL_ROOTS).size).toBe(POLL_ROOTS.length);
    for (const s of MODEL_SPECS) expect(POLL_ROOTS).toContain(s.pollRoot);
  });

  it("finds a spec by its id or any alias", () => {
    expect(specById("fal-ai/nano-banana-pro/edit")?.label).toBe("Nano Banana Pro");
    expect(specById("fal-ai/nano-banana-pro")?.label).toBe("Nano Banana Pro");
    expect(specById("fal-ai/not-a-model")).toBeUndefined();
  });
});

// ── F2: labels key on exact ids, so a new version can never inherit the old one's name ──
describe("labelFor", () => {
  it("labels every catalog model", () => {
    expect(labelFor("fal-ai/bytedance/seedream/v4.5/edit")).toBe("Seedream 4.5");
    expect(labelFor("fal-ai/nano-banana-pro/edit")).toBe("Nano Banana Pro");
    expect(labelFor("fal-ai/nano-banana-pro")).toBe("Nano Banana Pro");
    expect(labelFor("fal-ai/ideogram/v2")).toBe("Ideogram v2");
  });

  it("never gives a newer version the incumbent's name", () => {
    expect(labelFor("fal-ai/bytedance/seedream/v5/pro/edit")).not.toBe("Seedream 4.5");
    expect(labelFor("fal-ai/ideogram/v3")).not.toBe("Ideogram v2");
    expect(labelFor("fal-ai/nano-banana-2/edit")).not.toBe("Nano Banana Pro");
  });

  it("still renders something readable for an unknown or retired id", () => {
    expect(labelFor("fal-ai/bytedance/seedream/v5/pro/edit")).toBeTruthy();
    expect(labelFor("fal-ai/bytedance/seedream/v5/pro/edit")).not.toBe("edit");
  });
});
