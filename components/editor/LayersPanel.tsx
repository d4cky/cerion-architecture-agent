"use client";

import { useEffect, useRef } from "react";
import {
  Plus, Minus, Eye, EyeOff, Trash2, ChevronUp, ChevronDown, FlipHorizontal2, Layers,
} from "lucide-react";

/** A single mask selection layer the user paints into. */
export interface EditLayer {
  id: string;
  name: string;
  visible: boolean;
  mode: "add" | "subtract";
  invert: boolean;
  data: ImageData | null;
}

/** Preview of a layer's painted alpha (blue selection on a dark tile). */
function LayerThumb({ data }: { data: ImageData | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#171717";
    ctx.fillRect(0, 0, c.width, c.height);
    if (!data) return;
    // Downscale the full-res mask onto an isolated tile, recolor it blue via
    // source-in (alpha = the mask), then composite over the dark background.
    const src = document.createElement("canvas");
    src.width = data.width;
    src.height = data.height;
    src.getContext("2d")!.putImageData(data, 0, 0);
    const tint = document.createElement("canvas");
    tint.width = c.width;
    tint.height = c.height;
    const tctx = tint.getContext("2d")!;
    tctx.drawImage(src, 0, 0, c.width, c.height);
    tctx.globalCompositeOperation = "source-in";
    tctx.fillStyle = "#3e63dd";
    tctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(tint, 0, 0);
  }, [data]);
  return <canvas ref={ref} width={48} height={38} className="block h-[38px] w-12" />;
}

export function LayersPanel({
  layers,
  activeId,
  onSelect,
  onAdd,
  onRemove,
  onToggleVisible,
  onSetMode,
  onToggleInvert,
  onRename,
  onMove,
}: {
  layers: EditLayer[];
  activeId: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onSetMode: (id: string, mode: "add" | "subtract") => void;
  onToggleInvert: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
          <Layers className="h-3.5 w-3.5" /> Layers
          <span className="rounded-full bg-neutral-800 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-neutral-400">{layers.length}</span>
        </p>
        <button
          type="button"
          onClick={onAdd}
          title="Add layer"
          className="flex items-center gap-1 rounded-md bg-neutral-800 px-2 py-1 text-[11px] font-medium text-neutral-200 transition-colors hover:bg-neutral-700"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>

      {/* Top row = top of the stack. */}
      <ul className="flex flex-col gap-1.5">
        {layers.map((l, i) => {
          const active = l.id === activeId;
          const modeLabel = l.mode === "subtract" ? "Subtract" : "Add";
          return (
            <li
              key={l.id}
              className={`group relative overflow-hidden rounded-lg border transition-colors ${
                active
                  ? "border-cerion-accent/70 bg-cerion-accent/[0.07]"
                  : "border-neutral-800 bg-neutral-900/40 hover:border-neutral-700 hover:bg-neutral-900/70"
              }`}
            >
              {/* Active accent bar */}
              {active && <span className="pointer-events-none absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-cerion-accent" aria-hidden />}

              <div className="flex items-center gap-2 px-2 py-2">
                {/* Visibility — standalone button, always legible/clickable. */}
                <button
                  type="button"
                  aria-pressed={l.visible}
                  onClick={() => onToggleVisible(l.id)}
                  title={l.visible ? "Hide layer" : "Show layer"}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors ${
                    l.visible
                      ? "text-neutral-300 hover:bg-neutral-800 hover:text-white"
                      : "text-neutral-600 hover:bg-neutral-800 hover:text-neutral-300"
                  }`}
                >
                  {l.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>

                {/* Select region — click thumbnail or name to make this the active layer. */}
                <div className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5" onClick={() => onSelect(l.id)}>
                  <span className={`relative shrink-0 overflow-hidden rounded-md border ${active ? "border-cerion-accent" : "border-neutral-700"} ${l.visible ? "" : "opacity-40"}`}>
                    <LayerThumb data={l.data} />
                    {!l.visible && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                        <EyeOff className="h-3.5 w-3.5 text-white/80" />
                      </span>
                    )}
                  </span>

                  <span className="flex min-w-0 flex-col">
                    <input
                      value={l.name}
                      onChange={(e) => onRename(l.id, e.target.value)}
                      onFocus={() => onSelect(l.id)}
                      spellCheck={false}
                      className={`min-w-0 truncate rounded bg-transparent px-1 py-0.5 text-xs font-medium outline-none focus:bg-neutral-800 ${
                        l.visible ? "text-neutral-100" : "text-neutral-500"
                      }`}
                    />
                    <span className={`px-1 text-[10px] ${active ? "text-cerion-accent/90" : "text-neutral-500"}`}>
                      {active ? "Editing · paint on canvas" : `${modeLabel}${l.invert ? " · Inverted" : ""}`}
                    </span>
                  </span>
                </div>

                {/* Reorder + delete */}
                <div className="flex shrink-0 items-center gap-0.5">
                  <span className="flex flex-col">
                    <button type="button" disabled={i === 0} onClick={() => onMove(l.id, -1)} title="Move up"
                      className="flex h-3.5 w-5 items-center justify-center rounded text-neutral-500 hover:text-neutral-200 disabled:opacity-25">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" disabled={i === layers.length - 1} onClick={() => onMove(l.id, 1)} title="Move down"
                      className="flex h-3.5 w-5 items-center justify-center rounded text-neutral-500 hover:text-neutral-200 disabled:opacity-25">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemove(l.id)}
                    title="Delete layer"
                    className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-red-950/40 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Combine mode + invert — expanded only for the active layer. */}
              {active && (
                <div className="flex items-center gap-2 border-t border-cerion-accent/15 bg-cerion-accent/[0.04] px-2.5 py-2">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-neutral-500">Blend</span>
                  <div className="flex overflow-hidden rounded-md border border-neutral-700">
                    {([["add", Plus], ["subtract", Minus]] as const).map(([m, Icon]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onSetMode(l.id, m)}
                        className={`flex items-center gap-1 px-2 py-1 text-[10px] font-medium capitalize transition-colors ${
                          l.mode === m ? "bg-cerion-accent text-white" : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
                        }`}
                      >
                        <Icon className="h-3 w-3" /> {m}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-pressed={l.invert}
                    onClick={() => onToggleInvert(l.id)}
                    title="Invert this layer"
                    className={`ml-auto flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                      l.invert ? "border-cerion-accent bg-cerion-accent/20 text-cerion-accent" : "border-neutral-700 text-neutral-400 hover:text-neutral-200"
                    }`}
                  >
                    <FlipHorizontal2 className="h-3 w-3" /> Invert
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-2.5 text-[10px] leading-relaxed text-neutral-600">
        Paint on the canvas to fill the selected layer. Stack layers to build a selection from several regions — <span className="text-neutral-500">subtract</span> cuts a layer out of the ones beneath it.
      </p>
    </div>
  );
}
