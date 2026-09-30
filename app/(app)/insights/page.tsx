"use client";

import { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { useQuery } from "@tanstack/react-query";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { UsageTipContent, USAGE_TIP_CARD, fmtUsageDay } from "@/components/usage/UsageTip";
import type { InsightsResponse } from "@/app/api/insights/route";

async function fetchInsights(days: number | null): Promise<InsightsResponse> {
  const res = await fetch(`/api/insights${days ? `?days=${days}` : ""}`);
  if (!res.ok) throw new Error("failed to load insights");
  return (await res.json()) as InsightsResponse;
}

const credits = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);

const RANGES: { label: string; days: number | null }[] = [
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "All", days: null },
];

export default function InsightsPage() {
  const [range, setRange] = useState<number | null>(30);
  const { data, isLoading, error } = useQuery({
    queryKey: ["insights", range],
    queryFn: () => fetchInsights(range),
  });
  const [metric, setMetric] = useState<"renders" | "credits">("renders");

  const maxBar = Math.max(1, ...(data?.daily.map((d) => (metric === "credits" ? d.credits : d.renders)) ?? [1]));
  const maxBucket = Math.max(1, ...(data?.qcBuckets.map((b) => b.count) ?? [1]));

  // Period-over-period deltas (only when a bounded range is selected).
  const renderDelta = data?.previous ? data.totals.renders - data.previous.renders : null;
  const creditsDelta = data?.previous ? data.totals.totalCredits - data.previous.totalCredits : null;

  return (
    <main className="mx-auto w-full animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <PageHeader
        title="Render insights"
        description="Track QC scores, credits and model performance over time."
        actions={
          <div className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-sm dark:border-neutral-700 dark:bg-neutral-800">
            {RANGES.map((r) => (
              <button
                key={r.label}
                type="button"
                onClick={() => setRange(r.days)}
                className={`min-h-[34px] rounded-md px-3 font-medium transition-colors ${range === r.days ? "bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-neutral-100" : "text-neutral-500 hover:text-neutral-700"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        }
      />

      {isLoading && (
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}
      {error && <p className="mt-7 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Could not load insights. Refresh to try again.</p>}

      {data && data.totals.renders === 0 && (
        <div className="mt-7 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-3xl text-neutral-400">◷</div>
          <h2 className="text-lg font-medium text-neutral-800">No renders in this range</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-neutral-500">Try a wider range, or generate some renders to see QC, spend and model insights.</p>
        </div>
      )}

      {data && data.totals.renders > 0 && (
        <>
          {/* KPI tiles */}
          <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi label="Renders" value={data.totals.renders} delta={renderDelta} />
            <Kpi label="Credits used" value={credits(data.totals.totalCredits)} delta={creditsDelta} deltaFmt={credits} invert />
            <Kpi label="Credits / render" value={credits(data.totals.avgCreditsPerRender)} hint="Included tools count 0" />
            <Kpi label="Avg QC score" value={pct(data.totals.avgQc)} />
            <Kpi label="QC pass rate" value={pct(data.totals.passRate)} hint="≥ 70%" />
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            {/* Daily activity */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm lg:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-neutral-700">Daily activity</h2>
                <div className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-xs">
                  {(["renders", "credits"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setMetric(m)} className={`min-h-[28px] rounded-md px-2.5 font-medium capitalize transition-colors ${metric === m ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"}`}>
                      {m === "credits" ? "Credits" : "Renders"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-5 flex items-end gap-1.5" style={{ height: 150 }}>
                {data.daily.map((d) => {
                  const v = metric === "credits" ? d.credits : d.renders;
                  return (
                    <div key={d.date} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                      <div className="w-full rounded-t bg-neutral-800 transition-colors group-hover:bg-cerion-accent" style={{ height: `${Math.max(2, (v / maxBar) * 100)}%` }} />
                      <div className={`pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap group-hover:block ${USAGE_TIP_CARD}`}>
                        <UsageTipContent date={fmtUsageDay(d.date)} renders={d.renders} credits={d.credits} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between text-[10px] text-neutral-400">
                <span>{data.daily[0]?.date}</span>
                <span>{data.daily[data.daily.length - 1]?.date}</span>
              </div>
            </section>

            {/* QC distribution */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-neutral-700">QC score distribution</h2>
              <div className="mt-4 flex flex-col gap-3">
                {data.qcBuckets.map((b, i) => {
                  const tone = ["bg-red-400", "bg-amber-400", "bg-lime-500", "bg-green-600"][i];
                  return (
                    <div key={b.label} className="flex items-center gap-3 text-xs">
                      <span className="w-14 shrink-0 text-neutral-500">{b.label}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-neutral-100">
                        <div className={`h-full rounded-full ${tone}`} style={{ width: `${(b.count / maxBucket) * 100}%` }} />
                      </div>
                      <span className="w-6 shrink-0 text-right tabular-nums text-neutral-600">{b.count}</span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-5 border-t border-neutral-100 pt-3 text-xs text-neutral-500">
                Output mix: <span className="font-medium text-neutral-700">{data.resolutions.draft}</span> draft · <span className="font-medium text-neutral-700">{data.resolutions.final}</span> final
              </div>
            </section>
          </div>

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
                    <th className="pb-2 text-right font-medium">Pass rate</th>
                    <th className="pb-2 text-right font-medium">Credits</th>
                    <th className="pb-2 text-right font-medium">Credits / render</th>
                  </tr>
                </thead>
                <tbody>
                  {data.models.map((m) => (
                    <tr key={m.modelId} className="border-b border-neutral-100 last:border-0">
                      <td className="py-2.5 font-medium text-neutral-800">{m.label}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{m.renders}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{pct(m.avgQc)}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{pct(m.passRate)}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{m.totalCredits === 0 ? "Included" : credits(m.totalCredits)}</td>
                      <td className="py-2.5 text-right tabular-nums text-neutral-600">{m.totalCredits === 0 ? "—" : credits(m.totalCredits / m.renders)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Per-project spend */}
          {data.perProject.length > 0 && (
            <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-neutral-700">Credits by project</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 text-left text-[11px] uppercase tracking-wide text-neutral-400">
                      <th className="pb-2 font-medium">Project</th>
                      <th className="pb-2 text-right font-medium">Renders</th>
                      <th className="pb-2 text-right font-medium">Avg QC</th>
                      <th className="pb-2 text-right font-medium">Credits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.perProject.slice(0, 12).map((p) => (
                      <tr key={p.projectId} className="border-b border-neutral-100 last:border-0">
                        <td className="py-2.5">
                          <Link href={`/projects/${p.projectId}`} className="font-medium text-neutral-800 hover:text-neutral-950 hover:underline">{p.title}</Link>
                        </td>
                        <td className="py-2.5 text-right tabular-nums text-neutral-600">{p.renders}</td>
                        <td className="py-2.5 text-right tabular-nums text-neutral-600">{pct(p.avgQc)}</td>
                        <td className="py-2.5 text-right tabular-nums text-neutral-600">{credits(p.totalCredits)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}

function Kpi({
  label,
  value,
  hint,
  delta,
  deltaFmt,
  invert,
}: {
  label: string;
  value: string | number;
  hint?: string;
  delta?: number | null;
  deltaFmt?: (n: number) => string;
  invert?: boolean; // for spend, up is "bad" (red)
}) {
  const showDelta = delta != null && delta !== 0;
  const positive = (delta ?? 0) > 0;
  const good = invert ? !positive : positive;
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">{label}</p>
        {hint && <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-neutral-400">{hint}</span>}
      </div>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-neutral-900">{value}</p>
      {showDelta && (
        <p className={`mt-0.5 text-[11px] font-medium ${good ? "text-green-600" : "text-red-500"}`}>
          {positive ? "▲" : "▼"} {deltaFmt ? deltaFmt(Math.abs(delta!)) : Math.abs(delta!)} vs prev
        </p>
      )}
    </div>
  );
}
