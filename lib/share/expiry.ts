/**
 * Translate a "days from now" option into an absolute ISO expiry for a share link.
 * - `undefined` → leave the field unchanged (no-op on update)
 * - `null` → clear the expiry
 * - `n` → ISO timestamp n days from `now`
 * `now` is injectable for deterministic tests.
 */
export function expiryFromDays(
  days: number | null | undefined,
  now: number = Date.now(),
): string | null | undefined {
  if (days === undefined) return undefined;
  if (days === null) return null;
  return new Date(now + days * 86_400_000).toISOString();
}

/** Whether an ISO expiry is in the past (expired). Null/absent never expires. */
export function isExpired(expiresAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() < now;
}
