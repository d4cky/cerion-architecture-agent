import "server-only";
import { falProvider } from "./fal";
import type { Provider, ProviderName } from "./types";

/** Every provider the catalog may route to. Adding a host = one implementation + one entry here. */
export const PROVIDERS: Record<ProviderName, Provider> = {
  fal: falProvider,
};
