import { useCallback, useState } from "react";

interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

/**
 * Generic bounded undo/redo stack. Holds immutable snapshots of state `T`.
 * Used by both the mask editor (ImageData snapshots) and the adjustment recipe.
 */
export function useHistory<T>(initial: T, limit = 30) {
  const [state, setState] = useState<HistoryState<T>>({ past: [], present: initial, future: [] });

  /** Commit a new state, pushing the previous onto the undo stack. */
  const push = useCallback((next: T) => {
    setState((s) => {
      const past = [...s.past, s.present];
      if (past.length > limit) past.shift();
      return { past, present: next, future: [] };
    });
  }, [limit]);

  /** Replace present without creating a history entry (e.g. live drag preview). */
  const replace = useCallback((next: T) => {
    setState((s) => ({ ...s, present: next }));
  }, []);

  const undo = useCallback(() => {
    setState((s) => {
      if (s.past.length === 0) return s;
      const past = [...s.past];
      const prev = past.pop()!;
      return { past, present: prev, future: [s.present, ...s.future] };
    });
  }, []);

  const redo = useCallback(() => {
    setState((s) => {
      if (s.future.length === 0) return s;
      const future = [...s.future];
      const next = future.shift()!;
      return { past: [...s.past, s.present], present: next, future };
    });
  }, []);

  const reset = useCallback((value: T) => {
    setState({ past: [], present: value, future: [] });
  }, []);

  return {
    present: state.present,
    push,
    replace,
    undo,
    redo,
    reset,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
  };
}
