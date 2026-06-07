"use client";

import { useEffect, useId, useRef, useState } from "react";
import { renameProject, trashProject } from "@/lib/projects/client";

type MenuView = "actions" | "rename" | "confirmTrash";

export function ProjectActionsMenu({
  projectId,
  title,
  disabled = false,
  placement = "below",
  onRenamed,
  onTrashed,
}: {
  projectId: string;
  title: string;
  disabled?: boolean;
  /** "above" avoids clipping when the trigger sits at the bottom of a card. */
  placement?: "above" | "below";
  onRenamed?: (title: string) => void;
  onTrashed?: () => void;
}) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<MenuView>("actions");
  const [draftTitle, setDraftTitle] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setView("actions");
        setError(null);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open && view === "rename") inputRef.current?.focus();
  }, [open, view]);

  function closeMenu() {
    setOpen(false);
    setView("actions");
    setError(null);
    setDraftTitle(title);
  }

  async function handleRename() {
    const next = draftTitle.trim();
    if (!next) {
      setError("Title cannot be empty.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await renameProject(projectId, next);
      onRenamed?.(saved);
      closeMenu();
    } catch {
      setError("Could not rename project.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTrash() {
    setBusy(true);
    setError(null);
    try {
      await trashProject(projectId);
      onTrashed?.();
      closeMenu();
    } catch {
      setError("Could not move to trash.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Project options"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        disabled={disabled || busy}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
          if (open) {
            setView("actions");
            setError(null);
          }
        }}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-neutral-500 transition-colors hover:border-neutral-200 hover:bg-neutral-50 hover:text-neutral-800 disabled:opacity-40"
      >
        <span className="text-base leading-none" aria-hidden>⋯</span>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          className={`absolute right-0 z-50 w-52 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg ${
            placement === "above" ? "bottom-full mb-1" : "top-full mt-1"
          }`}
        >
          {view === "actions" && (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                onClick={() => {
                  setDraftTitle(title);
                  setView("rename");
                  setError(null);
                }}
                className="flex w-full rounded-lg px-3 py-2 text-left text-sm text-neutral-800 hover:bg-neutral-50 disabled:opacity-40"
              >
                Rename
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                onClick={() => {
                  setView("confirmTrash");
                  setError(null);
                }}
                className="flex w-full rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-40"
              >
                Move to trash
              </button>
            </>
          )}

          {view === "rename" && (
            <div className="px-2 py-1.5">
              <p className="mb-2 text-xs font-medium text-neutral-500">Rename project</p>
              <input
                ref={inputRef}
                type="text"
                value={draftTitle}
                disabled={busy}
                onChange={(e) => setDraftTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleRename();
                  if (e.key === "Escape") closeMenu();
                }}
                className="mb-2 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 text-sm outline-none focus:border-neutral-400"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRename()}
                  className="flex-1 rounded-lg bg-neutral-900 px-2 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-40"
                >
                  Save
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={closeMenu}
                  className="rounded-lg px-2 py-1.5 text-xs text-neutral-600 hover:bg-neutral-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {view === "confirmTrash" && (
            <div className="px-2 py-1.5">
              <p className="mb-2 text-xs text-neutral-600">Move this project to trash?</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTrash()}
                  className="flex-1 rounded-lg bg-red-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setView("actions")}
                  className="rounded-lg px-2 py-1.5 text-xs text-neutral-600 hover:bg-neutral-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {error && <p className="px-2 pb-1 text-xs text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
