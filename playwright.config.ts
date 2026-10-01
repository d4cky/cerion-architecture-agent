import "dotenv/config";
import { defineConfig } from "@playwright/test";

// QA e2e suite — runs against prod by default (see tests/TEST_CASES.md).
// BASE_URL            override target (default https://architect-loop.vercel.app)
// QA_LIVE_GEN=1       enable the single paid Seedream generation (~$0.03, default OFF)
// Authenticated specs self-skip unless tests/e2e/.auth/storageState.json exists
// (capture it once with `npm run qa:session` — see tests/e2e/README.md).
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  retries: 0,
  workers: 4,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: process.env.BASE_URL ?? "https://architect-loop.vercel.app",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "no-auth", testMatch: /(no-auth|bundle-secrets|auth-pkce)\.spec\.ts/ },
    {
      name: "authenticated",
      testMatch: /(authenticated|live-gen)\.spec\.ts/,
      // Live generation polls the engine queue; give it room.
      timeout: 240_000,
    },
  ],
});
