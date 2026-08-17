import { describe, it, expect } from "vitest";
import { retryUrl, retryDelayMs } from "../imageLoadRetry";

describe("retryUrl", () => {
  it("returns the URL unchanged on the first attempt", () => {
    expect(retryUrl("https://cdn.example.com/a.png", 0)).toBe("https://cdn.example.com/a.png");
  });

  it("appends a cache-busting param on retry", () => {
    expect(retryUrl("https://cdn.example.com/a.png", 1)).toBe("https://cdn.example.com/a.png?cb=1");
  });

  it("gives each attempt a distinct cache key", () => {
    const first = retryUrl("https://cdn.example.com/a.png", 1);
    const second = retryUrl("https://cdn.example.com/a.png", 2);
    expect(first).not.toBe(second);
  });

  it("appends with & when the URL already has a query string", () => {
    expect(retryUrl("https://cdn.example.com/a.png?x=1", 1)).toBe("https://cdn.example.com/a.png?x=1&cb=1");
  });
});

describe("retryDelayMs", () => {
  it("increases with attempt number", () => {
    expect(retryDelayMs(1)).toBeLessThan(retryDelayMs(2));
    expect(retryDelayMs(2)).toBeLessThan(retryDelayMs(3));
  });
});
