"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FolderOpen, Square, Download, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { RENDERS_BUCKET } from "@/lib/storage";
import { orchestrate } from "@/lib/engine/orchestrator";
import { runBatch, BatchOverBudget, type CardStatus } from "@/lib/board/runner";
import { estimateLoopCost } from "@/lib/engine/adapters";
import { downloadImage, type LightboxImage } from "@/components/canvas/ImageLightbox";
import type { Resolution } from "@/lib/engine/types";
import type { RenderVersion } from "@/lib/db/types";

// Pinned to match the existing batch flow (lib/engine: nano-banana edit, draft→1K / final→4K).
const REVISE_MODEL = "fal-ai/nano-banana-pro/edit";

const RESOLUTION_OPTIONS: { value: Resolution; label: string; px: string }[] = [
  { value: "draft", label: "Draft", px: "1K" },
  { value: "final", label: "Final", px: "4K" },
];

interface FolderFile {
  id: string;
  file: File;
  /** Folder path relative to the picked root, e.g. "renders/exterior". */
  dir: string;
  name: string;
  previewUrl: string;
}

interface FileResult {
  status: CardStatus;
  failReason?: string;
  resultUrl?: string;
  qc?: number;
}

// webkitRelativePath looks like "root/sub/name.jpg" — split folder from file.
function splitPath(relPath: string, fallbackName: string): { dir: string; name: string } {
  const clean = relPath || fallbackName;
  const slash = clean.lastIndexOf("/");
  return slash < 0
    ? { dir: "(root)", name: clean }
    : { dir: clean.slice(0, slash), name: clean.slice(slash + 1) };
}

export function FolderBatchPanel({
  onOpenLightbox,
}: {
  onOpenLightbox?: (images: LightboxImage[], index: number) => void;
}) {
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<FolderFile[]>([]);
  const [brief, setBrief] = useState("");
  const [resolution, setResolution] = useState<Resolution>("draft");
  const [geometryLock, setGeometryLock] = useState(true);
  const [running, setRunning] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, FileResult>>({});

  const abortRef = useRef<AbortController | null>(null);
  const filesRef = useRef<FolderFile[]>([]);
  useEffect(() => { filesRef.current = files; }, [files]);

  // Release any object URLs still held when the panel unmounts.
  useEffect(() => () => { for (const f of filesRef.current) URL.revokeObjectURL(f.previewUrl); }, []);

  function pickFolder(list: FileList | null) {
    if (!list) return;
    for (const f of files) URL.revokeObjectURL(f.previewUrl);
    const next: FolderFile[] = [];
    for (const file of Array.from(list)) {
      if (!file.type.startsWith("image/")) continue; // skip non-images in the tree
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? "";
      const { dir, name } = splitPath(rel, file.name);
      next.push({ id: crypto.randomUUID(), file, dir, name, previewUrl: URL.createObjectURL(file) });
    }
    next.sort((a, b) => (a.dir + a.name).localeCompare(b.dir + b.name));
    setFiles(next);
    setResults({});
    setBudgetError(null);
  }

  function clearFolder() {
    for (const f of files) URL.revokeObjectURL(f.previewUrl);
    setFiles([]);
    setResults({});
    setBudgetError(null);
  }

  // Files grouped by their subfolder (so the recursive tree is visible).
  const groups = useMemo(() => {
    const map = new Map<string, FolderFile[]>();
    for (const f of files) (map.get(f.dir) ?? map.set(f.dir, []).get(f.dir)!).push(f);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [files]);

  const perFileCost = estimateLoopCost({ modelIds: [REVISE_MODEL], resolution });
  const estCost = perFileCost * files.length;
  const done = Object.values(results).filter((r) => r.status === "done").length;
  const failedCount = Object.values(results).filter((r) => r.status === "failed").length;
  const finished = done + failedCount;
  const completedUrls = files
    .map((f) => results[f.id]?.resultUrl)
    .filter((u): u is string => !!u);

  async function processOne(file: FolderFile, batchId: string) {
    const supabase = createClient();

    // 1. Sign + upload the original straight to storage.
    const signRes = await fetch("/api/uploads/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, contentType: file.file.type, size: file.file.size }),
    });
    if (!signRes.ok) throw new Error("upload_url_failed");
    const { path, token } = (await signRes.json()) as { path: string; token: string };

    const { error: upErr } = await supabase.storage
      .from(RENDERS_BUCKET)
      .uploadToSignedUrl(path, token, file.file, { contentType: file.file.type });
    if (upErr) throw new Error(`upload_failed: ${upErr.message}`);

    // 2. Signed download URL — the source the model edits.
    const dlRes = await fetch("/api/uploads/signed-download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
    if (!dlRes.ok) throw new Error("sign_download_failed");
    const { signedUrl: sourceUrl } = (await dlRes.json()) as { signedUrl: string };

    // 3. Create a project for this image so the result persists + spend is tracked.
    const title = file.dir === "(root)" ? file.name : `${file.dir}/${file.name}`;
    const projRes = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, inputKind: "photoreal_edit", sourcePath: path }),
    });
    if (!projRes.ok) throw new Error("project_create_failed");
    const { project, v0 } = (await projRes.json()) as { project: { id: string }; v0: { id: string } };

    // 4. Run the model.
    const out = await orchestrate({
      instruction: brief.trim(),
      inputType: "photoreal_edit",
      mode: "quality",
      resolution,
      sourceImageUrl: sourceUrl,
      geometryLock,
      models: [REVISE_MODEL],
    });
    const best = out.winner ?? out.candidates[0];
    if (!best) throw new Error(out.failures?.[0] ?? "all_models_failed");

    // 5. Persist the rendered version (records cost_usd → daily spend cap).
    const rec = await fetch("/api/versions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: project.id,
        parentVersionId: v0.id,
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
    setResults((prev) => ({ ...prev, [file.id]: { ...prev[file.id], resultUrl: saved.signedUrl, qc: best.qc.score } }));
  }

  async function run() {
    if (!brief.trim() || files.length === 0 || running) return;
    setRunning(true);
    setBudgetError(null);
    setResults(Object.fromEntries(files.map((f) => [f.id, { status: "idle" as CardStatus }])));

    const controller = new AbortController();
    abortRef.current = controller;
    const batchId = crypto.randomUUID();
    const byId = new Map(files.map((f) => [f.id, f]));
    const specs = files.map((f) => ({ id: f.id, label: f.name, modelIds: [REVISE_MODEL], resolution }));

    try {
      await runBatch(
        specs,
        async (spec) => {
          const file = byId.get(spec.id);
          if (!file) throw new Error("file_missing");
          await processOne(file, batchId);
        },
        (update) =>
          setResults((prev) => ({
            ...prev,
            [update.cardId]: { ...prev[update.cardId], status: update.status, failReason: update.failReason },
          })),
        { concurrency: 2, signal: controller.signal },
      );
    } catch (e) {
      if (e instanceof BatchOverBudget) {
        setBudgetError(
          `This folder would cost about $${e.batchEstimate.toFixed(2)} and exceed today's $${e.cap.toFixed(2)} cap (already spent $${e.todaySpend.toFixed(2)}). Pick fewer files and try again.`,
        );
        setResults({});
      } else {
        setBudgetError("Something went wrong starting the run. Try again.");
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
      void queryClient.invalidateQueries({ queryKey: ["batches"] });
      void queryClient.invalidateQueries({ queryKey: ["renders"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function downloadAll() {
    for (let i = 0; i < completedUrls.length; i++) {
      await downloadImage(completedUrls[i], `folder-render-${i + 1}.png`);
    }
  }

  // ── Empty state: the folder picker ──────────────────────────────────────────
  if (files.length === 0) {
    return (
      <label className="mt-7 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-neutral-300 bg-white px-6 py-16 text-center shadow-sm transition-colors hover:border-neutral-400">
        <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-400">
          <FolderOpen className="h-8 w-8" />
        </div>
        <h2 className="text-lg font-medium text-neutral-800">Point at an image folder</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">
          Pick a folder and every image inside it — including subfolders — gets queued and processed automatically. No per-file work.
        </p>
        <span className="mt-5 inline-flex min-h-[40px] items-center rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white">
          Choose folder…
        </span>
        <input
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          ref={(el) => {
            if (el) { el.setAttribute("webkitdirectory", ""); el.setAttribute("directory", ""); }
          }}
          onChange={(e) => pickFolder(e.target.files)}
        />
      </label>
    );
  }

  const rootName = files[0]?.dir.split("/")[0] ?? "folder";

  return (
    <div className="mt-7 grid gap-6 lg:grid-cols-[1fr_360px]">
      {/* File tree, grouped by subfolder */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="truncate text-sm font-semibold text-neutral-700">
            <FolderOpen className="mr-1.5 inline h-4 w-4 text-neutral-400" />
            {rootName}
            <span className="ml-1 font-normal text-neutral-400">
              · {files.length} image{files.length !== 1 ? "s" : ""} in {groups.length} folder{groups.length !== 1 ? "s" : ""}
            </span>
          </h2>
          {!running && (
            <button type="button" onClick={clearFolder} className="shrink-0 text-xs font-medium text-neutral-500 hover:text-neutral-800">
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-col gap-5">
          {groups.map(([dir, items]) => (
            <div key={dir}>
              <p className="mb-2 truncate text-xs font-medium text-neutral-500">{dir}</p>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                {items.map((f) => {
                  const res = results[f.id];
                  const src = res?.resultUrl ?? f.previewUrl;
                  const idx = completedUrls.indexOf(res?.resultUrl ?? "");
                  return (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!res?.resultUrl}
                      onClick={() => {
                        if (!res?.resultUrl || !onOpenLightbox || idx < 0) return;
                        onOpenLightbox(
                          completedUrls.map((u, i) => ({ url: u, title: "Folder render", subtitle: `${i + 1}/${completedUrls.length}`, filename: `folder-render-${i + 1}.png` })),
                          idx,
                        );
                      }}
                      className="group relative block overflow-hidden rounded-lg border border-neutral-200 disabled:cursor-default"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={f.name} className="aspect-square w-full object-cover" />
                      <FileStatus res={res} />
                      <span className="block truncate px-1.5 py-1 text-left text-[10px] text-neutral-500">{f.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Controls + progress */}
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-neutral-700">Brief</h2>
          <p className="mb-2 text-xs text-neutral-500">Applied to every image in the folder.</p>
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
                    className={`flex items-center justify-center gap-1.5 rounded-lg border p-2.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
                      active ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400"
                    }`}
                  >
                    {opt.label}
                    <span className={`rounded px-1 py-0.5 text-[9px] font-bold tabular-nums ${active ? "bg-white/20 text-white" : "bg-neutral-100 text-neutral-500"}`}>{opt.px}</span>
                  </button>
                );
              })}
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm text-neutral-600">
              <input type="checkbox" checked={geometryLock} onChange={(e) => setGeometryLock(e.target.checked)} disabled={running} />
              Lock geometry
              <span className="text-xs text-neutral-400">— keep shapes, change only the brief</span>
            </label>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-neutral-100 pt-3 text-sm">
            <span className="text-neutral-500">{files.length} image{files.length !== 1 ? "s" : ""}</span>
            <span className="text-neutral-500">est. <span className="font-medium text-neutral-800 tabular-nums">${estCost.toFixed(2)}</span></span>
          </div>

          {budgetError && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{budgetError}</p>}

          {/* Live progress */}
          {(running || finished > 0) && (
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs text-neutral-500">
                <span>{running ? "Processing…" : "Finished"}</span>
                <span className="tabular-nums">{finished}/{files.length}{failedCount > 0 ? ` · ${failedCount} failed` : ""}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
                <div className="h-full rounded-full bg-neutral-900 transition-all duration-300" style={{ width: `${files.length ? (finished / files.length) * 100 : 0}%` }} />
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2">
            {running ? (
              <button
                type="button"
                onClick={stop}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-red-300 bg-red-50 px-5 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                <Square className="h-3.5 w-3.5 fill-current" /> Stop ({finished}/{files.length})
              </button>
            ) : (
              <button
                type="button"
                onClick={run}
                disabled={!brief.trim() || files.length === 0}
                className="min-h-[44px] w-full rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-transform hover:bg-neutral-800 active:scale-[0.98] disabled:opacity-40"
              >
                Process folder ({files.length})
              </button>
            )}
            {completedUrls.length > 0 && !running && (
              <button
                type="button"
                onClick={downloadAll}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-neutral-300 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                <Download className="h-3.5 w-3.5" /> Download all ({completedUrls.length})
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

function FileStatus({ res }: { res?: FileResult }) {
  if (!res) return null;
  if (res.status === "done") {
    return (
      <span className="absolute left-1.5 top-1.5 rounded bg-green-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        {res.qc != null ? `QC ${Math.round(res.qc * 100)}%` : "Done"}
      </span>
    );
  }
  if (res.status === "failed") {
    return (
      <span className="absolute inset-0 flex items-center justify-center bg-red-900/45 text-[10px] font-semibold text-white" title={res.failReason}>
        <X className="mr-0.5 h-3 w-3" /> Failed
      </span>
    );
  }
  // idle / queued / generating
  return (
    <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-[10px] font-medium text-white">
      {res.status === "generating" ? "Rendering…" : "Queued"}
    </span>
  );
}
