"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SkeletonCard } from "@/components/ui/Skeleton";
import type { InsightsResponse } from "@/app/api/insights/route";

async function fetchInsights(): Promise<InsightsResponse> {
  const res = await fetch("/api/insights");
  if (!res.ok) throw new Error("failed to load insights");
  return (await res.json()) as InsightsResponse;
}

function usd(n: number) {
  return `$${n.toFixed(2)}`;
}

function pct(n: number | null) {
  return n == null ? "—" : `${Math.round(n * 100)}%`;
}

export default function InsightsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["insights"],
    queryFn: fetchInsights,
  });

  const maxRenders = Math.max(1, ...(data?.daily.map((d) => d.renders) ?? [1]));

  return (
    <main className="mx-auto max-w-[1200px] animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600">Render insights</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Render insights</h1>
      <p className="mt-1 text-sm text-neutral-500">Track QC scores, costs and model performance over time.</p>

      {isLoading && (
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}

      {error && (
        <p className="mt-7 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Could not load insights. Refresh the page to try again.
        </p>
      )}

      {data && data.totals.renders === 0 && (
        <div className="mt-7 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-3xl text-neutral-400">◷</div>
          <h2 className="text-lg font-medium text-neutral-800">No renders yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">
            Once you generate renders, your QC scores, spend and model comparisons will show up here.
          </p>
          <Link href="/dashboard" className="mt-6 inline-block min-h-[44px] rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">
            Go to projects
          </Link>
        </div>
      )}

      {data && data.totals.renders > 0 && (
        <>
          {/* KPI tiles */}
          <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Renders" value={data.totals.renders} />
            <Kpi label="Total spend" value={usd(data.totals.totalCost)} />
            <Kpi label="Avg QC score" value={data.totals.avgQc == null ? "—" : pct(data.totals.avgQc)} />
            <Kpi label="QC pass rate" value={pct(data.totals.passRate)} hint="≥ 70%" />
          </div>

          {/* Daily activity */}
          <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-neutral-700">Daily activity</h2>
            <div className="mt-5 flex items-end gap-1.5" style={{ height: 140 }}>
              {data.daily.map((d) => (
                <div key={d.date} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                  <div
                    className="w-full rounded-t bg-neutral-800 transition-colors group-hover:bg-neutral-900"
                    style={{ height: `${Math.max(2, (d.renders / maxRenders) * 100)}%` }}
                  />
                  <div className="pointer-events-none absolute bottom-full mb-1 hidden whitespace-nowrap rounded bg-neutral-900 px-2 py-1 text-[10px] text-white group-hover:block">
                    {d.date}: {d.renders} render{d.renders !== 1 ? "s" : ""} · {usd(d.cost)}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[10px] text-neutral-400">
              <span>{data.daily[0]?.date}</span>
              <span>{data.daily[data.daily.length - 1]?.date}</span>
            </div>
          </section>

          {/* Model performance */}
          <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-neutral-700">Model performance</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 text-left text-[11px] uppercase tracking-wide text-neutral-400">
                    <th className="pb-2 font-medium">Model</th>
                    <th className="pb-2 text-right font-medium">Renders</th>
                    <th className="pb-2 text-right font-medium">Avg QC</th>
                    <th className="pb-2 text-right font-medium">Total cost</th>
                    <th className="pb-2 text-right font-medium">Cost / render</th>
                  </tr>
                </thead>
                <tbody>
                  {data.models.map((m) => (
                    <tr key={m.modelId} className="border-b border-neutral-100 last:border-0">
                      <td className="py-2.5 font-medium text-neutral-800">{m.label}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{m.renders}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{pct(m.avgQc)}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{usd(m.totalCost)}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">
                        {usd(m.totalCost / m.renders)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">{label}</p>
        {hint && <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-neutral-400">{hint}</span>}
      </div>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-neutral-900">{value}</p>
    </div>
  );
}
