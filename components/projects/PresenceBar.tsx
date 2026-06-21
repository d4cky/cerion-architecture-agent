"use client";

import type { PresentUser, PresenceActivity } from "@/hooks/useProjectCollab";
import { userColor } from "@/lib/presence/userColor";

const ACTIVITY_LABEL: Record<PresenceActivity, string> = {
  viewing: "viewing",
  editing: "editing",
  generating: "generating",
};
const ACTIVITY_DOT: Record<PresenceActivity, string> = {
  viewing: "bg-neutral-400",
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
    <div className="flex items-center gap-2" aria-label={`${users.length} people on this project`}>
      <div className="flex -space-x-2">
        {visible.map((u) => (
          <span
            key={u.email}
            title={`${u.self ? "You" : u.email} · ${ACTIVITY_LABEL[u.activity]}`}
            style={{ backgroundColor: userColor(u.email), boxShadow: `0 0 0 2px ${userColor(u.email)}` }}
            className="relative inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white dark:ring-neutral-900"
          >
            {initials(u.email)}
            <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-neutral-900 ${ACTIVITY_DOT[u.activity]}`} />
          </span>
        ))}
        {overflow > 0 && (
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-neutral-200 text-[10px] font-semibold text-neutral-600 ring-2 ring-white dark:bg-neutral-700 dark:text-neutral-200 dark:ring-neutral-900">
            +{overflow}
          </span>
        )}
      </div>
      <span className="hidden text-xs text-neutral-400 sm:inline">
        {users.length} active
      </span>
    </div>
  );
}
