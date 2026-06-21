"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MessageSquarePlus, RotateCcw, Trash2, X } from "lucide-react";
import type { RenderComment } from "@/lib/comments/types";
import {
  authorName,
  canModifyComment,
  isWithinBox,
  projectPoint,
  splitComments,
  timeAgo,
  unprojectPoint,
  type ViewTransform,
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
  /** Live image zoom/pan, so anchors can be projected to the current view. */
  scale: number;
  offset: { x: number; y: number };
}

async function fetchComments(versionId: string): Promise<RenderComment[]> {
  const res = await fetch(`/api/versions/${versionId}/comments`);
  if (!res.ok) throw new Error("failed to load comments");
  return ((await res.json()) as { comments: RenderComment[] }).comments;
}

/**
 * Figma-style contextual comments. Each comment is stored in IMAGE space (0..1 fractions)
 * and re-projected to on-screen pixels every render via the live zoom/pan transform, so a
 * pin tracks the image content, stays a constant size, and hides when panned off-image.
 * Popovers portal to <body> so they're never clipped by the canvas.
 */
export default function CommentLayer({ versionId, commentMode, onExitCommentMode, viewer, onChanged, scale, offset }: Props) {
  const queryClient = useQueryClient();
  const rootRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [body, setBody] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [busy, setBusy] = useState(false);

  // ssr:false (dynamic import) guarantees we only run on the client — document is available.

  // Keep the box geometry (the image area's on-screen rect) current. Anchors are projected
  // from box.width/height + scale + offset on every render; left/top feed the portal.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, []);

  const view: ViewTransform = { scale, offset, width: box.width, height: box.height };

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
    const rect = e.currentTarget.getBoundingClientRect();
    const point = unprojectPoint(e.clientX - rect.left, e.clientY - rect.top, {
      scale, offset, width: rect.width, height: rect.height,
    });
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

  // A card anchored to a projected box-pixel, flipped to open inward, portaled to <body>
  // (screen-fixed) so it's never clipped by the canvas's overflow.
  function cardStyle(localX: number, localY: number): React.CSSProperties {
    const leftHalf = localX < box.width * 0.6;
    const topHalf = localY < box.height * 0.7;
    return {
      position: "fixed",
      left: box.left + localX,
      top: box.top + localY,
      zIndex: 60,
      transform: `translate(${leftHalf ? "0" : "-100%"}, ${topHalf ? "0" : "-100%"}) translate(${leftHalf ? "16px" : "-16px"}, ${topHalf ? "14px" : "-14px"})`,
    };
  }

  const openComment = visible.find((c) => c.id === openId) ?? null;
  const openPos = openComment ? projectPoint(openComment.x, openComment.y, view) : null;
  const draftPos = draft ? projectPoint(draft.x, draft.y, view) : null;

  return (
    <>
      <div ref={rootRef} className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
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
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cerion-accent px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
                  <MessageSquarePlus className="h-3.5 w-3.5" /> Click anywhere on the render to comment
                </span>
              </div>
            )}
          </>
        )}

        {/* Pins — projected to current view, hidden when panned off-image. */}
        {box.width > 0 && visible.map((c, i) => {
          const p = projectPoint(c.x, c.y, view);
          if (!isWithinBox(p.x, p.y, view, 4)) return null;
          const color = userColor(c.author_email);
          const isOpen = openId === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => { setDraft(null); setOpenId(isOpen ? null : c.id); }}
              style={{ left: p.x, top: p.y, backgroundColor: color, transform: "translate(-50%, -50%)" }}
              className={`pointer-events-auto absolute z-20 flex h-8 w-8 items-center justify-center rounded-full rounded-bl-none text-xs font-bold text-white shadow-lg ring-2 ring-white transition-[scale] hover:scale-110 dark:ring-neutral-900 ${c.resolved ? "opacity-50" : ""} ${isOpen ? "scale-110 ring-cerion-accent" : ""}`}
              title={`${authorName(c.author_email)} · ${timeAgo(c.created_at)}`}
            >
              {c.resolved ? <Check className="h-4 w-4" /> : i + 1}
            </button>
          );
        })}

        {/* Draft pin marker */}
        {draftPos && isWithinBox(draftPos.x, draftPos.y, view, 4) && (
          <span
            style={{ left: draftPos.x, top: draftPos.y, transform: "translate(-50%, -50%)" }}
            className="absolute z-20 h-8 w-8 animate-pulse rounded-full rounded-bl-none bg-cerion-accent shadow-lg ring-2 ring-white dark:ring-neutral-900"
          />
        )}

        {/* Resolved toggle (anchored to the canvas corner) */}
        {resolved.length > 0 && !commentMode && (
          <button
            type="button"
            onClick={() => setShowResolved((v) => !v)}
            className="pointer-events-auto absolute bottom-2.5 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur transition-colors hover:bg-black/75"
          >
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            {showResolved ? "Hide" : "Show"} {resolved.length} resolved
          </button>
        )}
      </div>

      {/* Thread popover — portaled to <body>, positioned at the pin's screen location. */}
      {openComment && openPos && createPortal(
        (() => {
          const color = userColor(openComment.author_email);
          const canMod = canModifyComment(openComment, viewer);
          return (
            <div style={cardStyle(openPos.x, openPos.y)} className="w-72 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-700 dark:bg-neutral-900">
              <div className="flex items-center gap-2.5 px-4 pt-3.5">
                <span style={{ backgroundColor: color }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white">
                  {authorName(openComment.author_email).slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">{authorName(openComment.author_email)}</p>
                  <p className="text-[11px] text-neutral-400">{timeAgo(openComment.created_at)}{openComment.resolved ? " · resolved" : ""}</p>
                </div>
                <button type="button" onClick={() => setOpenId(null)} aria-label="Close" className="rounded-lg p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="whitespace-pre-wrap break-words px-4 py-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-200">{openComment.body}</p>
              {canMod && (
                <div className="flex items-center gap-1 border-t border-neutral-100 px-2 py-2 dark:border-neutral-800">
                  <button type="button" disabled={busy} onClick={() => toggleResolved(openComment)} className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-neutral-800">
                    {openComment.resolved ? <><RotateCcw className="h-3.5 w-3.5" /> Reopen</> : <><Check className="h-3.5 w-3.5 text-emerald-500" /> Resolve</>}
                  </button>
                  <button type="button" disabled={busy} onClick={() => remove(openComment)} className="ml-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-red-500 transition-colors hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40">
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              )}
            </div>
          );
        })(),
        document.body,
      )}

      {/* New-comment composer — portaled, anchored to the draft pin. */}
      {draft && draftPos && createPortal(
        <div style={cardStyle(draftPos.x, draftPos.y)} className="w-72 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-700 dark:bg-neutral-900">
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
              <button type="button" onClick={() => { setDraft(null); onExitCommentMode(); }} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800">Cancel</button>
              <button type="button" disabled={!body.trim() || busy} onClick={submitDraft} className="rounded-lg bg-cerion-accent px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cerion-accent-dark disabled:opacity-40">{busy ? "Posting…" : "Comment"}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
