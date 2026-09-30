import "./globals.css";
import type { Metadata } from "next";
import { Saira, Bitcount_Grid_Double } from "next/font/google";
import { Providers } from "./providers";

// Self-hosted via next/font: no render-blocking Google Fonts round-trip, automatic
// preload + size-adjust. Exposed as CSS vars consumed by tailwind's font-sans/display.
const saira = Saira({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});
const bitcount = Bitcount_Grid_Double({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Cerion",
  description: "Revision/feedback loop for architectural visualization.",
  icons: {
    icon: [
      { url: "/brand/cerion-logo-light.png", media: "(prefers-color-scheme: light)" },
      { url: "/brand/cerion-logo-dark.png", media: "(prefers-color-scheme: dark)" },
    ],
    apple: "/brand/cerion-logo-light.png",
  },
};

// Applied before paint so there's no light→dark flash on load.
// Also marks the document `js` before first paint, so JS-only effects (the pixel reveal's cover,
// the landing loader) can hide content only when something is guaranteed to reveal it again.
const THEME_SCRIPT = `(function(){document.documentElement.classList.add('js');try{var t=localStorage.getItem('theme');var d=t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${saira.variable} ${bitcount.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Warm DNS+TCP+TLS to the R2 CDN so the first render/thumbnail loads a round-trip sooner.
            No crossOrigin: <img> GETs are non-CORS, so the connection is reused as-is. */}
        {process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL && (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL} />
        )}
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
