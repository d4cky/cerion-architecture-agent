import type { NextConfig } from "next";

const r2Base = process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Expose git SHA on Vercel so UI/API can confirm which deployment is live.
  env: {
    NEXT_PUBLIC_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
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

  // Don't advertise the framework version.
  poweredByHeader: false,

  // Baseline security headers on every response. `frame-ancestors 'none'` blocks
  // clickjacking; nosniff stops MIME confusion; a tight referrer/permissions policy
  // limits what leaks to third parties. (A full CSP is intentionally omitted — the app
  // uses an inline theme script plus Supabase hosts; a strict CSP needs a nonce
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
