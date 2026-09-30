"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { AdminUsage } from "@/lib/usage/admin";
import type { WaitlistUser } from "@/app/api/admin/waitlist/route";

async function fetchAdminUsage(): Promise<AdminUsage> {
  const res = await fetch("/api/admin/usage");
  if (!res.ok) throw new Error(res.status === 403 ? "Admin only" : "Failed to load usage");
  return (await res.json()) as AdminUsage;
}

async function fetchWaitlist(): Promise<WaitlistUser[]> {
  const res = await fetch("/api/admin/waitlist");
  if (!res.ok) throw new Error("Failed to load waitlist");
  return ((await res.json()) as { pending: WaitlistUser[] }).pending;
}

const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;
const pct = (n: number | null) => (n == null ? "∞" : `${Math.round(n * 100)}%`);
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString() : "—");

function pctClass(p: number | null): string {
  if (p == null) return "text-neutral-500";
  if (p >= 1) return "font-semibold text-red-600 dark:text-red-400";
  if (p >= 0.8) return "font-semibold text-orange-500";
  return "text-neutral-700 dark:text-neutral-300";
}

const TH = "px-3 py-2 text-left font-medium text-neutral-500";
const TD = "px-3 py-2 border-t border-neutral-200 dark:border-neutral-800";

export default function AdminUsagePage() {
  const [view, setView] = useState<"live" | "30d" | "waitlist">("live");
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-usage"],
    queryFn: fetchAdminUsage,
    refetchInterval: 30_000,
  });
  const { data: pending } = useQuery({
    queryKey: ["admin-waitlist"],
    queryFn: fetchWaitlist,
    enabled: view === "waitlist",
  });
  const [busyId, setBusyId] = useState<string | null>(null);

  async function setApproved(userId: string, approved: boolean) {
    setBusyId(userId);
    try {
      await fetch("/api/admin/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, approved }),
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-waitlist"] });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="mx-auto w-full animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <PageHeader
        title="Usage & spend"
        description="Operator view — live spend, per-user caps, and 30-day trends."
        actions={
          <div className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-sm dark:border-neutral-700 dark:bg-neutral-800">
            {(["live", "30d", "waitlist"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`min-h-[34px] rounded-md px-3 font-medium transition-colors ${view === v ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-neutral-100" : "text-neutral-500 hover:text-neutral-700"}`}
              >
                {v === "live" ? "Live (today)" : v === "30d" ? "Last 30 days" : "Waitlist"}
              </button>
            ))}
          </div>
        }
      />

      {isLoading && <SkeletonCard />}
      {error && <p className="text-sm text-red-600">{(error as Error).message}</p>}

      {data && view === "live" && (
        <div className="space-y-8">
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Total today" value={usd(data.today.total)} />
            <Stat label="Image renders" value={usd(data.today.falCost)} />
            <Stat label="AI calls" value={usd(data.today.aiCost)} />
            <Stat
              label="Global cap"
              value={data.today.globalCap === null ? `${usd(data.today.total)} · no backstop` : `${usd(data.today.total)} / ${usd(data.today.globalCap)}`}
              tone={data.today.globalCap === null ? "default" : data.today.total >= data.today.globalCap ? "red" : data.today.total >= 0.8 * data.today.globalCap ? "orange" : "default"}
            />
          </section>

          <Panel title="Per-user today (by spend)">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={TH}>Email</th><th className={TH}>Tier</th><th className={TH}>Renders</th>
                  <th className={TH}>Spend</th><th className={TH}>% of cap</th><th className={TH}>Last action</th>
                </tr>
              </thead>
              <tbody>
                {data.today.perUser.map((u) => (
                  <tr key={u.userId}>
                    <td className={TD}>{u.email ?? u.userId.slice(0, 8)}</td>
                    <td className={TD}>{u.tier}</td>
                    <td className={TD}>{u.renders}</td>
                    <td className={TD}>{usd(u.spend)}</td>
                    <td className={`${TD} ${pctClass(u.pctOfCap)}`}>{pct(u.pctOfCap)}</td>
                    <td className={TD}>{time(u.lastActionAt)}</td>
                  </tr>
                ))}
                {data.today.perUser.length === 0 && <tr><td className={TD} colSpan={6}>No activity today.</td></tr>}
              </tbody>
            </table>
          </Panel>

          {data.today.rejectionsByUser.length > 0 && (
            <Panel title="Rejected (spend-cap) today">
              <table className="w-full text-sm">
                <thead><tr><th className={TH}>Email</th><th className={TH}>Rejections</th></tr></thead>
                <tbody>
                  {data.today.rejectionsByUser.map((r) => (
                    <tr key={r.userId}><td className={TD}>{r.email ?? r.userId.slice(0, 8)}</td><td className={TD}>{r.count}</td></tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}

          <Panel title="Recent events (today, newest first)">
            <table className="w-full text-sm">
              <thead><tr><th className={TH}>Time</th><th className={TH}>Type</th><th className={TH}>User</th><th className={TH}>Detail</th></tr></thead>
              <tbody>
                {data.today.recentEvents.map((e, i) => (
                  <tr key={i}>
                    <td className={TD}>{time(e.at)}</td>
                    <td className={TD}><code className="text-xs">{e.type}</code></td>
                    <td className={TD}>{e.email ?? (e.userId ? e.userId.slice(0, 8) : "—")}</td>
                    <td className={`${TD} text-neutral-500`}>{e.summary}</td>
                  </tr>
                ))}
                {data.today.recentEvents.length === 0 && <tr><td className={TD} colSpan={4}>No events today.</td></tr>}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {data && view === "30d" && (
        <div className="space-y-8">
          {/* Five funnel steps — keep them on one row so the drop-off reads left to right. */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Signups" value={String(data.last30.funnel.signups)} />
            <Stat label="First render" value={String(data.last30.funnel.firstRender)} />
            <Stat label="Approved render" value={String(data.last30.funnel.approvedRender)} />
            <Stat label="Enhanced to 4K" value={String(data.last30.funnel.enhancedRender)} />
            <Stat label="Paying" value={String(data.last30.funnel.paying)} />
          </section>

          <Panel title="Daily totals">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className={TH}>Date</th><th className={TH}>Renders</th><th className={TH}>Image</th>
                  <th className={TH}>AI</th><th className={TH}>Total</th><th className={TH}>Users</th><th className={TH}>Rejections</th>
                </tr>
              </thead>
              <tbody>
                {data.last30.daily.map((d) => (
                  <tr key={d.date}>
                    <td className={TD}>{d.date}</td>
                    <td className={TD}>{d.renders}</td>
                    <td className={TD}>{usd(d.falCost)}</td>
                    <td className={TD}>{usd(d.aiCost)}</td>
                    <td className={TD}>{usd(d.total)}</td>
                    <td className={TD}>{d.uniqueUsers}</td>
                    <td className={TD}>{d.rejections}</td>
                  </tr>
                ))}
                {data.last30.daily.length === 0 && <tr><td className={TD} colSpan={7}>No data.</td></tr>}
              </tbody>
            </table>
          </Panel>

          <Panel title="Top spenders (30d)">
            <table className="w-full text-sm">
              <thead><tr><th className={TH}>Email</th><th className={TH}>Renders</th><th className={TH}>Spend</th></tr></thead>
              <tbody>
                {data.last30.topSpenders.map((s) => (
                  <tr key={s.userId}>
                    <td className={TD}>{s.email ?? s.userId.slice(0, 8)}</td>
                    <td className={TD}>{s.renders}</td>
                    <td className={TD}>{usd(s.spend)}</td>
                  </tr>
                ))}
                {data.last30.topSpenders.length === 0 && <tr><td className={TD} colSpan={3}>No spend.</td></tr>}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      {view === "waitlist" && (
        <Panel title="Pending approvals (invite-only)">
          <table className="w-full text-sm">
            <thead><tr><th className={TH}>Email</th><th className={TH}>Tier</th><th className={TH}>Requested</th><th className={TH}>Action</th></tr></thead>
            <tbody>
              {(pending ?? []).map((u) => (
                <tr key={u.id}>
                  <td className={TD}>{u.email ?? u.id.slice(0, 8)}</td>
                  <td className={TD}>{u.tier}</td>
                  <td className={TD}>{u.created_at ? new Date(u.created_at).toLocaleString() : "—"}</td>
                  <td className={TD}>
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => setApproved(u.id, true)}
                      className="rounded-md bg-cerion-accent px-3 py-1 font-medium text-white disabled:opacity-50"
                    >
                      {busyId === u.id ? "Approving…" : "Approve"}
                    </button>
                  </td>
                </tr>
              ))}
              {pending && pending.length === 0 && <tr><td className={TD} colSpan={4}>No one waiting — all caught up.</td></tr>}
            </tbody>
          </table>
        </Panel>
      )}
    </main>
  );
}

function Stat({ label, value, tone = "default" }: { label: string; value: string; tone?: "default" | "orange" | "red" }) {
  const toneClass = tone === "red" ? "text-red-600 dark:text-red-400" : tone === "orange" ? "text-orange-500" : "text-neutral-900 dark:text-neutral-100";
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="text-xs font-medium uppercase tracking-wide text-neutral-500">{label}</div>
      <div className={`mt-1 text-xl font-semibold ${toneClass}`}>{value}</div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="border-b border-neutral-200 px-3 py-2 text-sm font-semibold dark:border-neutral-800">{title}</h2>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}
