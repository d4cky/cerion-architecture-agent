"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { LayoutGrid, ArrowUp, ArrowDown, X, AlignLeft, AlignCenter, AlignRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { RenderItem } from "@/app/api/renders/route";

async function fetchRenders(): Promise<RenderItem[]> {
  const res = await fetch("/api/renders");
  if (!res.ok) throw new Error("failed to load renders");
  const data = (await res.json()) as { renders: RenderItem[] };
  return data.renders;
}

// ---- Templates: each sets a page theme + default column count ----------------
type Theme = "light" | "dark" | "editorial";
interface Template {
  id: string;
  name: string;
  desc: string;
  columns: number;
  theme: Theme;
  freeform?: boolean;
}
const TEMPLATES: Template[] = [
  { id: "grid", name: "Grid", desc: "Even 2-up gallery", columns: 2, theme: "light" },
  { id: "contact", name: "Contact sheet", desc: "Dense 3-up", columns: 3, theme: "light" },
  { id: "editorial", name: "Editorial", desc: "Centered, serif", columns: 2, theme: "editorial" },
  { id: "portfolio", name: "Dark portfolio", desc: "Dark, dramatic", columns: 2, theme: "dark" },
  { id: "freeform", name: "Freeform", desc: "Drag, move & resize", columns: 1, theme: "light", freeform: true },
];

// ---- Freeform board-level config (background / font / format / alignment) ----
const BG_OPTIONS: { id: string; label: string; cls: string; text: string; sub: string; dark: boolean }[] = [
  { id: "white", label: "White", cls: "bg-white", text: "text-neutral-900", sub: "text-neutral-500", dark: false },
  { id: "paper", label: "Paper", cls: "bg-neutral-50", text: "text-neutral-900", sub: "text-neutral-500", dark: false },
  { id: "sand", label: "Sand", cls: "bg-[#efe9df]", text: "text-neutral-900", sub: "text-neutral-600", dark: false },
  { id: "graphite", label: "Graphite", cls: "bg-neutral-900", text: "text-white", sub: "text-neutral-300", dark: true },
  { id: "navy", label: "Navy", cls: "bg-[#0f172a]", text: "text-white", sub: "text-slate-300", dark: true },
];
const FONT_OPTIONS: { id: string; label: string; cls: string }[] = [
  { id: "sans", label: "Sans", cls: "font-sans" },
  { id: "serif", label: "Serif", cls: "font-serif" },
  { id: "mono", label: "Mono", cls: "font-mono" },
];
const FORMAT_OPTIONS: { id: string; label: string; ratio: string }[] = [
  { id: "a4l", label: "A4 wide", ratio: "297 / 210" },
  { id: "a4p", label: "A4 tall", ratio: "210 / 297" },
  { id: "wide", label: "16:9", ratio: "16 / 9" },
  { id: "square", label: "1:1", ratio: "1 / 1" },
];
type Align = "left" | "center" | "right";
const ALIGN_CLASS: Record<Align, string> = { left: "text-left", center: "text-center", right: "text-right" };

// Freeform geometry — all values are % of the page canvas, so layout is print-safe.
interface Geom { x: number; y: number; w: number; h: number }
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
function defaultGeom(index: number): Geom {
  const col = index % 2;
  const row = Math.floor(index / 2) % 3;
  return { x: 4 + col * 49, y: 3 + row * 32, w: 43, h: 29 };
}

// ---- Per-photo settings (the "Canva edit" controls) --------------------------
type Fit = "cover" | "contain";
type AspectKey = "auto" | "wide" | "square" | "tall";
type PosY = "top" | "center" | "bottom";
interface ItemSettings {
  span: number; // column span
  fit: Fit;
  aspect: AspectKey;
  posY: PosY;
  caption?: string;
}
const DEFAULT_ITEM: ItemSettings = { span: 1, fit: "cover", aspect: "wide", posY: "center" };

const ASPECT_CLASS: Record<AspectKey, string> = {
  auto: "",
  wide: "aspect-[16/9]",
  square: "aspect-square",
  tall: "aspect-[3/4]",
};

// Each template seeds the editable config (background / font / alignment); the user
// can then override any of them. Format applies to every template.
const TEMPLATE_DEFAULTS: Record<Theme, { bg: string; font: string; align: Align }> = {
  light: { bg: "white", font: "sans", align: "left" },
  dark: { bg: "graphite", font: "sans", align: "left" },
  editorial: { bg: "paper", font: "serif", align: "center" },
};

export default function BoardsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["renders"], queryFn: fetchRenders });

  const [boardTitle, setBoardTitle] = useState("Untitled board");
  const [subtitle, setSubtitle] = useState("");
  const [selected, setSelected] = useState<string[]>([]); // ordered render ids
  const [templateId, setTemplateId] = useState("grid");
  const [showCaptions, setShowCaptions] = useState(true);
  const [projectFilter, setProjectFilter] = useState("all");
  const [settings, setSettings] = useState<Record<string, ItemSettings>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [geoms, setGeoms] = useState<Record<string, Geom>>({});
  const [bg, setBg] = useState("white");
  const [font, setFont] = useState("sans");
  const [format, setFormat] = useState("a4l");
  const [titleAlign, setTitleAlign] = useState<Align>("left");
  const canvasRef = useRef<HTMLDivElement>(null);

  const template = TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0];
  const ff = !!template.freeform;

  // Selecting a template seeds the editable config; the user can then override any of it.
  function selectTemplate(id: string) {
    const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
    const d = TEMPLATE_DEFAULTS[t.theme];
    setTemplateId(id);
    setBg(d.bg);
    setFont(d.font);
    setTitleAlign(d.align);
    setEditingId(null);
  }

  // Board-level config drives the look across all templates.
  const bgOpt = BG_OPTIONS.find((b) => b.id === bg) ?? BG_OPTIONS[0];
  const fontCls = FONT_OPTIONS.find((f) => f.id === font)?.cls ?? "font-sans";
  const sheetCls = `${bgOpt.cls} ${bgOpt.text}`;
  const titleCls = bgOpt.text;
  const subCls = bgOpt.sub;
  const metaCls = bgOpt.sub;
  const captionCls = bgOpt.sub;
  const ruleCls = bgOpt.dark ? "border-white/20" : "border-neutral-200";
  const alignCls = ALIGN_CLASS[titleAlign];
  const pageRatio = FORMAT_OPTIONS.find((f) => f.id === format)?.ratio ?? "297 / 210";

  const setGeom = useCallback((id: string, g: Geom) => setGeoms((prev) => ({ ...prev, [id]: g })), []);

  const byId = useMemo(() => new Map((data ?? []).map((r) => [r.id, r])), [data]);
  const boardItems = selected.map((id) => byId.get(id)).filter((r): r is RenderItem => !!r);

  const projectOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of data ?? []) if (!seen.has(r.projectId)) seen.set(r.projectId, r.projectTitle);
    return [...seen.entries()];
  }, [data]);

  const pickerRenders = useMemo(
    () => (data ?? []).filter((r) => projectFilter === "all" || r.projectId === projectFilter),
    [data, projectFilter],
  );

  const itemSettings = (id: string): ItemSettings => settings[id] ?? DEFAULT_ITEM;
  function patchItem(id: string, patch: Partial<ItemSettings>) {
    setSettings((prev) => ({ ...prev, [id]: { ...itemSettings(id), ...patch } }));
  }
  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setEditingId(null);
  }
  function clearBoard() {
    setSelected([]);
    setEditingId(null);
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

  return (
    <main className="mx-auto w-full animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400 print:hidden">
        <Link href="/dashboard" className="hover:text-neutral-700">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600">Presentation boards</span>
      </div>
      <div className="mb-6 flex flex-col gap-3 print:hidden lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Presentation boards</h1>
          <p className="mt-1 text-sm text-neutral-500">Pick a template, arrange &amp; resize renders, then export a client-ready PDF.</p>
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

      {/* Title / template controls */}
      <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input type="text" value={boardTitle} onChange={(e) => setBoardTitle(e.target.value)} placeholder="Board title" className="min-h-[42px] flex-1 rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-neutral-400" />
          <input type="text" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Client / subtitle (optional)" className="min-h-[42px] flex-1 rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-neutral-400" />
        </div>

        <p className="mb-2 mt-4 text-xs font-medium text-neutral-500">Template</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {TEMPLATES.map((t) => {
            const active = t.id === templateId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTemplate(t.id)}
                className={`flex flex-col gap-0.5 rounded-lg border p-3 text-left transition-colors ${active ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400"}`}
              >
                <span className="text-sm font-semibold">{t.name}</span>
                <span className={`text-[11px] leading-snug ${active ? "text-white/70" : "text-neutral-500"}`}>{t.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid gap-3 rounded-lg border border-neutral-200 bg-neutral-50/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <ConfigGroup label="Format">
              {FORMAT_OPTIONS.map((o) => <Pill key={o.id} active={format === o.id} onClick={() => setFormat(o.id)}>{o.label}</Pill>)}
            </ConfigGroup>
            <ConfigGroup label="Background">
              {BG_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setBg(o.id)}
                  title={o.label}
                  className={`board-swatch h-7 w-7 rounded-full border ${o.cls} ${bg === o.id ? "ring-2 ring-neutral-900 ring-offset-1" : "border-neutral-300"}`}
                />
              ))}
            </ConfigGroup>
            <ConfigGroup label="Font">
              {FONT_OPTIONS.map((o) => <Pill key={o.id} active={font === o.id} onClick={() => setFont(o.id)}>{o.label}</Pill>)}
            </ConfigGroup>
            <ConfigGroup label="Title align">
              {(["left", "center", "right"] as Align[]).map((a) => {
                const Icon = a === "left" ? AlignLeft : a === "center" ? AlignCenter : AlignRight;
                return <Pill key={a} active={titleAlign === a} onClick={() => setTitleAlign(a)}><Icon className="h-3.5 w-3.5" /></Pill>;
              })}
            </ConfigGroup>
          </div>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-neutral-600">
            <input type="checkbox" checked={showCaptions} onChange={(e) => setShowCaptions(e.target.checked)} />
            Captions
          </label>
          <span className="ml-auto text-sm text-neutral-500">
            {boardItems.length} on board
            {boardItems.length > 0 && (
              <button type="button" onClick={clearBoard} className="ml-3 font-medium text-neutral-600 underline-offset-2 hover:underline">Clear</button>
            )}
          </span>
        </div>
      </div>

      {isLoading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Could not load renders. Refresh the page to try again.</p>}
      {data && data.length === 0 && (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-400"><LayoutGrid className="h-7 w-7" /></div>
          <h2 className="text-lg font-medium text-neutral-800">No renders to arrange yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">Generate some renders, then come back to build a board.</p>
        </div>
      )}

      {data && data.length > 0 && (
        <div className="grid gap-6 print:block lg:grid-cols-[320px_1fr]">
          {/* Render picker */}
          <aside className="print:hidden">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-neutral-700">Your renders <span className="text-neutral-400">({pickerRenders.length})</span></h2>
              {projectOptions.length > 1 && (
                <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} aria-label="Filter by project" className="min-h-[34px] max-w-[55%] rounded-lg border border-neutral-300 px-2 text-xs text-neutral-700 outline-none focus:border-neutral-400">
                  <option value="all">All projects</option>
                  {projectOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
              )}
            </div>
            <div className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto pr-1">
              {pickerRenders.map((r) => {
                const isSel = selected.includes(r.id);
                return (
                  <button key={r.id} type="button" onClick={() => toggle(r.id)} className={`group relative overflow-hidden rounded-lg border text-left transition-all ${isSel ? "border-neutral-900 ring-2 ring-neutral-900/10" : "border-neutral-200 hover:border-neutral-400"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.signedUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                    {isSel && <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-[11px] font-semibold text-white">{selected.indexOf(r.id) + 1}</span>}
                    {r.qcScore != null && <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">{Math.round(r.qcScore * 100)}%</span>}
                    <span className="block truncate px-2 py-1 text-[11px] text-neutral-500">{r.projectTitle}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Board canvas */}
          <section>
            <div className={`board-sheet rounded-2xl border border-neutral-200 p-8 shadow-sm ${sheetCls} ${fontCls}`}>
              <header className={`mb-6 border-b pb-4 ${ruleCls} ${alignCls}`}>
                <h2 className={`text-2xl font-semibold tracking-tight ${titleCls}`}>{boardTitle || "Untitled board"}</h2>
                {subtitle && <p className={`mt-0.5 text-sm ${subCls}`}>{subtitle}</p>}
                <p className={`mt-1 text-xs ${metaCls}`}>
                  {new Date().toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })} · {boardItems.length} render{boardItems.length !== 1 ? "s" : ""}
                </p>
              </header>

              {boardItems.length === 0 ? (
                <p className="py-16 text-center text-sm text-neutral-400 print:hidden">Select renders on the left to add them to your board.</p>
              ) : template.freeform ? (
                <div
                  ref={canvasRef}
                  onPointerDown={(e) => { if (e.target === e.currentTarget) setEditingId(null); }}
                  className={`relative w-full touch-none overflow-hidden rounded-lg border ${ruleCls}`}
                  style={{ aspectRatio: pageRatio }}
                >
                  {boardItems.map((r, i) => {
                    const s = itemSettings(r.id);
                    return (
                      <FreeformItem
                        key={r.id}
                        render={r}
                        geom={geoms[r.id] ?? defaultGeom(i)}
                        settings={s}
                        z={i + 1}
                        selected={editingId === r.id}
                        showCaption={showCaptions}
                        canvasRef={canvasRef}
                        onSelect={() => setEditingId(r.id)}
                        onChange={(g) => setGeom(r.id, g)}
                        onRemove={() => toggle(r.id)}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${template.columns}, minmax(0, 1fr))` }}>
                  {boardItems.map((r) => {
                    const s = itemSettings(r.id);
                    const span = Math.min(s.span, template.columns);
                    const editing = editingId === r.id;
                    const aspectCls = ASPECT_CLASS[s.aspect];
                    return (
                      <figure
                        key={r.id}
                        className={`group relative break-inside-avoid ${editing ? "ring-2 ring-cerion-accent ring-offset-2" : ""}`}
                        style={{ gridColumn: `span ${span} / span ${span}` }}
                      >
                        <button
                          type="button"
                          onClick={() => setEditingId(editing ? null : r.id)}
                          className="block w-full cursor-pointer print:cursor-default"
                          aria-label="Edit photo"
                        >
                          {aspectCls ? (
                            <div className={`w-full overflow-hidden rounded-lg ${aspectCls}`}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={r.signedUrl} alt={r.title ?? r.projectTitle} className="h-full w-full" style={{ objectFit: s.fit, objectPosition: `center ${s.posY}` }} />
                            </div>
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.signedUrl} alt={r.title ?? r.projectTitle} className="w-full rounded-lg" />
                          )}
                        </button>

                        {showCaptions && (
                          <figcaption className={`mt-2 text-xs font-medium ${captionCls}`}>
                            {s.caption ?? r.title ?? r.projectTitle}
                          </figcaption>
                        )}

                        {/* Quick reorder/remove on hover (hidden in print) */}
                        {!editing && (
                          <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 print:hidden">
                            <button type="button" onClick={() => move(r.id, -1)} className="flex h-7 w-7 items-center justify-center rounded bg-neutral-900/80 text-white" aria-label="Move earlier"><ArrowUp className="h-3.5 w-3.5" /></button>
                            <button type="button" onClick={() => move(r.id, 1)} className="flex h-7 w-7 items-center justify-center rounded bg-neutral-900/80 text-white" aria-label="Move later"><ArrowDown className="h-3.5 w-3.5" /></button>
                            <button type="button" onClick={() => toggle(r.id)} className="flex h-7 w-7 items-center justify-center rounded bg-red-600/90 text-white" aria-label="Remove"><X className="h-3.5 w-3.5" /></button>
                          </div>
                        )}

                        {/* Inline editor (Canva-like) */}
                        {editing && (
                          <PhotoEditor
                            settings={s}
                            maxSpan={template.columns}
                            placeholder={r.title ?? r.projectTitle}
                            onChange={(patch) => patchItem(r.id, patch)}
                            onMove={(dir) => move(r.id, dir)}
                            onRemove={() => toggle(r.id)}
                            onClose={() => setEditingId(null)}
                          />
                        )}
                      </figure>
                    );
                  })}
                </div>
              )}
            </div>
            {ff && editingId && byId.get(editingId) && (() => {
              const r = byId.get(editingId)!;
              const s = itemSettings(editingId);
              return (
                <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm print:hidden">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-neutral-700">Selected photo</p>
                    <button type="button" onClick={() => setEditingId(null)} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white">Done</button>
                  </div>
                  <input
                    type="text"
                    value={s.caption ?? ""}
                    onChange={(e) => patchItem(editingId, { caption: e.target.value })}
                    placeholder={`Title — ${r.title ?? r.projectTitle}`}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-400"
                  />
                  <div className="mt-3 flex flex-wrap gap-4">
                    <Row label="Crop">
                      {(["cover", "contain"] as Fit[]).map((f) => <Seg key={f} active={s.fit === f} onClick={() => patchItem(editingId, { fit: f })}>{f === "cover" ? "Fill" : "Fit"}</Seg>)}
                    </Row>
                    <Row label="Focus">
                      {(["top", "center", "bottom"] as PosY[]).map((p) => <Seg key={p} active={s.posY === p} onClick={() => patchItem(editingId, { posY: p })}>{p[0].toUpperCase() + p.slice(1)}</Seg>)}
                    </Row>
                  </div>
                </div>
              );
            })()}

            {boardItems.length > 0 && (
              <p className="mt-3 text-center text-xs text-neutral-400 print:hidden">
                {template.freeform
                  ? "Tip: drag a photo to move it, drag its corner to resize. Click it to edit the title."
                  : "Tip: click any photo on the board to resize, crop & reposition it."}
              </p>
            )}
          </section>
        </div>
      )}

      <style jsx global>{`
        @media print {
          @page { size: ${format === "a4p" ? "A4 portrait" : format === "a4l" ? "A4 landscape" : format === "square" ? "210mm 210mm" : "auto"}; margin: 1.5cm; }
          body { background: #fff; }
          .board-sheet {
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>
    </main>
  );
}

function FreeformItem({
  render,
  geom,
  settings,
  z,
  selected,
  showCaption,
  canvasRef,
  onSelect,
  onChange,
  onRemove,
}: {
  render: RenderItem;
  geom: Geom;
  settings: ItemSettings;
  z: number;
  selected: boolean;
  showCaption: boolean;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  onSelect: () => void;
  onChange: (g: Geom) => void;
  onRemove: () => void;
}) {
  // Convert a pointer delta (px) into canvas-relative percentages.
  const pctDelta = (dxPx: number, dyPx: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const w = rect?.width || 1;
    const h = rect?.height || 1;
    return { dx: (dxPx / w) * 100, dy: (dyPx / h) * 100 };
  };

  const drag = (e: React.PointerEvent, mode: "move" | "resize") => {
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    const startX = e.clientX;
    const startY = e.clientY;
    const g0 = geom;
    const onMove = (ev: PointerEvent) => {
      const { dx, dy } = pctDelta(ev.clientX - startX, ev.clientY - startY);
      if (mode === "move") {
        onChange({ ...g0, x: clamp(g0.x + dx, 0, 100 - g0.w), y: clamp(g0.y + dy, 0, 100 - g0.h) });
      } else {
        onChange({ ...g0, w: clamp(g0.w + dx, 8, 100 - g0.x), h: clamp(g0.h + dy, 8, 100 - g0.y) });
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      onPointerDown={(e) => drag(e, "move")}
      className={`group absolute touch-none select-none ${selected ? "z-50 ring-2 ring-cerion-accent" : "ring-1 ring-transparent hover:ring-neutral-300"}`}
      style={{ left: `${geom.x}%`, top: `${geom.y}%`, width: `${geom.w}%`, height: `${geom.h}%`, zIndex: selected ? 50 : z, cursor: "move" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={render.signedUrl} alt={render.title ?? render.projectTitle} draggable={false} className="h-full w-full rounded" style={{ objectFit: settings.fit, objectPosition: `center ${settings.posY}` }} />
      {showCaption && (settings.caption || render.title || render.projectTitle) && (
        <span className={`pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/55 to-transparent px-2 pb-1 pt-3 text-[10px] font-medium text-white`}>
          {settings.caption ?? render.title ?? render.projectTitle}
        </span>
      )}
      {selected && (
        <>
          <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onRemove} className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shadow print:hidden" aria-label="Remove"><X className="h-3.5 w-3.5" /></button>
          {/* Resize handle */}
          <span
            onPointerDown={(e) => drag(e, "resize")}
            className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-cerion-accent bg-white print:hidden"
            aria-label="Resize"
          />
        </>
      )}
    </div>
  );
}

function PhotoEditor({
  settings,
  maxSpan,
  placeholder,
  onChange,
  onMove,
  onRemove,
  onClose,
}: {
  settings: ItemSettings;
  maxSpan: number;
  placeholder: string;
  onChange: (patch: Partial<ItemSettings>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute left-1/2 top-full z-10 mt-2 w-72 -translate-x-1/2 rounded-xl border border-neutral-200 bg-white p-3 font-sans text-neutral-800 shadow-xl print:hidden">
      <Row label="Size">
        {Array.from({ length: maxSpan }, (_, i) => i + 1).map((n) => (
          <Seg key={n} active={settings.span === n} onClick={() => onChange({ span: n })}>{n === maxSpan ? "Full" : `${n}×`}</Seg>
        ))}
      </Row>
      <Row label="Shape">
        {(["auto", "wide", "square", "tall"] as AspectKey[]).map((a) => (
          <Seg key={a} active={settings.aspect === a} onClick={() => onChange({ aspect: a })}>{a === "auto" ? "Orig" : a[0].toUpperCase() + a.slice(1)}</Seg>
        ))}
      </Row>
      <Row label="Crop">
        {(["cover", "contain"] as Fit[]).map((f) => (
          <Seg key={f} active={settings.fit === f} onClick={() => onChange({ fit: f })}>{f === "cover" ? "Fill" : "Fit"}</Seg>
        ))}
      </Row>
      <Row label="Focus">
        {(["top", "center", "bottom"] as PosY[]).map((p) => (
          <Seg key={p} active={settings.posY === p} onClick={() => onChange({ posY: p })}>{p[0].toUpperCase() + p.slice(1)}</Seg>
        ))}
      </Row>
      <input
        type="text"
        value={settings.caption ?? ""}
        onChange={(e) => onChange({ caption: e.target.value })}
        placeholder={placeholder}
        className="mt-2 w-full rounded-lg border border-neutral-300 px-2 py-1.5 text-xs outline-none focus:border-neutral-400"
      />
      <div className="mt-3 flex items-center justify-between">
        <div className="flex gap-1">
          <button type="button" onClick={() => onMove(-1)} className="flex h-7 w-7 items-center justify-center rounded border border-neutral-300 hover:bg-neutral-50" aria-label="Move earlier"><ArrowUp className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => onMove(1)} className="flex h-7 w-7 items-center justify-center rounded border border-neutral-300 hover:bg-neutral-50" aria-label="Move later"><ArrowDown className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={onRemove} className="flex h-7 w-7 items-center justify-center rounded border border-red-200 text-red-600 hover:bg-red-50" aria-label="Remove"><X className="h-3.5 w-3.5" /></button>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white">Done</button>
      </div>
    </div>
  );
}

function ConfigGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-medium text-neutral-400">{label}</p>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[30px] rounded-md px-2.5 text-xs font-medium transition-colors ${active ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200 hover:bg-neutral-100"}`}
    >
      {children}
    </button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <span className="w-12 shrink-0 text-[11px] font-medium text-neutral-400">{label}</span>
      <div className="flex flex-1 gap-1">{children}</div>
    </div>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[28px] flex-1 rounded-md px-1 text-[11px] font-medium transition-colors ${active ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}
    >
      {children}
    </button>
  );
}
