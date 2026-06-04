import { fal } from "@fal-ai/client";

if (typeof window === "undefined") {
  // Node (e.g. smoke script): use the key directly. Never bundled to the client.
  if (process.env.FAL_KEY) fal.config({ credentials: process.env.FAL_KEY });
} else {
  // Browser: go through the guarded proxy. The key never reaches the client.
  fal.config({ proxyUrl: "/api/fal" });
}

export { fal };
