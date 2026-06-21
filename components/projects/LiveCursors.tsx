"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { LiveCursor } from "@/hooks/useProjectCollab";
import { isWithinBox, projectPoint, type ViewTransform } from "@/lib/canvas/projection";

/**
 * Teammate cursors. Each cursor's x/y is an IMAGE-space fraction (0..1), sent by the peer
 * after unprojecting through THEIR zoom/pan. We project it through OUR view here, so a
 * cursor lands on the same image point no matter how each collaborator has zoomed/panned —
 * constant on-screen size, and hidden when it's panned off our visible image.
 */
export default function LiveCursors({
  cursors,
  scale,
  offset,
}: {
  cursors: LiveCursor[];
  scale: number;
  offset: { x: number; y: number };
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ width: r.width, height: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const view: ViewTransform = { scale, offset, width: size.width, height: size.height };

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {size.width > 0 &&
        cursors.map((c) => {
          const p = projectPoint(c.x, c.y, view);
          if (!isWithinBox(p.x, p.y, view, 8)) return null;
          return (
            <div
              key={c.email}
              className="absolute transition-[left,top] duration-75 ease-linear"
              style={{ left: p.x, top: p.y }}
            >
              {/* Cursor arrow */}
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="drop-shadow">
                <path
                  d="M3 2L16 9.5L9.5 11L7 17L3 2Z"
                  fill={c.color}
                  stroke="white"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              </svg>
              {/* Name tag */}
              <span
                className="absolute left-4 top-4 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm"
                style={{ backgroundColor: c.color }}
              >
                {c.email.split("@")[0]}
              </span>
            </div>
          );
        })}
    </div>
  );
}
