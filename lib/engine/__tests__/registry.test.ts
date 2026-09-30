import { describe, it, expect } from "vitest";
import { MODEL_SPECS, specById, specsFor, labelFor, ENHANCE_STEP, type ModelSpec } from "../models/registry";
import { ALL_ADAPTERS } from "../adapters";
import { MODEL_ROUTES, requestFor } from "../providers/catalog";

describe("model registry", () => {
  it("gives every spec a unique canonical id", () => {
    const ids = MODEL_SPECS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keys every model by a neutral slug — never a provider path", () => {
    for (const s of MODEL_SPECS) expect(s.id, s.id).toMatch(/^[a-z0-9][a-z0-9.-]*$/);
    expect(ENHANCE_STEP.id).toMatch(/^[a-z0-9][a-z0-9.-]*$/);
  });

  it("is the single source for the adapter list", () => {
    expect(ALL_ADAPTERS.map((a) => a.id).sort()).toEqual(MODEL_SPECS.map((s) => s.id).sort());
  });

  it("prices every adapter in credits from its spec — and never carries our dollar cost", () => {
    for (const spec of MODEL_SPECS) {
      const adapter = ALL_ADAPTERS.find((a) => a.id === spec.id);
      expect(adapter?.estimateCredits(), spec.id).toBe(spec.credits);
      expect(spec, spec.id).not.toHaveProperty("costUsd");
    }
  });

  it("finds a spec by its exact key only", () => {
    expect(specById("nano-banana-pro")?.label).toBe("Nano Banana Pro");
    expect(specById("nano-banana")).toBeUndefined();
    expect(specById("not-a-model")).toBeUndefined();
  });
});

// The browser-safe registry and the server-only catalog must describe the same models.
describe("provider catalog", () => {
  it("routes every model in the registry, and nothing else", () => {
    expect(Object.keys(MODEL_ROUTES).sort()).toEqual(MODEL_SPECS.map((s) => s.id).sort());
  });

  it("builds a concrete request for every model", () => {
    for (const s of MODEL_SPECS) {
      const req = requestFor(s.id, {
        instruction: "x",
        inputType: "photoreal_edit",
        mode: "cost",
        resolution: "draft",
        sourceImageUrl: "https://cdn.example.com/src.png",
        maskImageUrl: "https://cdn.example.com/mask.png",
      });
      expect(req.endpoint, s.id).toBeTruthy();
      expect(req.input.prompt, s.id).toBe("x");
    }
  });

  it("throws on a key it doesn't know", () => {
    expect(() => requestFor("not-a-model", { instruction: "x", inputType: "photoreal_edit", mode: "cost", resolution: "draft" })).toThrow();
  });
});

// ── F2: labels key on exact ids, so a new version can never inherit the old one's name ──
describe("labelFor", () => {
  it("labels every catalog model", () => {
    expect(labelFor("seedream-4.5")).toBe("Seedream 4.5");
    expect(labelFor("nano-banana-pro")).toBe("Nano Banana Pro");
    expect(labelFor("ideogram-v2")).toBe("Ideogram v2");
    expect(labelFor("structural-lines")).toBe("Structural Lines");
  });

  it("labels the 4K enhance step", () => {
    expect(labelFor(ENHANCE_STEP.id)).toBe("4K Enhance");
  });

  it("never gives a newer version the incumbent's name", () => {
    expect(labelFor("seedream-5-pro")).not.toBe("Seedream 4.5");
    expect(labelFor("ideogram-v3")).not.toBe("Ideogram v2");
    expect(labelFor("nano-banana-2")).not.toBe("Nano Banana Pro");
  });

  it("renders a legacy path-shaped id by its last meaningful segment, never its host path", () => {
    expect(labelFor("vendor/bytedance/seedream/v5/pro/edit")).toBe("pro");
    expect(labelFor("vendor/clarity-upscaler")).toBe("clarity-upscaler");
    expect(labelFor("vendor/nano-banana-pro/edit")).not.toContain("/");
  });
});

// ── F3: a retired model leaves the picker but keeps labelling its historical renders ──
describe("retired models", () => {
  const retired: ModelSpec = { ...MODEL_SPECS[0], id: "retired-model", status: "retired" };
  const live: ModelSpec = { ...MODEL_SPECS[0], id: "live-model", status: "stable" };

  it("is never offered for selection", () => {
    expect(specsFor("photoreal_edit", true, [retired])).toEqual([]);
  });

  it("does not hide the models that are still live", () => {
    expect(specsFor("photoreal_edit", true, [retired, live]).map((s) => s.id)).toEqual(["live-model"]);
  });

  it("every shipped model is currently selectable", () => {
    expect(MODEL_SPECS.every((s) => s.status !== "retired")).toBe(true);
  });
});
