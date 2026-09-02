/** Human-readable scorecards. The JSON is for diffing; this is for deciding. */
import type { Comparison, Verdict } from "./scorecard";
import type { Scorecard } from "./types";

const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(3)}`;

export function renderScorecard(s: Scorecard): string {
  const rows = Object.entries(s.byWorkflow)
    .map(([w, v]) => `| ${w} | ${v.cases} | ${v.meanScore.toFixed(3)} | ${pct(v.passRate)} |`)
    .join("\n");

  return [
    `# Eval — ${s.label}`,
    "",
    `- **Model:** \`${s.modelId}\``,
    `- **Run:** ${s.runAt}`,
    `- **Cases:** ${s.cases} (${s.ok} ok, ${s.failed} failed)`,
    `- **Mean QC:** ${s.meanScore.toFixed(3)} · **Pass rate:** ${pct(s.passRate)}`,
    `- **Cost:** $${s.totalCostUsd.toFixed(4)} total, $${(s.cases ? s.totalCostUsd / s.cases : 0).toFixed(4)}/case`,
    `- **Mean latency:** ${Math.round(s.meanLatencyMs)}ms`,
    "",
    "| Workflow | Cases | Mean QC | Pass rate |",
    "|---|---|---|---|",
    rows,
    "",
    s.failed > 0
      ? `> ${s.failed} of ${s.cases} cases failed. Mean QC covers successful runs only — read it alongside the failure count, not instead of it.`
      : "",
  ].join("\n");
}

export function renderComparison(c: Comparison, v: { verdict: Verdict; reasons: string[] }): string {
  const rows = Object.entries(c.byWorkflow)
    .map(([w, d]) => `| ${w} | ${signed(d.scoreDelta)} | ${signed(d.passRateDelta)} | ${d.candidateCases} vs ${d.baselineCases} |`)
    .join("\n");

  return [
    `## ${c.candidate.label} vs ${c.baseline.label}`,
    "",
    `**Verdict: ${v.verdict.toUpperCase()}**`,
    "",
    ...v.reasons.map((r) => `- ${r}`),
    "",
    `Overall QC ${signed(c.scoreDelta)} · pass rate ${signed(c.passRateDelta)} · cost ${signed(c.costDelta)}/case`,
    "",
    "| Workflow | ΔQC | Δpass | cases (new vs old) |",
    "|---|---|---|---|",
    rows,
  ].join("\n");
}
