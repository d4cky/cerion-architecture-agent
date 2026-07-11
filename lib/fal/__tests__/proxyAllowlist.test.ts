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
