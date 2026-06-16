"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { RenderItem } from "@/app/api/renders/route";

async function fetchRenders(): Promise<RenderItem[]> {
  const res = await fetch("/api/renders");
  if (!res.ok) throw new Error("failed to load renders");
  const data = (await res.json()) as { renders: RenderItem[] };
  return data.renders;
}

type Layout = "grid-2" | "grid-3" | "single";

export default function BoardsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["renders"], queryFn: fetchRenders });

  const [boardTitle, setBoardTitle] = useState("Untitled board");
  const [subtitle, setSubtitle] = useState("");
  const [selected, setSelected] = useState<string[]>([]); // ordered render ids
  const [layout, setLayout] = useState<Layout>("grid-2");
  const [showCaptions, setShowCaptions] = useState(true);
  const [projectFilter, setProjectFilter] = useState("all");

  const byId = useMemo(() => new Map((data ?? []).map((r) => [r.id, r])), [data]);
  const boardItems = selected.map((id) => byId.get(id)).filter((r): r is RenderItem => !!r);

  // Distinct projects for the picker filter.
  const projectOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of data ?? []) if (!seen.has(r.projectId)) seen.set(r.projectId, r.projectTitle);
    return [...seen.entries()];
  }, [data]);

  const pickerRenders = useMemo(
    () => (data ?? []).filter((r) => projectFilter === "all" || r.projectId === projectFilter),
    [data, projectFilter],
  );

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }
  function clearBoard() {
    setSelected([]);
  }
  function move(id: string, dir: -1 | 1) {
    setSelected((prev) => {
      const i = prev.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  const layoutClass =
    layout === "single" ? "board-grid-1" : layout === "grid-3" ? "board-grid-3" : "board-grid-2";

  return (
    <main className="mx-auto max-w-[1400px] animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400 print:hidden">
        <Link href="/dashboard" className="hover:text-neutral-700">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600">Presentation boards</span>
      </div>
      <div className="mb-6 flex flex-col gap-3 print:hidden lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Presentation boards</h1>
          <p className="mt-1 text-sm text-neutral-500">Arrange renders into a client-ready board and export to PDF.</p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={boardItems.length === 0}
          className="min-h-[44px] shrink-0 rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-transform hover:bg-neutral-800 active:scale-[0.98] disabled:opacity-40"
        >
          Export to PDF
        </button>
      </div>

      {/* Controls */}
      <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={boardTitle}
            onChange={(e) => setBoardTitle(e.target.value)}
            placeholder="Board title"
            className="min-h-[42px] flex-1 rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-neutral-400"
          />
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Client / subtitle (optional)"
            className="min-h-[42px] flex-1 rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-neutral-400"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-neutral-600">
            Layout
            <select
              value={layout}
              onChange={(e) => setLayout(e.target.value as Layout)}
              aria-label="Board layout"
              className="min-h-[38px] rounded-lg border border-neutral-300 px-3 text-sm text-neutral-700 outline-none focus:border-neutral-400"
            >
              <option value="single">1 per row</option>
              <option value="grid-2">2 per row</option>
              <option value="grid-3">3 per row</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-600">
            <input type="checkbox" checked={showCaptions} onChange={(e) => setShowCaptions(e.target.checked)} />
            Captions
          </label>
          <span className="ml-auto text-sm text-neutral-500">
            {boardItems.length} on board
            {boardItems.length > 0 && (
              <button type="button" onClick={clearBoard} className="ml-3 font-medium text-neutral-600 underline-offset-2 hover:underline">
                Clear
              </button>
            )}
          </span>
        </div>
      </div>

      {isLoading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Could not load renders. Refresh the page to try again.
        </p>
      )}
      {data && data.length === 0 && (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-3xl text-neutral-400">▦</div>
          <h2 className="text-lg font-medium text-neutral-800">No renders to arrange yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">Generate some renders, then come back to build a board.</p>
        </div>
      )}

      {data && data.length > 0 && (
        <div className="grid gap-6 print:block lg:grid-cols-[320px_1fr]">
          {/* Render picker */}
          <aside className="print:hidden">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-neutral-700">
                Your renders <span className="text-neutral-400">({pickerRenders.length})</span>
              </h2>
              {projectOptions.length > 1 && (
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  aria-label="Filter by project"
                  className="min-h-[34px] max-w-[55%] rounded-lg border border-neutral-300 px-2 text-xs text-neutral-700 outline-none focus:border-neutral-400"
                >
                  <option value="all">All projects</option>
                  {projectOptions.map(([id, title]) => (
                    <option key={id} value={id}>{title}</option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto pr-1">
              {pickerRenders.map((r) => {
                const isSel = selected.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggle(r.id)}
                    className={`group relative overflow-hidden rounded-lg border text-left transition-all ${
                      isSel ? "border-neutral-900 ring-2 ring-neutral-900/10" : "border-neutral-200 hover:border-neutral-400"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.signedUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                    {isSel && (
                      <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-[11px] font-semibold text-white">
                        {selected.indexOf(r.id) + 1}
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
          </aside>

          {/* Board canvas */}
          <section>
            <div className="board-sheet rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm">
              <header className="mb-6 border-b border-neutral-200 pb-4">
                <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{boardTitle || "Untitled board"}</h2>
                {subtitle && <p className="mt-0.5 text-sm text-neutral-500">{subtitle}</p>}
                <p className="mt-1 text-xs text-neutral-400">
                  {new Date().toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })} · {boardItems.length} render{boardItems.length !== 1 ? "s" : ""}
                </p>
              </header>

              {boardItems.length === 0 ? (
                <p className="py-16 text-center text-sm text-neutral-400 print:hidden">
                  Select renders on the left to add them to your board.
                </p>
              ) : (
                <div className={layoutClass}>
                  {boardItems.map((r) => (
                    <figure key={r.id} className="group relative break-inside-avoid">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.signedUrl} alt={r.title ?? r.projectTitle} className="w-full rounded-lg border border-neutral-200 object-cover" />
                      {showCaptions && (
                        <figcaption className="mt-2 text-xs text-neutral-600">
                          <span className="font-medium text-neutral-800">{r.title ?? r.projectTitle}</span>
                          {r.qcScore != null && <span className="text-neutral-400"> · QC {Math.round(r.qcScore * 100)}%</span>}
                        </figcaption>
                      )}
                      {/* Reorder/remove controls — hidden in print */}
                      <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 print:hidden">
                        <button type="button" onClick={() => move(r.id, -1)} className="flex h-7 w-7 items-center justify-center rounded bg-neutral-900/80 text-xs text-white" aria-label="Move earlier">↑</button>
                        <button type="button" onClick={() => move(r.id, 1)} className="flex h-7 w-7 items-center justify-center rounded bg-neutral-900/80 text-xs text-white" aria-label="Move later">↓</button>
                        <button type="button" onClick={() => toggle(r.id)} className="flex h-7 w-7 items-center justify-center rounded bg-red-600/90 text-xs text-white" aria-label="Remove">✕</button>
                      </div>
                    </figure>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <style jsx global>{`
        .board-grid-1 { display: grid; grid-template-columns: 1fr; gap: 1.25rem; }
        .board-grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1.25rem; }
        .board-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
        @media print {
          @page { margin: 1.5cm; }
          body { background: #fff; }
          .board-sheet { border: none !important; box-shadow: none !important; padding: 0 !important; }
        }
      `}</style>
    </main>
  );
}
