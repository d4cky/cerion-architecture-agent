import { describe, it, expect, vi, afterEach } from "vitest";
import { renameProject, trashProject, restoreProject, deleteProjectPermanent } from "../client";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(impl: (url: string, init?: RequestInit) => unknown) {
  const mock = vi.fn(impl);
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("projects/client", () => {
  it("renameProject PATCHes a trimmed title and returns the server title", async () => {
    const mock = stubFetch(async () => ({ ok: true, json: async () => ({ project: { title: "Clean" } }) }));
    const title = await renameProject("p1", "  Clean  ");
    expect(title).toBe("Clean");
    const [url, init] = mock.mock.calls[0];
    expect(url).toBe("/api/projects/p1");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({ action: "rename", title: "Clean" });
  });

  it("trashProject and restoreProject send the right action", async () => {
    const mock = stubFetch(async () => ({ ok: true }));
    await trashProject("p2");
    await restoreProject("p2");
    expect(JSON.parse(mock.mock.calls[0][1]?.body as string)).toEqual({ action: "trash" });
    expect(JSON.parse(mock.mock.calls[1][1]?.body as string)).toEqual({ action: "restore" });
  });

  it("deleteProjectPermanent issues a DELETE", async () => {
    const mock = stubFetch(async () => ({ ok: true }));
    await deleteProjectPermanent("p3");
    expect(mock.mock.calls[0][0]).toBe("/api/projects/p3");
    expect(mock.mock.calls[0][1]?.method).toBe("DELETE");
  });

  it("each helper throws when the response is not ok", async () => {
    stubFetch(async () => ({ ok: false, json: async () => ({}) }));
    await expect(renameProject("p", "t")).rejects.toThrow(/rename/);
    await expect(trashProject("p")).rejects.toThrow(/trash/);
    await expect(restoreProject("p")).rejects.toThrow(/restore/);
    await expect(deleteProjectPermanent("p")).rejects.toThrow(/delete/);
  });
});
