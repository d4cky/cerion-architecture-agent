import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig "paths" (@/*) resolved natively by Vite 7+ — the vite-tsconfig-paths plugin is no longer needed.
  resolve: { tsconfigPaths: true },
  test: { environment: "node", include: ["**/*.test.ts"] },
});
