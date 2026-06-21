import type { RenderComment } from "./types";
import { clampUnit } from "@/lib/canvas/projection";

// Projection helpers live in the neutral canvas module now (cursors use them too); re-export
// so existing comment imports keep working.
export { clampUnit, projectPoint, unprojectPoint, isWithinBox, type ViewTransform } from "@/lib/canvas/projection";

/**
 * Convert an absolute pointer position into a normalised point inside a rectangle.
 * Returns fractions (0..1) clamped to the box, so a pin maps correctly across screens.
 */
export function relativePoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  return {
    x: clampUnit((clientX - rect.left) / rect.width),
    y: clampUnit((clientY - rect.top) / rect.height),
  };
}

/** Split a list into open vs resolved, each ordered oldest-first by created_at. */
export function splitComments(comments: RenderComment[]): {
  active: RenderComment[];
  resolved: RenderComment[];
} {
  const byTime = (a: RenderComment, b: RenderComment) => a.created_at.localeCompare(b.created_at);
  return {
    active: comments.filter((c) => !c.resolved).sort(byTime),
    resolved: comments.filter((c) => c.resolved).sort(byTime),
  };
}

/**
 * Who can resolve or delete a comment: its author, or the project owner. Mirrors the RLS
 * policy so the UI hides controls the server would reject anyway.
 */
export function canModifyComment(
  comment: Pick<RenderComment, "author_email" | "user_id">,
  viewer: { email?: string | null; id?: string | null; isOwner?: boolean },
): boolean {
  if (viewer.isOwner) return true;
  if (viewer.id && comment.user_id && viewer.id === comment.user_id) return true;
  if (viewer.email && comment.author_email) {
    return viewer.email.toLowerCase() === comment.author_email.toLowerCase();
  }
  return false;
}

/** "you" first name from an email local part, for the pin author tag. */
export function authorName(email: string): string {
  return (email.split("@")[0] || email).trim() || email;
}

/** Compact relative time: "just now", "5m", "3h", "2d", or a date past a week. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const secs = Math.max(0, Math.floor((now - then) / 1000));
  if (secs < 45) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(then).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
