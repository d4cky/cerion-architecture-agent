"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { LiveCandidate } from "@/hooks/useGenerateLoop";
import { BrandThinking } from "@/components/ui/BrandThinking";
import { formatQcScore, isFiniteNumber } from "@/lib/ui/formatNumber";

const SLOT_COUNT = 3;

function modelName(id: string): string {
  if (id.includes("seedream")) return "Seedream 4.5";
  if (id.includes("nano-banana-pro")) return "Nano Banana Pro";
  if (id.includes("flux-control-lora-canny")) return "Structural Lines";
  if (id.includes("flux-control-lora-depth")) return "Structural Depth";
  if (id.includes("flux-lora-fill")) return "Surgical Fill";
  return id.split("/").pop() ?? id;
}

// Pick a color band for a QC score so quality is readable at a glance.
function scoreTone(score: number): { text: string; dot: string; label: string } {
  if (score >= 0.75) return { text: "text-emerald-300", dot: "bg-emerald-400", label: "strong" };
  if (score >= 0.5) return { text: "text-amber-300", dot: "bg-amber-400", label: "fair" };
  return { text: "text-red-300", dot: "bg-red-400", label: "weak" };
}

function queueLabel(c: LiveCandidate): string {
  if (c.queueStatus === "IN_QUEUE")
    return c.queuePosition !== undefined ? `queue #${c.queuePosition}` : "in queue…";
  if (c.queueStatus === "IN_PROGRESS") return "generating…";
  return "";
}

function SkeletonSlot({ label }: { label?: string }) {
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-dashed border-neutral-200 bg-neutral-100">
      {/* Gradient stops can't be remapped by the global .dark layer (they're --tw-gradient-*,
          not .bg-neutral-* classes), so theme them explicitly or the skeleton glares in dark mode. */}
      <div className="h-full w-full animate-shimmer bg-gradient-to-r from-neutral-100 via-neutral-200/70 to-neutral-100 bg-[length:200%_100%] dark:from-neutral-800 dark:via-neutral-700/70 dark:to-neutral-800" />
      {label && (
        <span className="absolute inset-0 flex items-center justify-center">
          <BrandThinking phrases={[label]} dots={false} className="text-[11px] text-cerion-ink/70 dark:text-neutral-300" />
        </span>
      )}
    </div>
  );
}

function CandidateCard({
  candidate,
  rank,
  isBest,
  onInspect,
  onDelete,
}: {
  candidate: LiveCandidate;
  rank?: number;
  isBest: boolean;
  onInspect: (candidate: LiveCandidate) => void;
  onDelete?: (id: string) => void;
}) {
  const label = modelName(candidate.modelId);
  const score = isFiniteNumber(candidate.score) ? candidate.score : null;
  const qcLabel = score != null ? formatQcScore(score) : null;
  const tone = score != null ? scoreTone(score) : null;

  return (
    <div
      className={`group relative aspect-square w-full animate-fade-scale-in overflow-hidden rounded-lg border bg-white text-left shadow-sm transition-shadow hover:shadow-md ${
        isBest ? "border-emerald-400 ring-1 ring-emerald-300" : "border-neutral-200"
      }`}
    >
      <button
        type="button"
        onClick={() => onInspect(candidate)}
        className="absolute inset-0 z-10"
        aria-label={`Inspect ${label}`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={candidate.imageUrl}
        alt={label}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />

      {/* Rank chip (top-left) */}
      {rank !== undefined && (
        <span className="absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-black/60 px-1 text-[10px] font-semibold text-white backdrop-blur-sm">
          {rank}
        </span>
      )}

      {/* Best-match pill (top-right) */}
      {isBest && (
        <span className="absolute right-1.5 top-1.5 animate-badge-pop rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm">
          ✓ best match
        </span>
      )}

      <div className="absolute right-1.5 top-7 z-20 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <a
          href={candidate.imageUrl}
          download
          onClick={(e) => e.stopPropagation()}
          className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white backdrop-blur-sm"
        >
          download
        </a>
        {onDelete && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onDelete(candidate.id); }}
            className="rounded-full bg-red-500/80 px-2 py-0.5 text-[10px] text-white backdrop-blur-sm"
          >
            delete
          </button>
        )}
      </div>

      {/* Footer: model + score */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-5 text-[10px] text-white">
        <span className="truncate opacity-90">{label}</span>
        {qcLabel && tone && (
          <span className={`flex items-center gap-1 font-medium ${isBest ? "text-emerald-300" : tone.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
            {qcLabel}
          </span>
        )}
      </div>
    </div>
  );
}

const INSPECTOR_MIN = 1;
const INSPECTOR_MAX = 4;

function CandidateInspector({
  candidate,
  onClose,
  onDelete,
}: {
  candidate: LiveCandidate;
  onClose: () => void;
  onDelete?: (id: string) => void;
}) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const dragRef   = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const pinchRef  = useRef<{ dist: number; startScale: number } | null>(null);
  const touchRef  = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const label = modelName(candidate.modelId);

  const clampI = (n: number) => Math.min(INSPECTOR_MAX, Math.max(INSPECTOR_MIN, n));

  const resetView = () => { setScale(1); setOffset({ x: 0, y: 0 }); };

  const handleImgLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (w && h) setNaturalSize({ w, h });
  }, []);

  const offsetIRef = useRef({ x: 0, y: 0 });
  useLayoutEffect(() => { offsetIRef.current = offset; }, [offset]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: offsetIRef.current.x, oy: offsetIRef.current.y };
    setIsDragging(true);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !dragRef.current) return;
    setOffset({ x: dragRef.current.ox + e.clientX - dragRef.current.sx, y: dragRef.current.oy + e.clientY - dragRef.current.sy });
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    // Extract synchronously — e.currentTarget is null inside the setScale updater.
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;
    setScale((s) => {
      const next = clampI(s * factor);
      setOffset((prev) => ({
        x: prev.x * (next / s) + cx * (1 - next / s),
        y: prev.y * (next / s) + cy * (1 - next / s),
      }));
      return next;
    });
  }, []);

  const onDoubleClick = useCallback(() => {
    if (scale > 1) resetView(); else setScale(2);
  }, [scale]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startScale: scale };
      touchRef.current = null;
    } else if (e.touches.length === 1 && scale > 1) {
      touchRef.current = { sx: e.touches[0].clientX, sy: e.touches[0].clientY, ox: offset.x, oy: offset.y };
      pinchRef.current = null;
    }
  }, [scale, offset]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      setScale(clampI(pinchRef.current.startScale * (Math.hypot(dx, dy) / pinchRef.current.dist)));
    } else if (e.touches.length === 1 && touchRef.current) {
      setOffset({ x: touchRef.current.ox + e.touches[0].clientX - touchRef.current.sx, y: touchRef.current.oy + e.touches[0].clientY - touchRef.current.sy });
    }
  }, []);

  const onTouchEnd = useCallback(() => {
    pinchRef.current = null; touchRef.current = null;
    if (scale < 1.05) resetView();
  }, [scale]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{label}</p>
            <p className="line-clamp-2 text-xs text-white/45">{candidate.prompt ?? "Generated candidate"}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {(() => {
              const qcLabel = formatQcScore(candidate.score);
              return qcLabel ? (
              <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-xs text-emerald-300">
                QC {qcLabel}
              </span>
              ) : null;
            })()}
            <a
              href={candidate.imageUrl}
              download
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70 hover:bg-white/10"
            >
              Download
            </a>
            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(candidate.id);
                  onClose();
                }}
                className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-200 hover:bg-red-400/10"
              >
                Delete
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-neutral-950">
              Close
            </button>
          </div>
        </div>

        <div
          className={`relative flex select-none items-center justify-center overflow-hidden bg-black ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
          style={{
            touchAction: scale > 1 ? "none" : "pan-y",
            ...(naturalSize
              ? { aspectRatio: `${naturalSize.w} / ${naturalSize.h}`, maxHeight: "72vh", width: "100%" }
              : { minHeight: "300px", width: "100%" }),
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onWheel={onWheel}
          onDoubleClick={onDoubleClick}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={candidate.imageUrl}
            alt={label}
            className="h-full w-full object-contain"
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transformOrigin: "center center" }}
            draggable={false}
            onLoad={handleImgLoad}
          />
          {scale === 1 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center" aria-hidden>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-white/50 backdrop-blur-sm">
                scroll or double-click to zoom · drag to pan
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
          <button type="button" onClick={() => setScale((s) => clampI(s - 0.25))}
            className="h-9 rounded-lg border border-white/10 px-3 text-sm hover:bg-white/10">−</button>
          <span className="w-16 text-center text-xs text-white/55">{Math.round(scale * 100)}%</span>
          <button type="button" onClick={() => setScale((s) => clampI(s + 0.25))}
            className="h-9 rounded-lg border border-white/10 px-3 text-sm hover:bg-white/10">+</button>
          <button type="button" onClick={resetView}
            className="h-9 rounded-lg border border-white/10 px-3 text-xs text-white/70 hover:bg-white/10">Fit</button>
        </div>
      </div>
    </div>
  );
}

// Live parallel candidates: skeletons while waiting, fade-in as each lands, ranked QC scores.
export function CandidateGrid({
  candidates,
  isGenerating = false,
  onDeleteCandidate,
}: {
  candidates: LiveCandidate[];
  isGenerating?: boolean;
  onDeleteCandidate?: (id: string) => void;
}) {
  const [inspected, setInspected] = useState<LiveCandidate | null>(null);
  if (candidates.length === 0 && !isGenerating) return null;

  const scored = candidates.filter((c) => isFiniteNumber(c.score));
  const sortedScored = [...scored].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const bestCandidateId = sortedScored[0] && (sortedScored[0].score ?? 0) >= 0.75 ? sortedScored[0].id : undefined;

  // Rank scored candidates highest-first so badges line up with the numbers.
  const rankById = new Map<string, number>();
  sortedScored.forEach((c, i) => rankById.set(c.id, i + 1));

  const slots = Math.max(SLOT_COUNT, candidates.length);
  const emptySlots = Math.max(0, slots - candidates.length);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-medium text-neutral-500">
          {isGenerating && candidates.length === 0 ? "Preparing options…" : "Options"}
        </p>
        {candidates.length > 0 && (
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-500">
            {scored.length}/{candidates.length} scored
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {candidates.map((c) => {
          if (c.queueStatus && !c.imageUrl) {
            return <SkeletonSlot key={c.id} label={queueLabel(c)} />;
          }
          const isBest = c.id === bestCandidateId;
          return (
            <CandidateCard
              key={c.id}
              candidate={c}
              rank={rankById.get(c.id)}
              isBest={isBest}
              onInspect={setInspected}
              onDelete={onDeleteCandidate}
            />
          );
        })}
        {isGenerating &&
          Array.from({ length: emptySlots }).map((_, i) => <SkeletonSlot key={`skeleton-${i}`} />)}
      </div>
      {inspected && (
        <CandidateInspector
          candidate={inspected}
          onClose={() => setInspected(null)}
          onDelete={onDeleteCandidate}
        />
      )}
    </div>
  );
}
