import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

// The landing page replays real renders (lib/landing/session.ts). Their optimised copies ship in
// public/landing/real once scripts/landing/fetch-renders.mjs has run; until then the page serves
// them from the R2 CDN through the image optimiser, which needs the CDN host allowed below.
const landingRendersLocal = fs.existsSync(path.join(process.cwd(), "public/landing/real/manifest.json"));
const r2Base = process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Expose git SHA on Vercel so UI/API can confirm which deployment is live.
  env: {
    NEXT_PUBLIC_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    NEXT_PUBLIC_LANDING_RENDERS: landingRendersLocal ? "local" : "cdn",
  },

  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: r2Base ? [new URL(`${r2Base}/**`)] : [],
  },

  // `sharp` is a native module loaded at runtime by the thumbnail function (lib/thumbnail.ts).
  // Externalizing it keeps Next's output-file-tracer from trying to bundle its platform-specific
  // `.node` binaries into the serverless function — bundling silently drops the linux binary on
  // Vercel, which made thumbnail generation throw (and, being best-effort, fail silently).
  serverExternalPackages: ["sharp"],
  // Product renders are plain <img> from the CDN; the optimiser above is only for the landing page.

  // Don't advertise the framework version.
  poweredByHeader: false,

  // Baseline security headers on every response. `frame-ancestors 'none'` blocks
  // clickjacking; nosniff stops MIME confusion; a tight referrer/permissions policy
  // limits what leaks to third parties. (A full CSP is intentionally omitted — the app
  // uses an inline theme script plus Supabase/fal hosts; a strict CSP needs a nonce
  // pipeline and would otherwise break those. frame-ancestors is the safe subset.)
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
    ];
  },
};

export default nextConfig;
