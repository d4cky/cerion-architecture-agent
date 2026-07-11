import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Regression guard: lib/thumbnail.ts loads `sharp` at runtime via dynamic import to build render
// thumbnails. It was only ever present transitively (Next's optional image-optimizer dep), so it
// resolved locally but the native binary was dropped from the Vercel serverless bundle — thumbnail
// generation threw, was silently swallowed, and the dashboard showed broken images. `sharp` must
// stay a *direct* dependency so `npm install` on deploy installs the platform binary.
describe("thumbnail native dependency", () => {
  const pkg = JSON.parse(
    readFileSync(join(process.cwd(), "package.json"), "utf8"),
  ) as { dependencies?: Record<string, string> };

  it("declares sharp as a direct dependency", () => {
    expect(pkg.dependencies?.sharp).toBeTruthy();
  });
});
