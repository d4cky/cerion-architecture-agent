/** Short git SHA baked in at build time (Vercel sets VERCEL_GIT_COMMIT_SHA). */
export const BUILD_SHA = process.env.NEXT_PUBLIC_BUILD_SHA ?? "local";
export const BUILD_SHA_SHORT = BUILD_SHA === "local" ? "local" : BUILD_SHA.slice(0, 7);
