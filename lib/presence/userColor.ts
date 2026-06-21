// Stable per-user color so a person's avatar ring and live cursor always match —
// the Figma "you are teal, they are purple" identity. Brand orange leads the palette.
const CURSOR_COLORS = [
  "#ff5722", // cerion accent
  "#10b981", // emerald
  "#8b5cf6", // violet
  "#0ea5e9", // sky
  "#f43f5e", // rose
  "#f59e0b", // amber
  "#14b8a6", // teal
  "#ec4899", // pink
];

export function userColor(email: string): string {
  let h = 0;
  for (let i = 0; i < email.length; i++) h = (h * 31 + email.charCodeAt(i)) >>> 0;
  return CURSOR_COLORS[h % CURSOR_COLORS.length];
}
