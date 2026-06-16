"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { orchestrate } from "@/lib/engine/orchestrator";
import { runBatch, BatchOverBudget, type CardStatus } from "@/lib/board/runner";
import { estimateLoopCost } from "@/lib/engine/adapters";
import type { InputType, Resolution } from "@/lib/engine/types";
import type { RenderVersion } from "@/lib/db/types";

// The revise model used across the batch — pinned so the cost preflight matches what runs.
const REVISE_MODEL = "fal-ai/nano-banana-pro/edit";

interface ProjectRow {
  id: string;
  title: string;
  input_kind: InputType;
  render_versions: [{ count: number }] | [];
  thumbnailUrl?: string;
}

interface ProjectResult {
  status: CardStatus;
  failReason?: string;
  imageUrl?: string;
  qcScore?: number;
}

async function fetchProjects(): Promise<ProjectRow[]> {
  const res = await fetch("/api/projects");
  if (!res.ok) throw new Error("failed to load projects");
  return ((await res.json()) as { projects: ProjectRow[] }).projects;
}

/** Latest ready version (with image) for a project — the parent we revise on top of. */
async function latestVersion(projectId: string): Promise<RenderVersion | null> {
  const res = await fetch(`/api/projects/${projectId}`);
  if (!res.ok) throw new Error("project_fetch_failed");
  const { versions } = (await res.json()) as { versions: RenderVersion[] };
  const ready = versions.filter((v) => v.status === "ready" && v.signedUrl && v.image_url);
  return ready[ready.length - 1] ?? null;
}

export default function BatchPage() {
  const { data: projects, isLoading, error } = useQuery({ queryKey: ["projects", "active"], queryFn: fetchProjects });

  const [selected, setSelected] = useState<string[]>([]);
  const [brief, setBrief] = useState("");
  const [resolution, setResolution] = useState<Resolution>("draft");
  const [geometryLock, setGeometryLock] = useState(true);
  const [running, setRunning] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, ProjectResult>>({});

  const eligible = useMemo(
    () => (projects ?? []).filter((p) => (p.render_versions[0]?.count ?? 0) > 0),
    [projects],
  );

  // Cost preflight, shown live as the selection / resolution changes.
  const perProjectCost = estimateLoopCost({ modelIds: [REVISE_MODEL], resolution });
  const estCost = perProjectCost * selected.length;

  const done = Object.values(results).filter((r) => r.status === "done").length;
  const failed = Object.entries(results).filter(([, r]) => r.status === "failed");

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }
  function selectAll() {
    setSelected(selected.length === eligible.length ? [] : eligible.map((p) => p.id));
  }
  function setResult(id: string, patch: Partial<ProjectResult>) {
    setResults((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } as ProjectResult }));
  }

  async function runFor(ids: string[]) {
    if (!brief.trim() || ids.length === 0 || running) return;
    setRunning(true);
    setBudgetError(null);
    setResults((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, { status: "idle" as CardStatus }])) }));

    const batchId = crypto.randomUUID();
    const specs = ids.map((id) => ({ id, label: id, modelIds: [REVISE_MODEL], resolution }));

    try {
      await runBatch(
        specs,
        async (spec) => {
          const project = eligible.find((p) => p.id === spec.id);
          if (!project) throw new Error("project_missing");
          const parent = await latestVersion(spec.id);
          if (!parent?.signedUrl) throw new Error("no_source_render");

          const out = await orchestrate({
            instruction: brief.trim(),
            inputType: project.input_kind,
            mode: "quality",
            resolution,
            sourceImageUrl: parent.signedUrl,
            geometryLock,
            models: [REVISE_MODEL],
          });

          const best = out.winner ?? out.candidates[0];
          if (!best) throw new Error(out.failures?.[0] ?? "all_models_failed");

          const rec = await fetch("/api/versions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              projectId: spec.id,
              parentVersionId: parent.id,
              instruction: brief.trim(),
              modelUsed: best.modelId,
              qcScore: best.qc.score,
              falImageUrl: best.imageUrl,
              costUsd: out.totalCostUsd,
              passedThreshold: out.passedThreshold,
              resolution,
              batchId,
              source: "revise",
              isWinner: true,
            }),
          });
          if (!rec.ok) throw new Error("save_failed");
          const saved = (await rec.json()) as RenderVersion & { signedUrl?: string };
          setResult(spec.id, { imageUrl: saved.signedUrl, qcScore: best.qc.score });
        },
        (update) => setResult(update.cardId, { status: update.status, failReason: update.failReason }),
        { concurrency: 2 },
      );
    } catch (e) {
      if (e instanceof BatchOverBudget) {
        setBudgetError(
          `This batch would cost about $${e.batchEstimate.toFixed(2)} and exceed today's $${e.cap.toFixed(2)} cap (already spent $${e.todaySpend.toFixed(2)}). Deselect a few projects and try again.`,
        );
      } else {
        setBudgetError("Something went wrong starting the batch. Try again.");
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className="mx-auto max-w-[1100px] animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600">Batch render</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Batch render</h1>
      <p className="mt-1 text-sm text-neutral-500">Apply one brief across multiple projects in a single run.</p>

      {isLoading && <p className="mt-7 text-sm text-neutral-500">Loading projects…</p>}
      {error && (
        <p className="mt-7 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Could not load projects.</p>
      )}

      {projects && eligible.length === 0 && (
        <div className="mt-7 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-3xl text-neutral-400">⚡</div>
          <h2 className="text-lg font-medium text-neutral-800">No projects with renders yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">Batch render revises existing renders. Generate at least one render in a project first.</p>
        </div>
      )}

      {eligible.length > 0 && (
        <>
          {/* Brief */}
          <div className="mt-7 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
            <label className="text-sm font-semibold text-neutral-700">Brief</label>
            <p className="mb-2 text-xs text-neutral-500">Applied to the latest render of every selected project.</p>
            <textarea
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              rows={3}
              disabled={running}
              placeholder="e.g. Warm the lighting to golden hour and add greenery to the foreground."
              className="w-full rounded-lg border border-neutral-300 p-3 text-sm outline-none focus:border-neutral-400 disabled:bg-neutral-50"
            />
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-neutral-600">
                Resolution
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as Resolution)}
                  disabled={running}
                  className="rounded-lg border border-neutral-300 px-2 py-1.5 text-sm"
                >
                  <option value="draft">Draft</option>
                  <option value="final">Final</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-neutral-600">
                <input type="checkbox" checked={geometryLock} onChange={(e) => setGeometryLock(e.target.checked)} disabled={running} />
                Lock geometry
              </label>
            </div>
          </div>

          {budgetError && (
            <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{budgetError}</p>
          )}

          {/* Action bar */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button type="button" onClick={selectAll} disabled={running} className="text-sm font-medium text-neutral-600 underline-offset-2 hover:underline disabled:opacity-40">
                {selected.length === eligible.length ? "Clear all" : "Select all"}
              </button>
              <span className="text-sm text-neutral-400">·</span>
              <span className="text-sm text-neutral-500">
                {selected.length} selected · est. <span className="font-medium text-neutral-700 tabular-nums">${estCost.toFixed(2)}</span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              {failed.length > 0 && !running && (
                <button
                  type="button"
                  onClick={() => runFor(failed.map(([id]) => id))}
                  className="min-h-[44px] rounded-lg border border-neutral-300 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Retry {failed.length} failed
                </button>
              )}
              <button
                type="button"
                onClick={() => runFor(selected)}
                disabled={running || !brief.trim() || selected.length === 0}
                className="min-h-[44px] rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-transform hover:bg-neutral-800 active:scale-[0.98] disabled:opacity-40"
              >
                {running ? `Running… ${done}/${selected.length}` : `Render ${selected.length || ""} ${selected.length === 1 ? "project" : "projects"}`.trim()}
              </button>
            </div>
          </div>

          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {eligible.map((p) => {
              const r = results[p.id];
              const isSel = selected.includes(p.id);
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-3 rounded-xl border bg-white p-4 transition-colors ${
                    isSel ? "border-neutral-900" : "border-neutral-200"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSel}
                    disabled={running}
                    onChange={() => toggle(p.id)}
                    className="h-4 w-4 shrink-0"
                  />
                  {(() => {
                    // Before a run, show the project's latest render (what the brief revises);
                    // after, show the freshly generated result.
                    const thumb = r?.imageUrl ?? p.thumbnailUrl;
                    return thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded bg-neutral-100 text-xs font-semibold text-neutral-400">
                        {p.title.charAt(0).toUpperCase() || "?"}
                      </span>
                    );
                  })()}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-neutral-800">{p.title}</p>
                    {r?.status === "done" ? (
                      <Link href={`/projects/${p.id}`} className="text-xs font-medium text-neutral-500 hover:text-neutral-800">
                        Open project →
                      </Link>
                    ) : (
                      (() => {
                        const c = p.render_versions[0]?.count ?? 0;
                        return <p className="text-xs text-neutral-400">{c} render{c !== 1 ? "s" : ""}</p>;
                      })()
                    )}
                  </div>
                  {r && <StatusBadge result={r} />}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}

function StatusBadge({ result }: { result: ProjectResult }) {
  const map: Record<CardStatus, { label: string; cls: string }> = {
    idle: { label: "Queued", cls: "bg-neutral-100 text-neutral-500" },
    queued: { label: "Queued", cls: "bg-neutral-100 text-neutral-500" },
    generating: { label: "Rendering…", cls: "bg-blue-50 text-blue-700" },
    done: { label: result.qcScore != null ? `Done · QC ${Math.round(result.qcScore * 100)}%` : "Done", cls: "bg-green-50 text-green-700" },
    failed: { label: "Failed", cls: "bg-red-50 text-red-700" },
  };
  const s = map[result.status];
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${s.cls}`} title={result.failReason}>
      {s.label}
    </span>
  );
}
