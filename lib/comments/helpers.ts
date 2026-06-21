import type { RenderComment } from "./types";

/** Clamp a number into the 0..1 unit range (pins must stay on the canvas). */
export function clampUnit(n: number): number {
  if (Number.isNaN(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

export interface ViewTransform {
  scale: number;
  offset: { x: number; y: number };
  width: number;
  height: number;
}

/**
 * Project an image-space anchor (fractions 0..1) to a pixel position inside the image box,
 * applying the same `translate(offset) scale(scale)` (origin = box centre) the image uses.
 * This is the single source of truth: a comment is stored in image space and re-projected
 * to the current view every render, so it tracks image content under zoom/pan.
 */
export function projectPoint(x: number, y: number, v: ViewTransform): { x: number; y: number } {
  return {
    x: v.offset.x + v.width / 2 + v.scale * (x * v.width - v.width / 2),
    y: v.offset.y + v.height / 2 + v.scale * (y * v.height - v.height / 2),
  };
}

/** Inverse of projectPoint: a pixel position in the box → image-space fraction (clamped). */
export function unprojectPoint(px: number, py: number, v: ViewTransform): { x: number; y: number } {
  if (v.width <= 0 || v.height <= 0 || v.scale === 0) return { x: 0, y: 0 };
  const ix = ((px - v.offset.x - v.width / 2) / v.scale + v.width / 2) / v.width;
  const iy = ((py - v.offset.y - v.height / 2) / v.scale + v.height / 2) / v.height;
  return { x: clampUnit(ix), y: clampUnit(iy) };
}

/** Is a projected pixel position within the visible image box (so its pin should show)? */
export function isWithinBox(px: number, py: number, v: ViewTransform, margin = 0): boolean {
  return px >= -margin && px <= v.width + margin && py >= -margin && py <= v.height + margin;
}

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
