import { useCallback, useEffect, useRef, useState } from "react";

/** Category of a history step — drives the icon shown in the history list. */
export type HistoryKind =
  | "original" | "basic" | "curve" | "hsl" | "mask" | "preset" | "reset" | "edit";

interface Entry<T> {
  value: T;
  label: string;
  kind: HistoryKind;
}

interface HistoryState<T> {
  past: Entry<T>[];
  present: Entry<T>;
  future: Entry<T>[];
}

/** One row in the linear edit timeline (past → present → redoable future). */
export interface HistoryStep {
  label: string;
  kind: HistoryKind;
  index: number;
}

/**
 * Generic bounded undo/redo stack holding immutable snapshots of state `T`.
 * Used by both the mask editor (ImageData snapshots) and the adjustment recipe.
 *
 * Each commit carries a human-readable `label` so callers can render a history
 * list ("Exposure", "Curve", "Mask applied", …) and jump to any step.
 *
 * Live drags use `preview()` for the in-flight value and `commit()` on release:
 * `preview()` snapshots the pre-drag state as a baseline so a single history
 * entry spans the whole gesture (and jumping back actually restores the value).
 */
export function useHistory<T>(initial: T, limit = 30, initialLabel = "Original") {
  const [state, setState] = useState<HistoryState<T>>({
    past: [],
    present: { value: initial, label: initialLabel, kind: "original" },
    future: [],
  });

  // Mirror of present (read by preview without a setState round-trip) and the
  // captured baseline for the current preview gesture (null when not previewing).
  const presentRef = useRef(state.present);
  useEffect(() => { presentRef.current = state.present; }, [state.present]);
  const baseline = useRef<Entry<T> | null>(null);

  /** Commit a new state, pushing the previous onto the undo stack. */
  const push = useCallback((next: T, label = "Edit", kind: HistoryKind = "edit") => {
    baseline.current = null;
    setState((s) => {
      const past = [...s.past, s.present];
      if (past.length > limit) past.shift();
      return { past, present: { value: next, label, kind }, future: [] };
    });
  }, [limit]);

  /** Replace present without creating a history entry or capturing a baseline. */
  const replace = useCallback((next: T) => {
    setState((s) => ({ ...s, present: { ...s.present, value: next } }));
  }, []);

  /** Live-preview a value during a drag; captures the pre-drag baseline once. */
  const preview = useCallback((next: T) => {
    if (baseline.current === null) baseline.current = presentRef.current;
    setState((s) => ({ ...s, present: { ...s.present, value: next } }));
  }, []);

  /** Finish a preview gesture: record one entry from baseline → current value. */
  const commit = useCallback((label = "Edit", kind: HistoryKind = "edit") => {
    const base = baseline.current;
    baseline.current = null;
    if (!base) return; // nothing previewed → no spurious entry
    setState((s) => {
      const past = [...s.past, base];
      if (past.length > limit) past.shift();
      return { past, present: { value: s.present.value, label, kind }, future: [] };
    });
  }, [limit]);

  const undo = useCallback(() => {
    baseline.current = null;
    setState((s) => {
      if (s.past.length === 0) return s;
      const past = [...s.past];
      const prev = past.pop()!;
      return { past, present: prev, future: [s.present, ...s.future] };
    });
  }, []);

  const redo = useCallback(() => {
    baseline.current = null;
    setState((s) => {
      if (s.future.length === 0) return s;
      const future = [...s.future];
      const next = future.shift()!;
      return { past: [...s.past, s.present], present: next, future };
    });
  }, []);

  const reset = useCallback((value: T, label = "Original", kind: HistoryKind = "original") => {
    baseline.current = null;
    setState({ past: [], present: { value, label, kind }, future: [] });
  }, []);

  /** Jump to an absolute index in the linear timeline (past+present+future). */
  const jumpTo = useCallback((index: number) => {
    baseline.current = null;
    setState((s) => {
      const all = [...s.past, s.present, ...s.future];
      const i = Math.max(0, Math.min(all.length - 1, index));
      return { past: all.slice(0, i), present: all[i], future: all.slice(i + 1) };
    });
  }, []);

  const timeline: HistoryStep[] = [...state.past, state.present, ...state.future].map(
    (e, i) => ({ label: e.label, kind: e.kind, index: i }),
  );

  return {
    present: state.present.value,
    push,
    replace,
    preview,
    commit,
    undo,
    redo,
    reset,
    jumpTo,
    timeline,
    position: state.past.length, // index of the present step in `timeline`
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
