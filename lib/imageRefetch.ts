/**
 * Decides whether a broken viewport image should trigger a full project refetch.
 *
 * A refetch re-signs every version URL and re-renders the tree, so left unchecked an image
 * blip can storm — and during a generation that storm starves the save request (browsers
 * cap ~6 connections per origin), surfacing as "Couldn't save this version". So we never
 * refetch mid-generation, and otherwise throttle to one refetch per cooldown window.
 */
export const IMG_ERROR_REFETCH_COOLDOWN_MS = 10_000;

export function shouldRefetchOnImageError(opts: {
  isGenerating: boolean;
  lastRefetchAt: number;
  now: number;
  cooldownMs?: number;
}): boolean {
  if (opts.isGenerating) return false;
  const cooldown = opts.cooldownMs ?? IMG_ERROR_REFETCH_COOLDOWN_MS;
  return opts.now - opts.lastRefetchAt >= cooldown;
}
