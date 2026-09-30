/**
 * The seam between Cerion's engine and whoever actually runs a model.
 *
 * Everything above this line — the studio, the orchestrator, the gateway, the ledger — speaks in
 * neutral model keys and our own job tokens. Everything below it is one `Provider`
 * implementation per vendor. Moving a model to a different host (its owner's API, another
 * aggregator, our own GPUs) is a new `Provider` plus a one-line change to that model's route in
 * `catalog.ts`; nothing else in the product notices.
 *
 * Server-only by construction: implementations hold credentials.
 */

export type ProviderName = "fal";

/** One concrete request: where to send it and the provider-specific payload. */
export interface ProviderRequest {
  endpoint: string;
  input: Record<string, unknown>;
  /** Seconds the request may wait in the upstream queue before it is dropped unbilled. */
  queueTimeoutS?: number;
}

export type ProviderJobState =
  | { state: "queued"; position?: number }
  | { state: "running" }
  | { state: "done"; outputUrl: string }
  | { state: "failed"; code: EngineErrorCode; detail: string };

/**
 * Error codes the engine may show a browser. Deliberately coarse: they say what went wrong for
 * the user, never which service it went wrong in.
 */
export type EngineErrorCode =
  | "invalid_input" // the model refused the request as malformed
  | "content_blocked" // the model's safety filter refused the prompt or the output
  | "engine_unavailable" // the upstream is out of capacity, credit or reach
  | "generation_failed"; // anything else

export class ProviderError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    /** Upstream detail, for server logs only — never returned to a browser. */
    readonly detail: string,
    readonly httpStatus?: number,
  ) {
    super(code);
    this.name = "ProviderError";
  }
}

export interface Provider {
  name: ProviderName;
  /** Queue a request and return the provider's id for it (never shown to a browser). */
  submit(req: ProviderRequest): Promise<{ requestId: string }>;
  /** Where a queued request is now. Resolves the output URL once it has finished. */
  check(endpoint: string, requestId: string): Promise<ProviderJobState>;
  /** Blocking run for server-side callers (headless renders). Returns the output URL. */
  run(req: ProviderRequest, opts?: { onQueue?: (state: ProviderJobState) => void; timeoutMs?: number }): Promise<string>;
}
