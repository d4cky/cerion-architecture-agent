/**
 * Dev-only smoke test — Phase 3 acceptance.
 * Runs the engine against fal DIRECTLY (node uses FAL_KEY; the proxy is browser-only).
 * Verifies model slugs + orchestrate logic before any UI exists.
 *
 *   cp .env.example .env && fill FAL_KEY
 *   npx tsx scripts/engine-smoke.ts "https://your/sample-render.png"
 */
import "dotenv/config";
import { orchestrate } from "@/lib/engine/orchestrator";

async function main() {
  const sourceImageUrl = process.argv[2];
  const out = await orchestrate(
    {
      instruction: "Make the kitchen island white marble with warmer evening lighting.",
      inputType: "photoreal_edit",
      mode: "quality",
      resolution: "draft",
      sourceImageUrl,
    },
    {
      onCandidate: (r) => console.log(`  candidate: ${r.modelId} (${r.latencyMs}ms)`),
      onGraded: (g) => console.log(`  graded:    ${g.modelId} score=${g.qc.score}`),
    },
  );

  if (!out.winner) {
    console.error("FAIL: all models errored.");
    process.exit(1);
  }
  console.log(
    `\nWINNER ${out.winner.modelId}  score=${out.winner.qc.score}  ` +
      `cost=$${out.totalCostUsd.toFixed(3)}  passed=${out.passedThreshold}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
