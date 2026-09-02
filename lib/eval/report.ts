/** Human-readable scorecards. The JSON is for diffing; this is for deciding. */
import type { Comparison, Verdict } from "./scorecard";
import type { JudgeAgreement } from "./human";
import type { Scorecard } from "./types";

const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(3)}`;

export function renderScorecard(s: Scorecard): string {
  const rows = Object.entries(s.byWorkflow)
    .map(([w, v]) => `| ${w} | ${v.cases} | ${v.meanScore.toFixed(3)} ± ${v.scoreSd.toFixed(3)} | ${pct(v.passRate)} |`)
    .join("\n");

  return [
    `# Eval — ${s.label}`,
    "",
    `- **Model:** \`${s.modelId}\``,
    `- **Run:** ${s.runAt}`,
    `- **Cases:** ${s.cases} (${s.ok} ok, ${s.failed} failed) · ${s.repeats} repeat${s.repeats === 1 ? "" : "s"} per case`,
    `- **Mean QC:** ${s.meanScore.toFixed(3)} · **Pass rate:** ${pct(s.passRate)}`,
    `- **Cost:** $${s.totalCostUsd.toFixed(4)} total, $${(s.cases ? s.totalCostUsd / s.cases : 0).toFixed(4)}/case`,
    `- **Mean latency:** ${Math.round(s.meanLatencyMs)}ms`,
    "",
    "| Workflow | Cases | Mean QC ± spread | Pass rate |",
    "|---|---|---|---|",
    rows,
    "",
    s.failed > 0
      ? `> ${s.failed} of ${s.cases} cases failed. Mean QC covers successful runs only — read it alongside the failure count, not instead of it.`
      : "",
  ].join("\n");
}

export function renderComparison(
  c: Comparison,
  v: { verdict: Verdict; reasons: string[] },
  judge?: JudgeAgreement,
): string {
  const rows = Object.entries(c.byWorkflow)
    .map(([w, d]) =>
      `| ${w} | ${signed(d.scoreDelta)} | ±${Number.isFinite(d.noiseFloor) ? d.noiseFloor.toFixed(3) : "n/a"} | ` +
      `${signed(d.passRateDelta)} | ${d.candidateCases} vs ${d.baselineCases} |`)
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
    "| Workflow | ΔQC | noise | Δpass | cases (new vs old) |",
    "|---|---|---|---|---|",
    rows,
    "",
    judge
      ? `**Judge:** ${judge.status} — ${judge.note}` +
        (judge.n > 0 ? ` (rho ${judge.rankCorrelation.toFixed(2)}, mean error ${judge.meanAbsError.toFixed(2)}, n=${judge.n})` : "")
      : "**Judge:** not measured — scores are Gemini's opinion until a human checks a subset.",
  ].join("\n");
}
