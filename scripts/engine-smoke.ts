/**
 * Dev-only smoke test — Phase 3 acceptance.
 * Runs the engine with the SERVER adapters (provider keys from .env; the browser goes through
 * the engine gateway instead). Verifies the provider catalog + orchestrate logic end to end.
 *
 *   cp .env.example .env && fill the provider key
 *   npm run smoke -- "https://your/sample-render.png"
 */
import "dotenv/config";
import { orchestrate } from "@/lib/engine/orchestrator";
import { serverAdapters } from "@/lib/engine/serverAdapters";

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
    { adapters: serverAdapters() },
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
