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
        },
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
      },
      animation: {
        shimmer: "shimmer 1.8s ease-in-out infinite",
        "fade-scale-in": "fade-scale-in 180ms ease-out both",
        "badge-pop": "badge-pop 280ms ease-out both",
        caret: "caret 1s steps(1) infinite",
        "brick-bob": "brick-bob 1s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
