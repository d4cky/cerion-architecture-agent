// Build-time facts for the landing page's server components (StatsBand, UnderTheHood, Features):
// read from the product's own configuration so they can't go stale or be rounded up.
//
// SERVER COMPONENTS ONLY. This module pulls in the model registry, which carries provider
// endpoint ids that must never reach a browser bundle; lib/landing/__tests__/bundle-hygiene.test.ts
// fails if a client component imports it.
import { MODEL_SPECS } from "@/lib/engine/models/registry";
import { MODE_WEIGHTS } from "@/lib/engine/qc";
import { WORKFLOW_MODES, WORKFLOW_ORDER } from "@/lib/studio/modeConfig";
import { QC_DIMENSIONS } from "@/lib/landing/tech";

const liveModels = () => MODEL_SPECS.filter((m) => m.status !== "retired");

export function qcWeightsByWorkflow() {
  return WORKFLOW_ORDER.map((k) => ({
    workflow: k,
    label: WORKFLOW_MODES[k].label,
    weights: QC_DIMENSIONS.map((d) => ({ key: d.key, label: d.label, weight: MODE_WEIGHTS[k][d.key] })),
  }));
}

export function productFacts() {
  const models = liveModels();
  return {
    models: models.length,
    modelLabels: models.map((m) => m.label),
    workflows: WORKFLOW_ORDER.length,
    qcDimensions: QC_DIMENSIONS.length,
    cheapestUsd: Math.min(...models.map((m) => m.costUsd)),
  };
}

/** Display name + price per model, for the budget planner (labels only — no provider ids). */
export function modelPrices(): { label: string; costUsd: number }[] {
  const seen = new Set<string>();
  return liveModels()
    .filter((m) => m.fanOut)
    .filter((m) => (seen.has(m.label) ? false : (seen.add(m.label), true)))
    .map((m) => ({ label: m.label, costUsd: m.costUsd }));
}
