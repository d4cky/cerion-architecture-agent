"use client";

import type { LiveCursor } from "@/hooks/useProjectCollab";

/**
 * Renders teammates' live cursors over a positioned (relative) container. Coordinates
 * are fractions of the container (0..1), so they map correctly across screen sizes.
 */
export default function LiveCursors({ cursors }: { cursors: LiveCursor[] }) {
  if (cursors.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {cursors.map((c) => (
        <div
          key={c.email}
          className="absolute transition-[left,top] duration-75 ease-linear"
          style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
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
      ))}
    </div>
  );
}
