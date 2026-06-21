"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MessageSquarePlus, RotateCcw, Trash2, X } from "lucide-react";
import type { RenderComment } from "@/lib/comments/types";
import {
  authorName,
  canModifyComment,
  relativePoint,
  splitComments,
  timeAgo,
} from "@/lib/comments/helpers";
import { userColor } from "@/lib/presence/userColor";

interface Viewer {
  email?: string | null;
  id?: string | null;
  isOwner: boolean;
}

interface Props {
  versionId: string;
  commentMode: boolean;
  onExitCommentMode: () => void;
  viewer: Viewer;
  /** Notify collaborators (broadcastSync) that comments changed. */
  onChanged: () => void;
  /** Live image zoom. Markers/cards counter-scale by 1/scale so they stay readable while
   *  their positions still track the zoomed/panned image. */
  scale?: number;
}

async function fetchComments(versionId: string): Promise<RenderComment[]> {
  const res = await fetch(`/api/versions/${versionId}/comments`);
  if (!res.ok) throw new Error("failed to load comments");
  return ((await res.json()) as { comments: RenderComment[] }).comments;
}

/**
 * Figma-style contextual comments overlaid on the render. The root is pointer-events-none
 * so zoom/pan beneath it keep working — only the pins, popovers and (in comment mode) the
 * click-catcher opt back into pointer events.
 */
export default function CommentLayer({ versionId, commentMode, onExitCommentMode, viewer, onChanged, scale = 1 }: Props) {
  const inv = 1 / scale; // counter-scale factor so overlaid UI stays a constant on-screen size
  const queryClient = useQueryClient();
  const rootRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [body, setBody] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data: comments = [] } = useQuery({
    queryKey: ["comments", versionId],
    queryFn: () => fetchComments(versionId),
    enabled: !!versionId,
  });
  const { active, resolved } = splitComments(comments);
  const visible = showResolved ? [...active, ...resolved] : active;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["comments", versionId] });
    onChanged();
  }

  function placePin(e: React.MouseEvent) {
    const el = rootRef.current;
    if (!el) return;
    const point = relativePoint(e.clientX, e.clientY, el.getBoundingClientRect());
    setOpenId(null);
    setDraft(point);
    setBody("");
  }

  async function submitDraft() {
    if (!draft || !body.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/versions/${versionId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: body.trim(), x: draft.x, y: draft.y }),
      });
      if (res.ok) {
        setDraft(null);
        setBody("");
        onExitCommentMode();
        refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleResolved(c: RenderComment) {
    setBusy(true);
    try {
      const res = await fetch(`/api/comments/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolved: !c.resolved }),
      });
      if (res.ok) { setOpenId(null); refresh(); }
    } finally {
      setBusy(false);
    }
  }

  async function remove(c: RenderComment) {
    setBusy(true);
    try {
      const res = await fetch(`/api/comments/${c.id}`, { method: "DELETE" });
      if (res.ok) { setOpenId(null); refresh(); }
    } finally {
      setBusy(false);
    }
  }

  // Anchor popovers left/right + up/down of the pin depending on which quadrant it's in,
  // so a card near an edge stays on-canvas. Counter-scaled (1/scale) to stay readable.
  function anchorStyle(x: number, y: number): React.CSSProperties {
    return {
      left: `${x * 100}%`,
      top: `${y * 100}%`,
      transformOrigin: `${x > 0.6 ? "right" : "left"} ${y > 0.7 ? "bottom" : "top"}`,
      transform: `translate(${x > 0.6 ? "-100%" : "0"}, ${y > 0.7 ? "-100%" : "0"}) translate(${x > 0.6 ? "-12px" : "16px"}, ${y > 0.7 ? "-12px" : "12px"}) scale(${inv})`,
    };
  }

  return (
    <div
      ref={rootRef}
      // Stop pointerdown from reaching RenderViewport's drag handler (which would
      // setPointerCapture + preventDefault and eat the click). Only fires when the press
      // actually lands on comment UI; pressing the image elsewhere still pans normally.
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-none absolute inset-0 z-40"
    >
      {/* Comment-mode: full-area click catcher + a discoverability hint. */}
      {commentMode && (
        <>
          <button
            type="button"
            aria-label="Click on the render to drop a comment"
            onClick={placePin}
            className="pointer-events-auto absolute inset-0 z-10 cursor-crosshair"
          />
          {!draft && (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center">
              <span
                style={{ transform: `scale(${inv})`, transformOrigin: "top center" }}
                className="inline-flex items-center gap-1.5 rounded-full bg-cerion-accent px-3 py-1.5 text-xs font-semibold text-white shadow-lg"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" /> Click anywhere on the render to comment
              </span>
            </div>
          )}
        </>
      )}

      {/* Existing pins */}
      {visible.map((c, i) => {
        const color = userColor(c.author_email);
        const isOpen = openId === c.id;
        const canMod = canModifyComment(c, viewer);
        return (
          <div key={c.id} className="pointer-events-none absolute inset-0 z-20">
            <span
              className="absolute"
              style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, transform: `translate(-50%, -50%) scale(${inv})` }}
            >
              <button
                type="button"
                onClick={() => { setDraft(null); setOpenId(isOpen ? null : c.id); }}
                style={{ backgroundColor: color }}
                className={`pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full rounded-bl-none text-xs font-bold text-white shadow-lg ring-2 ring-white transition-transform hover:scale-110 dark:ring-neutral-900 ${c.resolved ? "opacity-50" : ""} ${isOpen ? "scale-110 ring-cerion-accent" : ""}`}
                title={`${authorName(c.author_email)} · ${timeAgo(c.created_at)}`}
              >
                {c.resolved ? <Check className="h-4 w-4" /> : i + 1}
              </button>
            </span>

            {isOpen && (
              <div
                style={anchorStyle(c.x, c.y)}
                className="pointer-events-auto absolute z-30 w-72 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
              >
                <div className="flex items-center gap-2.5 px-4 pt-3.5">
                  <span style={{ backgroundColor: color }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white">
                    {authorName(c.author_email).slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">{authorName(c.author_email)}</p>
                    <p className="text-[11px] text-neutral-400">
                      {timeAgo(c.created_at)}{c.resolved ? " · resolved" : ""}
                    </p>
                  </div>
                  <button type="button" onClick={() => setOpenId(null)} aria-label="Close" className="rounded-lg p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="whitespace-pre-wrap break-words px-4 py-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-200">{c.body}</p>
                {canMod && (
                  <div className="flex items-center gap-1 border-t border-neutral-100 px-2 py-2 dark:border-neutral-800">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => toggleResolved(c)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      {c.resolved ? <><RotateCcw className="h-3.5 w-3.5" /> Reopen</> : <><Check className="h-3.5 w-3.5 text-emerald-500" /> Resolve</>}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => remove(c)}
                      className="ml-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-red-500 transition-colors hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* New-comment composer */}
      {draft && (
        <div className="pointer-events-none absolute inset-0 z-30">
          <span
            style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, transform: `translate(-50%, -50%) scale(${inv})` }}
            className="absolute h-8 w-8 animate-pulse rounded-full rounded-bl-none bg-cerion-accent shadow-lg ring-2 ring-white dark:ring-neutral-900"
          />
          <div style={anchorStyle(draft.x, draft.y)} className="pointer-events-auto absolute z-40 w-72 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-700 dark:bg-neutral-900">
            <textarea
              autoFocus
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submitDraft();
                if (e.key === "Escape") { setDraft(null); onExitCommentMode(); }
              }}
              placeholder="Add a comment…"
              rows={3}
              className="w-full resize-none border-0 px-4 py-3 text-sm outline-none focus:ring-0 dark:bg-neutral-900"
            />
            <div className="flex items-center justify-between gap-2 border-t border-neutral-100 px-3 py-2 dark:border-neutral-800">
              <span className="text-[10px] text-neutral-400">⌘↵ to send</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setDraft(null); onExitCommentMode(); }} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!body.trim() || busy}
                  onClick={submitDraft}
                  className="rounded-lg bg-cerion-accent px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cerion-accent-dark disabled:opacity-40"
                >
                  {busy ? "Posting…" : "Comment"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Resolved toggle */}
      {resolved.length > 0 && !commentMode && (
        <button
          type="button"
          onClick={() => setShowResolved((v) => !v)}
          style={{ transform: `scale(${inv})`, transformOrigin: "bottom left" }}
          className="pointer-events-auto absolute bottom-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur transition-colors hover:bg-black/75"
        >
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          {showResolved ? "Hide" : "Show"} {resolved.length} resolved
        </button>
      )}
    </div>
  );
}
