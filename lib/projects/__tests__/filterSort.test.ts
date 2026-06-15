import { describe, it, expect } from "vitest";
import { filterAndSortProjects } from "../filterSort";

const P = [
  { title: "Brutalist Villa", created_at: "2026-01-03T00:00:00Z" },
  { title: "Glass Tower", created_at: "2026-01-01T00:00:00Z" },
  { title: "alpine cabin", created_at: "2026-01-02T00:00:00Z" },
];

describe("filterAndSortProjects", () => {
  it("sorts newest first by default", () => {
    expect(filterAndSortProjects(P, "", "newest").map((p) => p.title)).toEqual([
      "Brutalist Villa",
      "alpine cabin",
      "Glass Tower",
    ]);
  });

  it("sorts oldest first", () => {
    expect(filterAndSortProjects(P, "", "oldest").map((p) => p.title)[0]).toBe("Glass Tower");
  });

  it("sorts by name case-insensitively", () => {
    expect(filterAndSortProjects(P, "", "name").map((p) => p.title)).toEqual([
      "alpine cabin",
      "Brutalist Villa",
      "Glass Tower",
    ]);
  });

  it("filters by title query case-insensitively", () => {
    expect(filterAndSortProjects(P, "tower", "newest").map((p) => p.title)).toEqual(["Glass Tower"]);
    expect(filterAndSortProjects(P, "VILLA", "newest")).toHaveLength(1);
  });

  it("does not mutate the input array", () => {
    const copy = [...P];
    filterAndSortProjects(P, "", "name");
    expect(P).toEqual(copy);
  });
});
