import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig "paths" (@/*) resolved natively by Vite 7+ — the vite-tsconfig-paths plugin is no longer needed.
  resolve: {
    tsconfigPaths: true,
    // Server modules import Next's `server-only` marker; under test it resolves to an empty stub.
    alias: { "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)) },
  },
  test: { environment: "node", include: ["**/*.test.ts"] },
});
