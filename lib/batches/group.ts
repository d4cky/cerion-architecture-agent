export interface BatchHistoryItem {
  id: string;
  projectId: string;
  projectTitle: string;
  qcScore: number | null;
  signedUrl: string;
}

export interface BatchHistoryEntry {
  batchId: string;
  createdAt: string;
  brief: string;
  resolution: string;
  count: number;
  projectTitles: string[];
  items: BatchHistoryItem[];
}

export interface BatchGroupRow {
  id: string;
  project_id: string;
  batch_id: string;
  feedback_text: string | null;
  resolution: string | null;
  qc_score: number | null;
  created_at: string;
  project_title: string;
  signedUrl: string;
}

/**
 * Group already-signed batch rows into history entries keyed by batch_id, newest
 * first. Pure so it can be unit-tested without Supabase. `createdAt` is the
 * newest timestamp in the batch; `projectTitles` is de-duplicated.
 */
export function groupBatches(rows: BatchGroupRow[]): BatchHistoryEntry[] {
  const map = new Map<string, BatchHistoryEntry>();
  for (const r of rows) {
    let entry = map.get(r.batch_id);
    if (!entry) {
      entry = {
        batchId: r.batch_id,
        createdAt: r.created_at,
        brief: r.feedback_text ?? "",
        resolution: r.resolution ?? "draft",
        count: 0,
        projectTitles: [],
        items: [],
      };
      map.set(r.batch_id, entry);
    }
    entry.items.push({
      id: r.id,
      projectId: r.project_id,
      projectTitle: r.project_title,
      qcScore: r.qc_score,
      signedUrl: r.signedUrl,
    });
    entry.count += 1;
    if (!entry.projectTitles.includes(r.project_title)) entry.projectTitles.push(r.project_title);
    if (r.created_at > entry.createdAt) entry.createdAt = r.created_at;
  }
  return [...map.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
