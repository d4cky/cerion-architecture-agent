// Shared canvas projection: a single source of truth for mapping IMAGE-space anchors
// (fractions 0..1 of the image content) to/from on-screen pixels under the viewport's
// zoom/pan transform. Used by both comment pins and live teammate cursors so anything
// anchored to image content tracks it identically across every collaborator's view.

/** Clamp a number into the 0..1 unit range. */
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

/** Is a projected pixel position within the visible image box (so its marker should show)? */
export function isWithinBox(px: number, py: number, v: ViewTransform, margin = 0): boolean {
  return px >= -margin && px <= v.width + margin && py >= -margin && py <= v.height + margin;
}
