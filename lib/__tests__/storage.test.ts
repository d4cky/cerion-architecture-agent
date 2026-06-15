import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchWithRetry } from "../storage";

function okResponse(): Response {
  return new Response("ok", { status: 200 });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fetchWithRetry", () => {
  it("returns immediately on a first successful fetch (no retry)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal("fetch", fetchMock);

    const res = await fetchWithRetry("https://fal.example/img.png", 2, 0);

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries once after a transient failure, then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal("fetch", fetchMock);

    const res = await fetchWithRetry("https://fal.example/img.png", 2, 0);

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries on a non-OK HTTP status, then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("nope", { status: 503 }))
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal("fetch", fetchMock);

    const res = await fetchWithRetry("https://fal.example/img.png", 2, 0);

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws after exhausting all attempts, surfacing the last error", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNRESET"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchWithRetry("https://fal.example/img.png", 2, 0)).rejects.toThrow(
      /persistFromUrl: ECONNRESET/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports the failing HTTP status when every attempt is non-OK", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("nope", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchWithRetry("https://fal.example/img.png", 3, 0)).rejects.toThrow(
      /fetch failed 502/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
