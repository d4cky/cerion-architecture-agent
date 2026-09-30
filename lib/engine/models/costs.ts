import "server-only";
import { ENHANCE_STEP, MODEL_SPECS } from "./registry";

/**
 * What each run costs us, in USD — server-side only. The ledger books it (cost_usd), the Hub adds
 * it up and the service-wide backstop is measured in it; users only ever see credits
 * (registry `credits`). Kept out of the model registry so no browser bundle carries our prices:
 * lib/landing/__tests__/bundle-hygiene.test.ts fails if a client module imports this one.
 */
const COST_USD: Readonly<Record<string, number>> = {
  "nano-banana-pro": 0.15,
  "seedream-4.5": 0.03,
  "ideogram-v2": 0.08,
  "structural-lines": 0.05,
  "structural-depth": 0.05,
  "surgical-fill": 0.05,
  [ENHANCE_STEP.id]: 0.12,
};

/** Our cost for one run of a model or pipeline step; 0 for an id we don't run. */
export function costUsdFor(id: string | null | undefined): number {
  return (id && COST_USD[id]) || 0;
}

/** The cheapest active model's cost: whether the backstop leaves room for one more run. */
export const CHEAPEST_RUN_USD = Math.min(...MODEL_SPECS.filter((s) => s.status !== "retired").map((s) => costUsdFor(s.id)));
