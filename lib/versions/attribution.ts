import { userColor } from "@/lib/presence/userColor";

export interface VersionAuthor {
  email: string;
  name: string;
  initials: string;
  color: string;
}

/**
 * Resolve the author of a render version for the version-history UI. Returns null when the
 * row predates attribution (migration 0017) so callers can show "unknown author".
 */
export function versionAuthor(v: { author_email?: string | null }): VersionAuthor | null {
  const email = v.author_email?.trim();
  if (!email) return null;
  const local = email.split("@")[0] || email;
  const parts = local.split(/[._-]+/).filter(Boolean);
  const initials = ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
  return { email, name: local, initials, color: userColor(email) };
}

/** Whether the signed-in user authored a version (case-insensitive email match). */
export function authoredByYou(v: { author_email?: string | null }, selfEmail?: string | null): boolean {
  if (!v.author_email || !selfEmail) return false;
  return v.author_email.toLowerCase() === selfEmail.toLowerCase();
}
