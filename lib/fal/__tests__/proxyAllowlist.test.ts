import { describe, it, expect } from "vitest";
import { isFalProxyTargetAllowed, isFalModelTarget } from "../proxyAllowlist";

describe("isFalProxyTargetAllowed", () => {
  it("allows Ideogram v2 submit and queue status/result URLs", () => {
    expect(
      isFalProxyTargetAllowed("https://queue.fal.run/fal-ai/ideogram/v2"),
    ).toBe(true);
    expect(
      isFalProxyTargetAllowed(
        "https://queue.fal.run/fal-ai/ideogram/requests/abc123/status",
      ),
    ).toBe(true);
    expect(
      isFalProxyTargetAllowed(
        "https://queue.fal.run/fal-ai/ideogram/requests/abc123",
      ),
    ).toBe(true);
  });

  it("allows Seedream truncated queue URLs", () => {
    expect(
      isFalProxyTargetAllowed(
        "https://queue.fal.run/fal-ai/bytedance/requests/abc123/status",
      ),
    ).toBe(true);
  });

  it("allows Nano Banana Pro submit and queue URLs", () => {
    expect(
      isFalProxyTargetAllowed("https://queue.fal.run/fal-ai/nano-banana-pro"),
    ).toBe(true);
    expect(
      isFalProxyTargetAllowed(
        "https://queue.fal.run/fal-ai/nano-banana-pro/requests/abc123",
      ),
    ).toBe(true);
  });

  it("allows fal rest token and storage paths", () => {
    expect(isFalProxyTargetAllowed("https://rest.fal.ai/tokens/")).toBe(true);
    expect(
      isFalProxyTargetAllowed("https://rest.fal.ai/storage/upload/initiate"),
    ).toBe(true);
  });

  it("blocks unknown models and non-fal hosts", () => {
    expect(
      isFalProxyTargetAllowed("https://queue.fal.run/fal-ai/flux/dev"),
    ).toBe(false);
    expect(isFalProxyTargetAllowed("https://evil.example.com/fal-ai/ideogram/v2")).toBe(
      false,
    );
    expect(isFalProxyTargetAllowed(null)).toBe(false);
  });
});

describe("isFalModelTarget (billable submit vs free plumbing)", () => {
  it("is true for a model generation submit", () => {
    expect(isFalModelTarget("https://queue.fal.run/fal-ai/nano-banana-pro/edit")).toBe(true);
    expect(isFalModelTarget("https://queue.fal.run/fal-ai/bytedance/seedream/v4.5/edit")).toBe(true);
    expect(isFalModelTarget("https://queue.fal.run/fal-ai/ideogram/v2")).toBe(true);
  });

  it("is false for fal REST plumbing (tokens, storage upload)", () => {
    expect(isFalModelTarget("https://rest.fal.ai/tokens/")).toBe(false);
    expect(isFalModelTarget("https://rest.fal.ai/storage/upload/initiate")).toBe(false);
  });

  it("is false for disallowed / non-fal targets", () => {
    expect(isFalModelTarget("https://evil.example.com/fal-ai/ideogram/v2")).toBe(false);
    expect(isFalModelTarget(null)).toBe(false);
  });
});

// ── A0: exact-model matching ──────────────────────────────────────────────────
// The old `pathname.includes(prefix)` matching admitted anything sharing a prefix with a
// catalog model — including the LoRA training endpoint and newer, pricier model versions,
// which the proxy then booked at a catalog model's price.
describe("exact-model matching (loose prefixes closed)", () => {
  const url = (path: string) => `https://queue.fal.run/${path}`;

  it("blocks the LoRA training endpoint that shares the flux-lora prefix", () => {
    expect(isFalProxyTargetAllowed(url("fal-ai/flux-lora-general-training"))).toBe(false);
    expect(isFalModelTarget(url("fal-ai/flux-lora-general-training"))).toBe(false);
  });

  it("blocks newer model versions that are not in the catalog", () => {
    expect(isFalProxyTargetAllowed(url("fal-ai/bytedance/seedream/v5/pro/edit"))).toBe(false);
    expect(isFalProxyTargetAllowed(url("fal-ai/bytedance/seedream/v5/lite/edit"))).toBe(false);
    expect(isFalProxyTargetAllowed(url("fal-ai/nano-banana-2/edit"))).toBe(false);
    expect(isFalProxyTargetAllowed(url("fal-ai/ideogram/v3"))).toBe(false);
  });

  it("blocks arbitrary models sharing an allowed owner prefix", () => {
    expect(isFalProxyTargetAllowed(url("fal-ai/bytedance/video-model-xyz"))).toBe(false);
    expect(isFalProxyTargetAllowed(url("fal-ai/nano-banana-pro-unreleased"))).toBe(false);
  });

  it("allows every catalog model's submit id", () => {
    for (const id of [
      "fal-ai/nano-banana-pro",
      "fal-ai/nano-banana-pro/edit",
      "fal-ai/bytedance/seedream/v4.5/edit",
      "fal-ai/ideogram/v2",
      "fal-ai/flux-control-lora-canny",
      "fal-ai/flux-control-lora-depth",
      "fal-ai/flux-lora-fill",
    ]) {
      expect(isFalProxyTargetAllowed(url(id)), id).toBe(true);
      expect(isFalModelTarget(url(id)), id).toBe(true);
    }
  });

  it("allows every catalog model's queue poll paths", () => {
    for (const root of [
      "fal-ai/nano-banana-pro",
      "fal-ai/bytedance",
      "fal-ai/ideogram",
      "fal-ai/flux-control-lora-canny",
      "fal-ai/flux-control-lora-depth",
      "fal-ai/flux-lora-fill",
    ]) {
      expect(isFalProxyTargetAllowed(url(`${root}/requests/abc123`)), root).toBe(true);
      expect(isFalProxyTargetAllowed(url(`${root}/requests/abc123/status`)), root).toBe(true);
    }
  });

  it("does not book spend for a queue poll path", () => {
    expect(isFalModelTarget(url("fal-ai/ideogram/requests/abc123"))).toBe(false);
    expect(isFalModelTarget(url("fal-ai/bytedance/requests/abc123/status"))).toBe(false);
  });
});
