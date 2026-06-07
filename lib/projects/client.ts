/** Browser-side helpers for project rename / trash / restore / permanent delete. */

export async function renameProject(projectId: string, title: string): Promise<string> {
  const res = await fetch(`/api/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "rename", title: title.trim() }),
  });
  if (!res.ok) throw new Error("failed to rename project");
  const data = (await res.json()) as { project: { title: string } };
  return data.project.title;
}

export async function trashProject(projectId: string): Promise<void> {
  const res = await fetch(`/api/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "trash" }),
  });
  if (!res.ok) throw new Error("failed to move project to trash");
}

export async function restoreProject(projectId: string): Promise<void> {
  const res = await fetch(`/api/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "restore" }),
  });
  if (!res.ok) throw new Error("failed to restore project");
}

export async function deleteProjectPermanent(projectId: string): Promise<void> {
  const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
  if (!res.ok) throw new Error("failed to delete project permanently");
}
