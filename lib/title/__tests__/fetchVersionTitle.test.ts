import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchVersionTitle } from "../fetchVersionTitle";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(jsons: Array<Record<string, unknown>>) {
  let i = 0;
  const mock = vi.fn(async (_url: string) => ({ json: async () => jsons[Math.min(i++, jsons.length - 1)] }));
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("fetchVersionTitle", () => {
  it("returns the title on the first successful response", async () => {
    const mock = stubFetch([{ title: "Sunny Loft" }]);
    expect(await fetchVersionTitle("v1", { delayMs: 0 })).toBe("Sunny Loft");
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0][0]).toBe("/api/versions/v1/title");
  });

  it("retries until a title appears", async () => {
    const mock = stubFetch([{}, {}, { title: "Later" }]);
    expect(await fetchVersionTitle("v1", { retries: 5, delayMs: 0 })).toBe("Later");
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("returns null after exhausting retries", async () => {
    const mock = stubFetch([{}]);
    expect(await fetchVersionTitle("v1", { retries: 3, delayMs: 0 })).toBeNull();
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("bails out early on a terminal error without retrying", async () => {
    const mock = stubFetch([{ error: "schema_outdated" }]);
    expect(await fetchVersionTitle("v1", { retries: 5, delayMs: 0 })).toBeNull();
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("tolerates a body that isn't JSON", async () => {
    const mock = vi.fn(async () => ({ json: async () => { throw new Error("bad json"); } }));
    vi.stubGlobal("fetch", mock);
    expect(await fetchVersionTitle("v1", { retries: 2, delayMs: 0 })).toBeNull();
  });
});
