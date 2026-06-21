"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { userColor } from "@/lib/presence/userColor";

export type PresenceActivity = "viewing" | "editing" | "generating";

export interface PresentUser {
  email: string;
  activity: PresenceActivity;
  color: string;
  self: boolean;
}

export interface LiveCursor {
  email: string;
  color: string;
  x: number; // fraction 0..1 of the shared surface width
  y: number; // fraction 0..1 of height
}

interface PresenceMeta {
  email: string;
  activity: PresenceActivity;
  color: string;
}

const RANK: Record<PresenceActivity, number> = { viewing: 0, editing: 1, generating: 2 };

/**
 * Figma-style realtime collaboration over a single Supabase channel:
 *  - presence: who's here + what they're doing (avatars)
 *  - cursor broadcast: live multiplayer cursors (normalised 0..1 coords)
 *  - sync broadcast: a lightweight "something changed" ping so peers refetch
 * Everything degrades to no-ops if Realtime is unavailable.
 */
export function useProjectCollab(projectId: string, activity: PresenceActivity, onSync?: () => void) {
  const [users, setUsers] = useState<PresentUser[]>([]);
  const [cursors, setCursors] = useState<LiveCursor[]>([]);
  const [selfEmail, setSelfEmail] = useState("");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const channelRef = useRef<any>(null);
  const meRef = useRef<{ email: string; color: string }>({ email: "", color: "" });
  const cursorMap = useRef<Map<string, LiveCursor & { ts: number }>>(new Map());
  const lastSent = useRef(0);
  const onSyncRef = useRef(onSync);
  useEffect(() => { onSyncRef.current = onSync; }, [onSync]);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let channel: any;
    let prune: ReturnType<typeof setInterval>;

    (async () => {
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      const email = data.user?.email ?? "anon";
      const key = data.user?.id ?? Math.random().toString(36).slice(2);
      const color = userColor(email);
      meRef.current = { email, color };
      setSelfEmail(email);

      channel = supabase.channel(`presence:project:${projectId}`, { config: { presence: { key } } });

      channel.on("presence", { event: "sync" }, () => {
        const stateObj = channel.presenceState() as Record<string, PresenceMeta[]>;
        const byEmail = new Map<string, PresenceMeta>();
        for (const metas of Object.values(stateObj)) {
          const m = metas[0];
          if (!m) continue;
          const prev = byEmail.get(m.email);
          if (!prev || RANK[m.activity] > RANK[prev.activity]) byEmail.set(m.email, m);
        }
        setUsers(
          [...byEmail.values()].map((m) => ({
            email: m.email,
            activity: m.activity,
            color: m.color ?? userColor(m.email),
            self: m.email === meRef.current.email,
          })),
        );
        // Drop cursors for people who left.
        for (const e of [...cursorMap.current.keys()]) if (!byEmail.has(e)) cursorMap.current.delete(e);
      });

      channel.on("broadcast", { event: "cursor" }, ({ payload }: { payload: LiveCursor }) => {
        if (payload.email === meRef.current.email) return;
        cursorMap.current.set(payload.email, { ...payload, ts: Date.now() });
        setCursors([...cursorMap.current.values()]);
      });

      channel.on("broadcast", { event: "sync" }, () => onSyncRef.current?.());

      channel.subscribe(async (status: string) => {
        if (status === "SUBSCRIBED") await channel.track({ email, activity, color } satisfies PresenceMeta);
      });
      channelRef.current = channel;

      // Expire cursors that stop moving so they don't linger.
      prune = setInterval(() => {
        const now = Date.now();
        let changed = false;
        for (const [e, c] of cursorMap.current) if (now - c.ts > 6000) { cursorMap.current.delete(e); changed = true; }
        if (changed) setCursors([...cursorMap.current.values()]);
      }, 2500);
    })();

    return () => {
      cancelled = true;
      clearInterval(prune);
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Push activity changes without re-joining.
  useEffect(() => {
    const ch = channelRef.current;
    if (ch && meRef.current.email) {
      void ch.track({ email: meRef.current.email, activity, color: meRef.current.color } satisfies PresenceMeta);
    }
  }, [activity]);

  const sendCursor = useCallback((x: number, y: number) => {
    const ch = channelRef.current;
    if (!ch) return;
    const now = Date.now();
    if (now - lastSent.current < 45) return; // ~22fps, plenty smooth
    lastSent.current = now;
    void ch.send({ type: "broadcast", event: "cursor", payload: { email: meRef.current.email, color: meRef.current.color, x, y } });
  }, []);

  const broadcastSync = useCallback(() => {
    const ch = channelRef.current;
    if (ch) void ch.send({ type: "broadcast", event: "sync", payload: {} });
  }, []);

  return { users, cursors, selfEmail, sendCursor, broadcastSync };
}
