"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type PresenceActivity = "viewing" | "editing" | "generating";

export interface PresentUser {
  email: string;
  activity: PresenceActivity;
  self: boolean;
}

interface PresenceMeta {
  email: string;
  activity: PresenceActivity;
}

/**
 * Live presence for a project via Supabase Realtime (ephemeral — no DB table). Returns
 * the de-duplicated set of people currently on the project and what they're doing.
 * Degrades to an empty list if Realtime is unavailable, so callers can render nothing.
 */
export function useProjectPresence(projectId: string, activity: PresenceActivity): PresentUser[] {
  const [users, setUsers] = useState<PresentUser[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);
  const meRef = useRef<string>("");

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let channel: any;

    (async () => {
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      const email = data.user?.email ?? "anon";
      const key = data.user?.id ?? Math.random().toString(36).slice(2);
      meRef.current = email;

      channel = supabase.channel(`presence:project:${projectId}`, { config: { presence: { key } } });

      channel.on("presence", { event: "sync" }, () => {
        const stateObj = channel.presenceState() as Record<string, PresenceMeta[]>;
        // De-dup by email (a person may have several tabs); keep the most "active" state.
        const rank: Record<PresenceActivity, number> = { viewing: 0, editing: 1, generating: 2 };
        const byEmail = new Map<string, PresenceActivity>();
        for (const metas of Object.values(stateObj)) {
          const m = metas[0];
          if (!m) continue;
          const prev = byEmail.get(m.email);
          if (prev === undefined || rank[m.activity] > rank[prev]) byEmail.set(m.email, m.activity);
        }
        setUsers([...byEmail].map(([e, a]) => ({ email: e, activity: a, self: e === meRef.current })));
      });

      channel.subscribe(async (status: string) => {
        if (status === "SUBSCRIBED") await channel.track({ email, activity } satisfies PresenceMeta);
      });
      channelRef.current = channel;
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
    // Re-join only when the project changes; activity updates are pushed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Push activity changes (editing/generating/viewing) without re-joining the channel.
  useEffect(() => {
    const ch = channelRef.current;
    if (ch && meRef.current) {
      void ch.track({ email: meRef.current, activity } satisfies PresenceMeta);
    }
  }, [activity]);

  return users;
}
