"use client";

import type { PresentUser, PresenceActivity } from "@/hooks/useProjectCollab";
import { userColor } from "@/lib/presence/userColor";

const ACTIVITY_LABEL: Record<PresenceActivity, string> = {
  viewing: "viewing",
  editing: "editing",
  generating: "generating",
};
// Status dot: green reads as "online/here", accent = actively editing, amber pulse = busy.
const ACTIVITY_DOT: Record<PresenceActivity, string> = {
  viewing: "bg-emerald-400",
  editing: "bg-cerion-accent",
  generating: "bg-amber-400 animate-pulse",
};

function initials(email: string): string {
  const name = email.split("@")[0] ?? email;
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export default function PresenceBar({ users }: { users: PresentUser[] }) {
  if (users.length === 0) return null;
  // Show self first, then others; cap visible avatars.
  const sorted = [...users].sort((a, b) => Number(b.self) - Number(a.self));
  const visible = sorted.slice(0, 5);
  const overflow = sorted.length - visible.length;

  return (
    <div className="flex items-center gap-2.5" aria-label={`${users.length} people on this project`}>
      <div className="flex items-center">
        {visible.map((u, i) => (
          <span
            key={u.email}
            title={`${u.self ? "You" : u.email} · ${ACTIVITY_LABEL[u.activity]}`}
            // Earlier avatars sit ABOVE later ones (z desc) so each one's status dot stays
            // visible instead of being covered by its neighbour.
            style={{ backgroundColor: userColor(u.email), zIndex: visible.length - i }}
            className="relative -ml-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold text-white ring-2 ring-white first:ml-0 dark:ring-neutral-900"
          >
            {initials(u.email)}
            <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white dark:ring-neutral-900 ${ACTIVITY_DOT[u.activity]}`} />
          </span>
        ))}
        {overflow > 0 && (
          <span className="relative -ml-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-neutral-200 text-[11px] font-semibold text-neutral-600 ring-2 ring-white dark:bg-neutral-700 dark:text-neutral-200 dark:ring-neutral-900">
            +{overflow}
          </span>
        )}
      </div>
      <span className="hidden items-center gap-1.5 text-xs font-medium text-neutral-500 sm:inline-flex">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        {users.length} active
      </span>
    </div>
  );
}
