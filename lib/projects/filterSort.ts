export type ProjectSort = "newest" | "oldest" | "name";

export interface SortableProject {
  title: string;
  created_at: string;
}

/** Filter projects by a title query and sort them — pure, so it's unit-testable. */
export function filterAndSortProjects<T extends SortableProject>(
  projects: T[],
  query: string,
  sort: ProjectSort,
): T[] {
  const q = query.trim().toLowerCase();
  const filtered = q ? projects.filter((p) => p.title.toLowerCase().includes(q)) : projects;
  const sorted = [...filtered].sort((a, b) => {
    if (sort === "name") return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    const da = new Date(a.created_at).getTime();
    const db = new Date(b.created_at).getTime();
    return sort === "oldest" ? da - db : db - da;
  });
  return sorted;
}
