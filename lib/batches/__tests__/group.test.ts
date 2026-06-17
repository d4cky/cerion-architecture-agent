import { describe, it, expect } from "vitest";
import { groupBatches, type BatchGroupRow } from "@/lib/batches/group";

function row(p: Partial<BatchGroupRow>): BatchGroupRow {
  return {
    id: "v1",
    project_id: "p1",
    batch_id: "b1",
    feedback_text: "warm the lighting",
    resolution: "draft",
    qc_score: 0.9,
    created_at: "2026-06-17T10:00:00Z",
    project_title: "Project 1",
    signedUrl: "https://example.com/v1.png",
    ...p,
  };
}

describe("groupBatches", () => {
  it("returns nothing for no rows", () => {
    expect(groupBatches([])).toEqual([]);
  });

  it("groups rows by batch_id with count and items", () => {
    const out = groupBatches([
      row({ id: "v1", batch_id: "b1" }),
      row({ id: "v2", batch_id: "b1" }),
      row({ id: "v3", batch_id: "b2" }),
    ]);
    expect(out).toHaveLength(2);
    const b1 = out.find((e) => e.batchId === "b1")!;
    expect(b1.count).toBe(2);
    expect(b1.items.map((i) => i.id)).toEqual(["v1", "v2"]);
    expect(b1.brief).toBe("warm the lighting");
  });

  it("de-duplicates project titles and counts multiple projects", () => {
    const out = groupBatches([
      row({ id: "v1", project_id: "p1", project_title: "One" }),
      row({ id: "v2", project_id: "p1", project_title: "One" }),
      row({ id: "v3", project_id: "p2", project_title: "Two" }),
    ]);
    expect(out[0].projectTitles).toEqual(["One", "Two"]);
  });

  it("uses the newest timestamp in the batch as createdAt", () => {
    const out = groupBatches([
      row({ id: "v1", created_at: "2026-06-17T10:00:00Z" }),
      row({ id: "v2", created_at: "2026-06-17T11:30:00Z" }),
    ]);
    expect(out[0].createdAt).toBe("2026-06-17T11:30:00Z");
  });

  it("sorts batches newest first", () => {
    const out = groupBatches([
      row({ id: "a", batch_id: "old", created_at: "2026-06-10T10:00:00Z" }),
      row({ id: "b", batch_id: "new", created_at: "2026-06-16T10:00:00Z" }),
    ]);
    expect(out.map((e) => e.batchId)).toEqual(["new", "old"]);
  });

  it("defaults brief and resolution when null", () => {
    const out = groupBatches([row({ feedback_text: null, resolution: null })]);
    expect(out[0].brief).toBe("");
    expect(out[0].resolution).toBe("draft");
  });
});
