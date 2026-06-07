/** Client-side title fetch with retries — server may still be generating after save. */
export async function fetchVersionTitle(
  versionId: string,
  opts?: { retries?: number; delayMs?: number },
): Promise<string | null> {
  const retries = opts?.retries ?? 4;
  const delayMs = opts?.delayMs ?? 1200;

  for (let attempt = 0; attempt < retries; attempt++) {
    const r = await fetch(`/api/versions/${versionId}/title`, { method: "POST" });
    const data = (await r.json().catch(() => ({}))) as { title?: string | null; error?: string };
    if (data.title) return data.title;
    if (data.error === "schema_outdated" || data.error === "title_unavailable") return null;
    if (attempt < retries - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
    }
  }
  return null;
}
