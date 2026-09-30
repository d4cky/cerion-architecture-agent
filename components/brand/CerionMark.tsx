/**
 * The Cerion mark as SVG tiles, traced from public/brand/cerion-logo-*.png. Being real shapes (not
 * a bitmap) lets each brick animate on its own — the loader assembles the mark tile by tile — and
 * keeps it crisp at any size. `tone` picks the variant for the surface it sits on.
 *
 * Server-safe (no hooks); animation is opt-in via `assemble`, driven by CSS so it runs before any
 * JavaScript has loaded.
 */

type Tile = { x: number; y: number; w: number; h: number; kind: "ink" | "gray" | "accent" };

// Coordinates in the 512px source image's space; the viewBox crops to the mark.
const TILES: Tile[] = [
  { x: 115, y: 110, w: 50, h: 50, kind: "gray" },
  { x: 168, y: 110, w: 85, h: 50, kind: "ink" },
  { x: 257, y: 110, w: 86, h: 50, kind: "ink" },
  { x: 348, y: 110, w: 52, h: 50, kind: "accent" },
  { x: 115, y: 165, w: 50, h: 50, kind: "ink" },
  { x: 168, y: 165, w: 204, h: 32, kind: "ink" },
  { x: 115, y: 219, w: 50, h: 50, kind: "ink" },
  { x: 168, y: 197, w: 37, h: 116, kind: "ink" },
  { x: 115, y: 272, w: 50, h: 50, kind: "ink" },
  { x: 115, y: 325, w: 50, h: 88, kind: "gray" },
  { x: 190, y: 342, w: 126, h: 18, kind: "ink" },
  // The stem continues past the orange leg into the inner bar (an L, not a floating bar).
  { x: 190, y: 311, w: 16, h: 33, kind: "ink" },
  { x: 168, y: 380, w: 85, h: 33, kind: "ink" },
  { x: 257, y: 380, w: 86, h: 33, kind: "ink" },
  { x: 347, y: 380, w: 55, h: 33, kind: "ink" },
];

// The orange "U" that cradles the inner bar.
const ACCENT_U = "M168 313h22v47h126v-48h36v65H168z";

const PALETTE = {
  light: { ink: "#39424c", gray: "#c7c7c7", accent: "#ff5722", slash: "#ffffff" },
  dark: { ink: "#e7e5e1", gray: "#8e959c", accent: "#ff5722", slash: "#0b0d10" },
} as const;

export function CerionMark({
  size = 32,
  tone = "dark",
  assemble = false,
  className = "",
  title = "Cerion",
}: {
  size?: number;
  /** "dark" = for dark surfaces (light tiles); "light" = for light surfaces (ink tiles). */
  tone?: "light" | "dark";
  /** Tiles drop into place one after another (CSS; reduced-motion shows them immediately). */
  assemble?: boolean;
  className?: string;
  title?: string;
}) {
  const c = PALETTE[tone];
  return (
    <svg
      width={size}
      height={size}
      viewBox="105 100 305 323"
      role="img"
      aria-label={title}
      className={`${assemble ? "cerion-mark-assemble" : ""} ${className}`}
    >
      {TILES.map((t, i) => (
        <rect
          key={i}
          x={t.x}
          y={t.y}
          width={t.w}
          height={t.h}
          rx={2}
          fill={c[t.kind]}
          style={assemble ? ({ "--i": i } as React.CSSProperties) : undefined}
        />
      ))}
      <path d={ACCENT_U} fill={c.accent} style={assemble ? ({ "--i": TILES.length } as React.CSSProperties) : undefined} />
      {/* The diagonal cut through the bottom-left tile. */}
      <path d="M117 411 163 327" stroke={c.slash} strokeWidth={3} style={assemble ? ({ "--i": 9 } as React.CSSProperties) : undefined} />
    </svg>
  );
}
