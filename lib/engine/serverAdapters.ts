import "server-only";
import { MODEL_SPECS, type ModelSpec } from "./models/registry";
import { requestFor, type RouteContext } from "./providers/catalog";
import { PROVIDERS } from "./providers";
import { ProviderError } from "./providers/types";
import type { ModelAdapter } from "./adapters";

/**
 * Adapters for engine runs that happen on the server (headless CAD renders). They call the
 * provider directly — no gateway hop, and no per-call reservation, because the calling route has
 * already reserved the whole run's worst case and settles it afterwards. Outputs are provider
 * URLs; the caller persists the winner to our storage before anything is returned.
 */
function toServerAdapter(spec: ModelSpec, ctx: RouteContext): ModelAdapter {
  return {
    id: spec.id,
    supports: spec.supports,
    estimateCostUsd: () => spec.costUsd,
    generate: async (input, onProgress) => {
      const startedAt = Date.now();
      const request = requestFor(spec.id, input, spec.usesHouseStyle ? ctx : {});
      try {
        const imageUrl = await PROVIDERS[request.provider].run(request, {
          onQueue: (s) => {
            if (s.state === "queued") onProgress?.("IN_QUEUE", s.position);
            else if (s.state === "running") onProgress?.("IN_PROGRESS");
          },
        });
        return { modelId: spec.id, imageUrl, latencyMs: Date.now() - startedAt, costUsd: spec.costUsd };
      } catch (e) {
        // Same `${key}: ${code}` shape the browser adapters throw; the detail stays in our logs.
        const code = e instanceof ProviderError ? e.code : "generation_failed";
        if (e instanceof ProviderError) console.error("[engine] server run failed:", spec.id, e.detail);
        throw new Error(`${spec.id}: ${e instanceof ProviderError && e.detail === "timed out" ? "timed out" : code}`);
      }
    },
  };
}

/** Every model as a server-side adapter, with the house style (if any) the caller resolved. */
export function serverAdapters(ctx: RouteContext = {}): ModelAdapter[] {
  return MODEL_SPECS.map((s) => toServerAdapter(s, ctx));
}
