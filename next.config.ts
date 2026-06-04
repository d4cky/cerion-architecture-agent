import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // images from Supabase storage signed URLs are fetched client-side; no remotePatterns needed for <img>.
};

export default nextConfig;
