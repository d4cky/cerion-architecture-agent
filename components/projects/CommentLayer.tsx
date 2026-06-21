"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MessageSquare, RotateCcw, Trash2, X } from "lucide-react";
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
}

async function fetchComments(versionId: string): Promise<RenderComment[]> {
  const res = await fetch(`/api/versions/${versionId}/comments`);
  if (!res.ok) throw new Error("failed to load comments");
  return ((await res.json()) as { comments: RenderComment[] }).comments;
}

/**
 * Figma-style contextual comments overlaid on the render viewport. Pins sit at normalised
 * coordinates so they track the image across screen sizes. In comment mode, clicking the
 * canvas drops a new pin; clicking a pin opens its thread (resolve / reopen / delete).
 */
export default function CommentLayer({ versionId, commentMode, onExitCommentMode, viewer, onChanged }: Props) {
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

  // Anchor popovers left/right of the pin depending on which half it's in, to avoid overflow.
  function anchorStyle(x: number, y: number): React.CSSProperties {
    return {
      left: `${x * 100}%`,
      top: `${y * 100}%`,
      transform: `translate(${x > 0.6 ? "-100%" : "0"}, ${y > 0.7 ? "-100%" : "0"}) translate(${x > 0.6 ? "-10px" : "16px"}, ${y > 0.7 ? "-10px" : "10px"})`,
    };
  }

  return (
    <div ref={rootRef} className="absolute inset-0 z-40">
      {/* Click catcher — only active while in comment mode. */}
      {commentMode && (
        <button
          type="button"
          aria-label="Click on the render to drop a comment"
          onClick={placePin}
          className="absolute inset-0 z-10 cursor-crosshair"
        />
      )}

      {/* Existing pins */}
      {visible.map((c, i) => {
        const color = userColor(c.author_email);
        const isOpen = openId === c.id;
        const canMod = canModifyComment(c, viewer);
        return (
          <div key={c.id} className="pointer-events-none absolute inset-0 z-20">
            <button
              type="button"
              onClick={() => { setDraft(null); setOpenId(isOpen ? null : c.id); }}
              style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, backgroundColor: color }}
              className={`pointer-events-auto absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full rounded-bl-none text-[11px] font-bold text-white shadow-md ring-2 ring-white transition-transform hover:scale-110 dark:ring-neutral-900 ${c.resolved ? "opacity-50" : ""}`}
              title={`${authorName(c.author_email)} · ${timeAgo(c.created_at)}`}
            >
              {c.resolved ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </button>

            {isOpen && (
              <div
                style={anchorStyle(c.x, c.y)}
                className="pointer-events-auto absolute z-30 w-64 rounded-xl border border-neutral-200 bg-white p-3 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
              >
                <div className="flex items-center gap-2">
                  <span style={{ backgroundColor: color }} className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white">
                    {authorName(c.author_email).slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-neutral-800 dark:text-neutral-100">{authorName(c.author_email)}</p>
                    <p className="text-[10px] text-neutral-400">{timeAgo(c.created_at)}{c.resolved ? " · resolved" : ""}</p>
                  </div>
                  <button type="button" onClick={() => setOpenId(null)} className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-neutral-700 dark:text-neutral-200">{c.body}</p>
                {canMod && (
                  <div className="mt-3 flex items-center gap-2 border-t border-neutral-100 pt-2 dark:border-neutral-800">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => toggleResolved(c)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      {c.resolved ? <><RotateCcw className="h-3 w-3" /> Reopen</> : <><Check className="h-3 w-3" /> Resolve</>}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => remove(c)}
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-500 hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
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
            style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%` }}
            className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full rounded-bl-none bg-cerion-accent shadow-md ring-2 ring-white dark:ring-neutral-900"
          />
          <div style={anchorStyle(draft.x, draft.y)} className="pointer-events-auto absolute z-40 w-64 rounded-xl border border-neutral-200 bg-white p-3 shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
            <textarea
              autoFocus
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submitDraft(); if (e.key === "Escape") { setDraft(null); onExitCommentMode(); } }}
              placeholder="Add a comment…"
              rows={3}
              className="w-full resize-none rounded-lg border border-neutral-300 px-2.5 py-2 text-sm outline-none focus:border-cerion-accent dark:border-neutral-700 dark:bg-neutral-800"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button type="button" onClick={() => { setDraft(null); onExitCommentMode(); }} className="rounded-md px-2.5 py-1 text-xs font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                Cancel
              </button>
              <button
                type="button"
                disabled={!body.trim() || busy}
                onClick={submitDraft}
                className="rounded-md bg-cerion-accent px-3 py-1 text-xs font-semibold text-white hover:bg-cerion-accent-dark disabled:opacity-40"
              >
                {busy ? "Posting…" : "Comment"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resolved toggle */}
      {resolved.length > 0 && !commentMode && (
        <button
          type="button"
          onClick={() => setShowResolved((v) => !v)}
          className="pointer-events-auto absolute bottom-2 left-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur hover:bg-black/75"
        >
          <MessageSquare className="h-3 w-3" />
          {showResolved ? "Hide" : "Show"} {resolved.length} resolved
        </button>
      )}
    </div>
  );
}
