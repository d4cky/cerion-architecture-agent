import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Expose git SHA on Vercel so UI/API can confirm which deployment is live.
  env: {
    NEXT_PUBLIC_BUILD_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
  },
  // images from Supabase storage signed URLs are fetched client-side; no remotePatterns needed for <img>.
};

export default nextConfig;
