import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./hooks/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    // The full list, in cascade order (later wins). An object-valued screen (`short`) turns off
    // Tailwind's arbitrary `min-[…]`/`max-[…]` variants, so the small phone steps are named here.
    screens: {
      mini: "360px", // below this, hide the wordmark beside the mark
      xs: "400px",
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px",
      // Phones on their side (and any short, wide window): pinned sections switch to a
      // side-by-side layout, because stacking would push content off the bottom of the screen.
      short: { raw: "(orientation: landscape) and (max-height: 540px)" },
    },
    extend: {
      fontFamily: {
        // Body / UI — Saira via next/font CSS var, with a clean sans fallback chain.
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica", "Arial", "sans-serif"],
        // Brand wordmark / display — pixel-grid face matching the logo.
        display: ["var(--font-display)", "ui-monospace", "monospace"],
      },
      colors: {
        // Cerion brand palette, derived from the logo mark.
        cerion: {
          // Dark charcoal/slate — primary brand background & ink.
          ink: "#262d34",
          "ink-soft": "#39424c",
          // Vibrant orange — high-contrast focal accent.
          accent: "#ff5722",
          "accent-soft": "#ff7a52",
          "accent-dark": "#e64a19",
          // Light grey — neutral balancer for UI segments.
          gray: "#bdbdbd",
          // True black — absolute-depth canvas.
          black: "#000000",
          // "Stage": the dark surface the public site and auth share — ink pushed toward black,
          // so the orange and the renders carry the colour. Paper is the warm off-white for text.
          stage: "#0b0d10",
          "stage-2": "#12161b",
          "stage-3": "#1a2027",
          paper: "#f2efea",
        },
      },
      transitionTimingFunction: {
        // Cerion's motion curve: fast out, long settle — things "set" into place like tiles.
        "out-expo": "cubic-bezier(0.16, 1, 0.3, 1)",
        "in-out-quart": "cubic-bezier(0.76, 0, 0.24, 1)",
      },
      keyframes: {
        shimmer: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
        "fade-scale-in": {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        "badge-pop": {
          "0%": { opacity: "0", transform: "scale(0.85) translateY(-4px)" },
          "70%": { transform: "scale(1.04) translateY(0)" },
          "100%": { opacity: "1", transform: "scale(1) translateY(0)" },
        },
        // Blinking block caret for the brand "thinking" typewriter.
        caret: {
          "0%, 49%": { opacity: "1" },
          "50%, 100%": { opacity: "0" },
        },
        // Soft up/down bob for the loading brick dots.
        "brick-bob": {
          "0%, 100%": { transform: "translateY(0)", opacity: "0.35" },
          "50%": { transform: "translateY(-4px)", opacity: "1" },
        },
        // A block settling into place: the entrance for auth steps and stage panels.
        "tile-in": {
          "0%": { opacity: "0", transform: "translateY(10px)", clipPath: "inset(0 0 100% 0)" },
          "100%": { opacity: "1", transform: "translateY(0)", clipPath: "inset(0 0 0 0)" },
        },
      },
      animation: {
        shimmer: "shimmer 1.8s ease-in-out infinite",
        "fade-scale-in": "fade-scale-in 180ms ease-out both",
        "badge-pop": "badge-pop 280ms ease-out both",
        caret: "caret 1s steps(1) infinite",
        "brick-bob": "brick-bob 1s ease-in-out infinite",
        "tile-in": "tile-in 520ms cubic-bezier(0.16, 1, 0.3, 1) both",
      },
    },
  },
  plugins: [],
} satisfies Config;
