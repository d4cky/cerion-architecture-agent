"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orchestrate } from "@/lib/engine/orchestrator";
import { runBatch, BatchOverBudget, type CardStatus } from "@/lib/board/runner";
import { estimateLoopCost } from "@/lib/engine/adapters";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { FolderBatchPanel } from "@/components/batch/FolderBatchPanel";
import ImageLightbox, { downloadImage, type LightboxImage } from "@/components/canvas/ImageLightbox";
import type { Resolution } from "@/lib/engine/types";
import type { RenderVersion } from "@/lib/db/types";
import type { RenderItem } from "@/app/api/renders/route";
import type { BatchHistoryEntry } from "@/app/api/batches/route";

// The revise model used across the batch — pinned so the cost preflight matches what runs.
const REVISE_MODEL = "fal-ai/nano-banana-pro/edit";

// Mirrors the engine: nanoResolutionParam maps draft -> 1K, final -> 4K (lib/engine/adapters.ts).
const RESOLUTION_OPTIONS: { value: Resolution; label: string; px: string; hint: string }[] = [
  { value: "draft", label: "Draft", px: "1K", hint: "Fast working render — best for iterating on a brief" },
  { value: "final", label: "Final", px: "4K", hint: "Full-resolution production render for delivery" },
];

interface RenderResult {
  status: CardStatus;
  failReason?: string;
  resultUrl?: string;
  qcScore?: number;
}

async function fetchRenders(): Promise<RenderItem[]> {
  const res = await fetch("/api/renders");
  if (!res.ok) throw new Error("failed to load renders");
  return ((await res.json()) as { renders: RenderItem[] }).renders;
}

async function fetchBatches(): Promise<BatchHistoryEntry[]> {
  const res = await fetch("/api/batches");
  if (!res.ok) throw new Error("failed to load batches");
  return ((await res.json()) as { batches: BatchHistoryEntry[] }).batches;
}

export default function BatchPage() {
  const queryClient = useQueryClient();
  const { data: renders, isLoading, error } = useQuery({ queryKey: ["renders"], queryFn: fetchRenders });
  const { data: batches } = useQuery({ queryKey: ["batches"], queryFn: fetchBatches });

  const [mode, setMode] = useState<"renders" | "folder">("renders");
  const [selected, setSelected] = useState<string[]>([]); // render ids, in pick order
  const [brief, setBrief] = useState("");
  const [resolution, setResolution] = useState<Resolution>("draft");
  const [geometryLock, setGeometryLock] = useState(true);
  const [projectFilter, setProjectFilter] = useState("all");
  const [running, setRunning] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, RenderResult>>({});
  const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(null);

  const byId = useMemo(() => new Map((renders ?? []).map((r) => [r.id, r])), [renders]);

  const projectOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of renders ?? []) if (!seen.has(r.projectId)) seen.set(r.projectId, r.projectTitle);
    return [...seen.entries()];
  }, [renders]);

  const pickerRenders = useMemo(
    () => (renders ?? []).filter((r) => projectFilter === "all" || r.projectId === projectFilter),
    [renders, projectFilter],
  );

  // Selected renders grouped by project — the "group" the brief applies to.
  const groups = useMemo(() => {
    const map = new Map<string, { title: string; items: RenderItem[] }>();
    for (const id of selected) {
      const r = byId.get(id);
      if (!r) continue;
      const g = map.get(r.projectId) ?? { title: r.projectTitle, items: [] };
      g.items.push(r);
      map.set(r.projectId, g);
    }
    return [...map.values()];
  }, [selected, byId]);

  const perRenderCost = estimateLoopCost({ modelIds: [REVISE_MODEL], resolution });
  const estCost = perRenderCost * selected.length;
  const done = Object.values(results).filter((r) => r.status === "done").length;
  const failed = Object.entries(results).filter(([, r]) => r.status === "failed");

  // Finished results grouped by project, pairing each original with its rendered output.
  const resultGroups = useMemo(() => {
    const map = new Map<string, { projectId: string; title: string; items: { r: RenderItem; resultUrl?: string; qc?: number }[] }>();
    for (const [id, res] of Object.entries(results)) {
      if (res.status !== "done" || !res.resultUrl) continue;
      const r = byId.get(id);
      if (!r) continue;
      const g = map.get(r.projectId) ?? { projectId: r.projectId, title: r.projectTitle, items: [] };
      g.items.push({ r, resultUrl: res.resultUrl, qc: res.qcScore });
      map.set(r.projectId, g);
    }
    return [...map.values()];
  }, [results, byId]);

  const allResultUrls = resultGroups.flatMap((g) => g.items.map((it) => it.resultUrl).filter((u): u is string => !!u));

  function openLightbox(images: LightboxImage[], index: number) {
    setLightbox({ images, index });
  }
  async function downloadAll() {
    for (let i = 0; i < allResultUrls.length; i++) {
      await downloadImage(allResultUrls[i], `batch-render-${i + 1}.png`);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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
          const parent = byId.get(spec.id);
          if (!parent) throw new Error("render_missing");

          const out = await orchestrate({
            instruction: brief.trim(),
            inputType: parent.inputKind,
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
              projectId: parent.projectId,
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
          setResults((prev) => ({ ...prev, [spec.id]: { ...prev[spec.id], resultUrl: saved.signedUrl, qcScore: best.qc.score } }));
        },
        (update) =>
          setResults((prev) => ({
            ...prev,
            [update.cardId]: { ...prev[update.cardId], status: update.status, failReason: update.failReason },
          })),
        { concurrency: 2 },
      );
    } catch (e) {
      if (e instanceof BatchOverBudget) {
        setBudgetError(
          `This group would cost about $${e.batchEstimate.toFixed(2)} and exceed today's $${e.cap.toFixed(2)} cap (already spent $${e.todaySpend.toFixed(2)}). Remove a few renders and try again.`,
        );
      } else {
        setBudgetError("Something went wrong starting the batch. Try again.");
      }
    } finally {
      setRunning(false);
      // New revisions landed — refresh history and the render picker.
      void queryClient.invalidateQueries({ queryKey: ["batches"] });
      void queryClient.invalidateQueries({ queryKey: ["renders"] });
    }
  }

  const resultsSection = resultGroups.length > 0 && (
    <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-neutral-900">Results</h2>
          <p className="mt-0.5 text-sm text-neutral-500">{allResultUrls.length} render{allResultUrls.length !== 1 ? "s" : ""} across {resultGroups.length} project{resultGroups.length !== 1 ? "s" : ""}</p>
        </div>
        {allResultUrls.length > 0 && (
          <button type="button" onClick={downloadAll} className="min-h-[40px] rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800">
            Download all ({allResultUrls.length})
          </button>
        )}
      </div>
      <div className="flex flex-col gap-6">
        {resultGroups.map((g) => {
          const originals: LightboxImage[] = g.items.map((it) => ({ url: it.r.signedUrl, title: it.r.title ?? g.title, subtitle: "Original", filename: `${g.title}-original.png` }));
          const rendered: LightboxImage[] = g.items.map((it) => ({ url: it.resultUrl!, title: it.r.title ?? g.title, subtitle: "Rendered", filename: `${g.title}-rendered.png` }));
          return (
            <div key={g.projectId} className="rounded-xl border border-neutral-200 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="truncate font-medium text-neutral-800">{g.title}</p>
                <Link href={`/projects/${g.projectId}`} className="shrink-0 text-xs font-medium text-neutral-500 hover:text-neutral-800">Open project →</Link>
              </div>
              <div className="grid gap-5 md:grid-cols-2">
                <ResultColumn label="Original" tone="neutral" items={g.items.map((it) => ({ url: it.r.signedUrl }))} onOpen={(i) => openLightbox(originals, i)} />
                <ResultColumn label="Rendered" tone="green" items={g.items.map((it) => ({ url: it.resultUrl!, qc: it.qc }))} onOpen={(i) => openLightbox(rendered, i)} onDownload={(i) => downloadImage(rendered[i].url, rendered[i].filename ?? "render.png")} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <main className="mx-auto w-full animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600">Batch render</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Batch render</h1>
      <p className="mt-1 text-sm text-neutral-500">
        {mode === "renders"
          ? "Pick renders from any project, group them, and apply one brief to the whole group."
          : "Point at an image folder — including subfolders — and apply one brief to every file automatically."}
      </p>

      {/* Source toggle: existing renders vs. a local image folder */}
      <div className="mt-4 inline-flex rounded-lg border border-neutral-200 bg-white p-0.5 shadow-sm">
        {([["renders", "From projects"], ["folder", "From folder"]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMode(key)}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
              mode === key ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "folder" && <FolderBatchPanel onOpenLightbox={(images, i) => openLightbox(images, i)} />}

      {/* Results surface right under the header once a run finishes — in eyesight. */}
      {mode === "renders" && resultsSection}

      {mode === "renders" && isLoading && (
        <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}
      {mode === "renders" && error && <p className="mt-7 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Could not load renders.</p>}

      {mode === "renders" && renders && renders.length === 0 && (
        <div className="mt-7 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-3xl text-neutral-400">◻</div>
          <h2 className="text-lg font-medium text-neutral-800">No renders to batch yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">Generate at least one render, then come back to revise several at once.</p>
        </div>
      )}

      {mode === "renders" && renders && renders.length > 0 && (
        <div className="mt-7 grid gap-6 lg:grid-cols-[1fr_360px]">
          {/* Render picker */}
          <section>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-neutral-700">
                Choose renders <span className="text-neutral-400">({pickerRenders.length})</span>
              </h2>
              {projectOptions.length > 1 && (
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  aria-label="Filter by project"
                  className="min-h-[34px] max-w-[60%] rounded-lg border border-neutral-300 px-2 text-xs text-neutral-700 outline-none focus:border-neutral-400"
                >
                  <option value="all">All projects</option>
                  {projectOptions.map(([id, title]) => (
                    <option key={id} value={id}>{title}</option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {pickerRenders.map((r) => {
                const order = selected.indexOf(r.id);
                const isSel = order >= 0;
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={running}
                    onClick={() => toggle(r.id)}
                    className={`group relative overflow-hidden rounded-lg border text-left transition-all disabled:opacity-60 ${
                      isSel ? "border-neutral-900 ring-2 ring-neutral-900/10" : "border-neutral-200 hover:border-neutral-400"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.signedUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                    {isSel && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-[11px] font-semibold text-white">
                        {order + 1}
                      </span>
                    )}
                    {r.qcScore != null && (
                      <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        {Math.round(r.qcScore * 100)}%
                      </span>
                    )}
                    <span className="block truncate px-2 py-1 text-[11px] text-neutral-500">{r.projectTitle}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Group + brief panel */}
          <aside className="lg:sticky lg:top-6 lg:self-start">
            <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-neutral-700">Brief</h2>
              <p className="mb-2 text-xs text-neutral-500">Applied to every render in the group.</p>
              <textarea
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                rows={3}
                disabled={running}
                placeholder="e.g. Warm the lighting to golden hour and add greenery to the foreground."
                className="w-full rounded-lg border border-neutral-300 p-3 text-sm outline-none focus:border-neutral-400 disabled:bg-neutral-50"
              />
              <div className="mt-4">
                <p className="mb-1.5 text-xs font-medium text-neutral-500">Output resolution</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Output resolution">
                  {RESOLUTION_OPTIONS.map((opt) => {
                    const active = resolution === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={running}
                        onClick={() => setResolution(opt.value)}
                        className={`flex flex-col gap-0.5 rounded-lg border p-3 text-left transition-colors disabled:opacity-50 ${
                          active ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-sm font-semibold">
                          {opt.label}
                          <span className={`rounded px-1 py-0.5 text-[9px] font-bold tabular-nums ${active ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-500"}`}>{opt.px}</span>
                        </span>
                        <span className={`text-[11px] leading-snug ${active ? "text-white/70" : "text-neutral-500"}`}>{opt.hint}</span>
                      </button>
                    );
                  })}
                </div>
                <label className="mt-3 flex items-center gap-2 text-sm text-neutral-600">
                  <input type="checkbox" checked={geometryLock} onChange={(e) => setGeometryLock(e.target.checked)} disabled={running} />
                  Lock geometry
                  <span className="text-xs text-neutral-400">— keep building shape, only change what the brief says</span>
                </label>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-3 text-sm">
                <span className="text-neutral-500">{selected.length} render{selected.length !== 1 ? "s" : ""} in group</span>
                <span className="text-neutral-500">est. <span className="font-medium text-neutral-800 tabular-nums">${estCost.toFixed(2)}</span></span>
              </div>

              {budgetError && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{budgetError}</p>}

              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => runFor(selected)}
                  disabled={running || !brief.trim() || selected.length === 0}
                  className="min-h-[44px] w-full rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-transform hover:bg-neutral-800 active:scale-[0.98] disabled:opacity-40"
                >
                  {running ? `Rendering… ${done}/${selected.length}` : `Render group${selected.length ? ` (${selected.length})` : ""}`}
                </button>
                {selected.length > 0 && !running && (
                  <button type="button" onClick={() => setSelected([])} className="text-xs font-medium text-neutral-500 hover:text-neutral-800">
                    Clear group
                  </button>
                )}
                {failed.length > 0 && !running && (
                  <button type="button" onClick={() => runFor(failed.map(([id]) => id))} className="min-h-[40px] w-full rounded-lg border border-neutral-300 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                    Retry {failed.length} failed
                  </button>
                )}
              </div>
            </div>

            {/* The group, by project */}
            {groups.length > 0 && (
              <div className="mt-4 flex flex-col gap-4">
                {groups.map((g) => (
                  <div key={g.title} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
                    <p className="mb-2 truncate text-xs font-semibold uppercase tracking-wide text-neutral-400">{g.title}</p>
                    <div className="grid grid-cols-3 gap-2">
                      {g.items.map((r) => {
                        const res = results[r.id];
                        return (
                          <div key={r.id} className="relative overflow-hidden rounded-md">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={res?.resultUrl ?? r.signedUrl} alt="" className="aspect-square w-full object-cover" />
                            {res && <StatusOverlay result={res} />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {batches && batches.length > 0 && (
        <BatchHistory
          batches={batches}
          onOpen={(images, i) => openLightbox(images, i)}
          onDownloadAll={async (entry) => {
            for (let i = 0; i < entry.items.length; i++) {
              await downloadImage(entry.items[i].signedUrl, `${entry.items[i].projectTitle}-${i + 1}.png`);
            }
          }}
        />
      )}

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          onIndex={(i) => setLightbox((lb) => (lb ? { ...lb, index: i } : lb))}
          onClose={() => setLightbox(null)}
        />
      )}
    </main>
  );
}

function BatchHistory({
  batches,
  onOpen,
  onDownloadAll,
}: {
  batches: BatchHistoryEntry[];
  onOpen: (images: LightboxImage[], index: number) => void;
  onDownloadAll: (entry: BatchHistoryEntry) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section className="mt-10 border-t border-neutral-200 pt-8">
      <h2 className="text-lg font-semibold tracking-tight text-neutral-900">Batch history</h2>
      <p className="mt-0.5 text-sm text-neutral-500">{batches.length} past run{batches.length !== 1 ? "s" : ""}</p>

      <ul className="mt-5 flex flex-col gap-3">
        {batches.map((b) => {
          const expanded = openId === b.batchId;
          const images: LightboxImage[] = b.items.map((it) => ({ url: it.signedUrl, title: it.projectTitle, subtitle: b.brief, filename: `${it.projectTitle}.png` }));
          return (
            <li key={b.batchId} className="rounded-xl border border-neutral-200 bg-white shadow-sm">
              <button type="button" onClick={() => setOpenId(expanded ? null : b.batchId)} className="flex w-full items-center gap-4 p-4 text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.items[0]?.signedUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-neutral-800">{b.brief || "(no brief)"}</p>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {new Date(b.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    {" · "}{b.count} render{b.count !== 1 ? "s" : ""}
                    {" · "}{b.projectTitles.slice(0, 2).join(", ")}{b.projectTitles.length > 2 ? ` +${b.projectTitles.length - 2}` : ""}
                    {" · "}{b.resolution === "final" ? "4K" : "1K"}
                  </p>
                </div>
                <span className="shrink-0 text-neutral-400">{expanded ? "▲" : "▼"}</span>
              </button>

              {expanded && (
                <div className="border-t border-neutral-100 p-4">
                  <div className="mb-3 flex justify-end">
                    <button type="button" onClick={() => onDownloadAll(b)} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                      Download all ({b.count})
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {b.items.map((it, i) => (
                      <div key={it.id} className="group relative overflow-hidden rounded-lg border border-neutral-200">
                        <button type="button" onClick={() => onOpen(images, i)} className="block w-full cursor-zoom-in">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={it.signedUrl} alt={it.projectTitle} className="aspect-square w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]" />
                        </button>
                        {it.qcScore != null && (
                          <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">{Math.round(it.qcScore * 100)}%</span>
                        )}
                        <span className="block truncate px-2 py-1 text-[10px] text-neutral-500">{it.projectTitle}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ResultColumn({
  label,
  tone,
  items,
  onOpen,
  onDownload,
}: {
  label: string;
  tone: "neutral" | "green";
  items: { url: string; qc?: number }[];
  onOpen: (i: number) => void;
  onDownload?: (i: number) => void;
}) {
  return (
    <div>
      <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${tone === "green" ? "text-green-700" : "text-neutral-400"}`}>{label}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((it, i) => (
          <div key={i} className="group relative overflow-hidden rounded-lg border border-neutral-200">
            <button type="button" onClick={() => onOpen(i)} className="block w-full cursor-zoom-in">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={it.url} alt={label} className="aspect-square w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]" />
            </button>
            {it.qc != null && (
              <span className="absolute left-1.5 top-1.5 rounded bg-green-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">QC {Math.round(it.qc * 100)}%</span>
            )}
            {onDownload && (
              <button
                type="button"
                onClick={() => onDownload(i)}
                className="absolute bottom-1.5 right-1.5 rounded-md bg-neutral-900/80 px-2 py-1 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100"
              >
                Download
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusOverlay({ result }: { result: RenderResult }) {
  if (result.status === "done") {
    return (
      <span className="absolute bottom-1 left-1 rounded bg-green-600/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
        {result.qcScore != null ? `QC ${Math.round(result.qcScore * 100)}%` : "Done"}
      </span>
    );
  }
  if (result.status === "failed") {
    return (
      <span className="absolute inset-0 flex items-center justify-center bg-red-900/40 text-[10px] font-semibold text-white" title={result.failReason}>
        Failed
      </span>
    );
  }
  if (result.status === "generating" || result.status === "queued" || result.status === "idle") {
    return (
      <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-[10px] font-medium text-white">
        {result.status === "generating" ? "Rendering…" : "Queued"}
      </span>
    );
  }
  return null;
}
