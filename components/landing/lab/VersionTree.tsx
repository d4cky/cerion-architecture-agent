"use client";

import { useState } from "react";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { MASK_EDIT, V1, V2, V3, V4, type SessionRender } from "@/lib/landing/session";

/**
 * A project is a tree, not a folder: every version keeps the instruction that made it and the
 * version it grew from, and any version can start the next branch. This is the example project's
 * tree — v1 branched twice (a masked material study, a relight), v2 twice more (a new view, a
 * dusk) — laid out the way the studio's own version tree shows it (components/canvas/VersionTimeline).
 */
interface TreeNode {
  r: SessionRender;
  parent: SessionRender | null;
  depth: number;
  how: string;
}

const TREE: readonly TreeNode[] = [
  { r: V1, parent: null, depth: 0, how: "From the massing" },
  { r: MASK_EDIT, parent: V1, depth: 1, how: "Masked edit" },
  { r: V2, parent: V1, depth: 1, how: "Relit" },
  { r: V3, parent: V2, depth: 2, how: "New view · 2 models compared" },
  { r: V4, parent: V2, depth: 2, how: "Relit · 2 models compared" },
];

export function VersionTree() {
  const [selected, setSelected] = useState<string>(V4.id);
  const [working, setWorking] = useState<string>(V4.id);
  const node = TREE.find((n) => n.r.id === selected) ?? TREE[0];
  const workingNode = TREE.find((n) => n.r.id === working) ?? TREE[0];

  return (
    <div className="grid flex-1 gap-4 px-5 pb-5 sm:px-6 sm:pb-6 md:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
      <div className="min-w-0">
        <div className="relative aspect-video overflow-hidden rounded-xl bg-black/40 ring-1 ring-white/10">
          <RenderImage key={node.r.id} id={node.r.id} alt={`${node.r.label} — ${node.r.title}`} lazy className="absolute inset-0 animate-fade-scale-in" />
          <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
            {node.r.label} · {node.r.title}
          </span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-white/75">&ldquo;{node.r.typed || node.r.prompt}&rdquo;</p>
        <p className="mt-1 text-xs text-white/45">
          {node.parent ? `Branched from ${node.parent.label}` : "The first version"} · {node.r.modelLabel}
          {node.r.qc !== null && ` · QC ${node.r.qc.toFixed(2)}`}
        </p>
      </div>

      <div className="flex min-w-0 flex-col">
        <p className="font-display text-[10px] uppercase tracking-[0.18em] text-white/40">Version tree</p>
        <ul className="mt-2 space-y-1" role="listbox" aria-label="Versions of the example project">
          {TREE.map((n) => {
            const active = n.r.id === selected;
            return (
              <li key={n.r.id} style={{ paddingLeft: n.depth * 16 }} className="relative">
                {n.depth > 0 && <span aria-hidden className="absolute bottom-1/2 top-[-6px] w-2 rounded-bl border-b border-l border-white/20" style={{ left: n.depth * 16 - 10 }} />}
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => setSelected(n.r.id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                    active ? "bg-white/[0.09] ring-1 ring-cerion-accent/60" : "hover:bg-white/[0.05]"
                  }`}
                >
                  <RenderImage id={n.r.id} alt="" thumb lazy className="h-8 w-12 shrink-0 rounded" />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-cerion-paper">
                      {n.r.label} {n.r.id === working && <span className="ml-1 rounded-sm bg-cerion-accent px-1 py-px text-[9px] font-semibold uppercase text-white">working</span>}
                    </span>
                    <span className="block truncate text-[11px] text-white/45">{n.how}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={() => setWorking(selected)}
            disabled={selected === working}
            className="w-full rounded-lg border border-white/15 px-3 py-2 text-sm font-medium text-cerion-paper transition-colors hover:border-cerion-accent/60 hover:bg-white/[0.04] disabled:cursor-default disabled:opacity-40"
          >
            Branch from {node.r.label}
          </button>
          <p className="mt-2 text-[11px] leading-snug text-white/45" aria-live="polite">
            Your next instruction starts from {workingNode.r.label}. Nothing above it is lost.
          </p>
        </div>
      </div>
    </div>
  );
}
