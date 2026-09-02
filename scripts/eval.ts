/**
 * Model eval harness — score a candidate model against the golden set.
 *
 *   npm run eval -- --model fal-ai/bytedance/seedream/v4.5/edit
 *   npm run eval -- --model <id> --baseline evals/baseline-<id>.json
 *   npm run eval -- --model <id> --dry-run        # no fal, no Gemini, no spend
 *
 * Runs against fal DIRECTLY (node uses FAL_KEY; the proxy is browser-only), so eval spend is
 * deliberately NOT recorded in the user spend ledger — it is operator cost, not user cost.
 * The scorecard reports it instead.
 */
import "dotenv/config";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { createHash } from "crypto";
import { GoogleGenAI, createPartFromBase64, createPartFromText } from "@google/genai";
import { parseGoldenSet, coverageReport, GOLDEN_MIN_PER_WORKFLOW } from "@/lib/eval/golden";
import { runEval } from "@/lib/eval/run";
import { buildScorecard, compareToBaseline, promotionVerdict } from "@/lib/eval/scorecard";
import { renderScorecard, renderComparison } from "@/lib/eval/report";
import { qcPromptFor, parseAndScore } from "@/lib/qc/grader";
import { ALL_ADAPTERS } from "@/lib/engine/adapters";
import { specById } from "@/lib/engine/models/registry";
import { composeInstruction } from "@/lib/engine/composeInstruction";
import { cleanEnvValue } from "@/lib/gemini/auth";
import type { GoldenCase, Scorecard } from "@/lib/eval/types";

const QC_MODEL = "gemini-3.1-flash-lite";
const DEFAULT_MANIFEST = "tests/golden/manifest.json";
const DEFAULT_MAX_COST_USD = 10;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const die = (msg: string): never => { console.error(`\n${msg}\n`); process.exit(1); };

// ── Real dependencies ─────────────────────────────────────────────────────────

/**
 * Generate exactly as production does: the composed geometry directive goes to the model, but
 * QC still grades against the raw instruction. Skipping composeInstruction here would measure
 * a pipeline the app never runs.
 */
function realGenerate(modelId: string) {
  const adapter = ALL_ADAPTERS.find((a) => a.id === modelId) ?? die(`no adapter for ${modelId}`);
  return async (c: GoldenCase) => {
    const r = await adapter.generate({
      instruction: composeInstruction(c.workflow, c.instruction, true),
      inputType: c.workflow,
      mode: "cost",
      resolution: "draft",
      sourceImageUrl: c.sourceImageUrl,
      maskImageUrl: c.maskImageUrl,
    });
    return { imageUrl: r.imageUrl, latencyMs: r.latencyMs, costUsd: r.costUsd };
  };
}

async function toBase64(url: string): Promise<{ data: string; mime: "image/png" | "image/jpeg" }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`image fetch failed: ${res.status}`);
  const mime = (res.headers.get("content-type") ?? "image/png") as "image/png" | "image/jpeg";
  return { data: Buffer.from(await res.arrayBuffer()).toString("base64"), mime };
}

/** Grades with the same prompts and scoring the app uses (lib/qc/grader.ts). */
function realGrade() {
  const apiKey = cleanEnvValue(process.env.GOOGLE_API_KEY) ?? cleanEnvValue(process.env.GEMINI_API_KEY);
  if (!apiKey)
    die("Set GOOGLE_API_KEY or GEMINI_API_KEY to grade.\n" +
        "(The eval script uses API-key auth only — the enterprise/Vertex path stays in app/api/qc.)");
  const ai = new GoogleGenAI({ apiKey });

  return async (c: GoldenCase, imageUrl: string) => {
    const out = await toBase64(imageUrl);
    const src = c.sourceImageUrl ? await toBase64(c.sourceImageUrl) : undefined;
    const parts = [
      createPartFromText(`${qcPromptFor(c.workflow, !!src)}\n\nRequested change: "${c.instruction}"`),
      ...(src ? [createPartFromBase64(src.data, src.mime)] : []),
      createPartFromBase64(out.data, out.mime),
    ];
    const res = await ai.models.generateContent({
      model: QC_MODEL,
      contents: [{ role: "user", parts }] as never,
      config: { temperature: 0, maxOutputTokens: 256 },
    });
    const raw = res.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const v = parseAndScore(raw, c.workflow);
    return { score: v.score, pass: v.pass };
  };
}

// ── Dry-run stubs ─────────────────────────────────────────────────────────────
// Deterministic per case id, so a dry run is reproducible and diffable.
const pseudoScore = (seed: string) =>
  0.55 + (parseInt(createHash("sha256").update(seed).digest("hex").slice(0, 8), 16) % 400) / 1000;

const dryDeps = (modelId: string) => ({
  modelCostUsd: 0,
  generate: async (c: GoldenCase) => ({ imageUrl: `dry://${c.id}`, latencyMs: 1200, costUsd: 0 }),
  grade: async (c: GoldenCase) => {
    const score = pseudoScore(`${modelId}:${c.id}`);
    return { score, pass: score >= 0.75 };
  },
});

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const modelId = arg("model") ?? die("Usage: npm run eval -- --model <fal model id> [--dry-run] [--baseline <file>]");
  const spec = specById(modelId);
  if (!spec) die(`"${modelId}" is not in the model registry (lib/engine/models/registry.ts).`);

  const manifestPath = arg("golden") ?? DEFAULT_MANIFEST;
  if (!existsSync(manifestPath))
    die(`No golden set at ${manifestPath}.\n` +
        `Copy tests/golden/manifest.example.json to ${manifestPath} and replace the placeholder\n` +
        `URLs with real architectural cases. See tests/golden/README.md.`);

  const cases = parseGoldenSet(JSON.parse(readFileSync(manifestPath, "utf8")));
  const coverage = coverageReport(cases);
  const dry = flag("dry-run");

  console.log(`\nGolden set: ${coverage.total} cases from ${manifestPath}`);
  for (const [w, n] of Object.entries(coverage.byWorkflow)) console.log(`  ${w.padEnd(16)} ${n}`);
  if (coverage.underCovered.length > 0)
    console.log(`\n  ! under ${GOLDEN_MIN_PER_WORKFLOW} cases: ${coverage.underCovered.join(", ")}` +
                `\n    A win in these workflows is an anecdote, not evidence.`);

  const estimate = cases.length * spec!.costUsd;
  const maxCost = Number(arg("max-cost") ?? DEFAULT_MAX_COST_USD);
  console.log(`\nModel: ${spec!.label} (${modelId}) — $${spec!.costUsd}/render`);
  if (dry) {
    console.log("Mode: DRY RUN — no fal, no Gemini, no spend.\n");
  } else {
    if (estimate > maxCost)
      die(`Estimated cost $${estimate.toFixed(2)} exceeds --max-cost $${maxCost.toFixed(2)}. Raise it deliberately.`);
    console.log(`Estimated spend: ~$${estimate.toFixed(2)} (plus Gemini QC)\n`);
  }

  const deps = dry ? dryDeps(modelId) : { modelCostUsd: spec!.costUsd, generate: realGenerate(modelId), grade: realGrade() };
  const results = await runEval(cases, deps, (r) =>
    console.log(`  ${r.ok ? "ok  " : "FAIL"} ${r.caseId.padEnd(24)} ${r.ok ? r.score.toFixed(3) : r.error?.slice(0, 60)}`),
  );

  const card = buildScorecard(modelId, spec!.label, results);
  let markdown = renderScorecard(card);

  const baselinePath = arg("baseline");
  if (baselinePath) {
    if (!existsSync(baselinePath)) die(`No baseline at ${baselinePath}`);
    const baseline = JSON.parse(readFileSync(baselinePath, "utf8")) as Scorecard;
    const cmp = compareToBaseline(card, baseline);
    const verdict = promotionVerdict(cmp, { minScoreGain: 0.05, minCasesPerWorkflow: GOLDEN_MIN_PER_WORKFLOW });
    markdown += `\n\n${renderComparison(cmp, verdict)}\n`;
  }

  const outDir = arg("out") ?? "evals";
  mkdirSync(outDir, { recursive: true });
  const slug = `${new Date().toISOString().slice(0, 10)}-${modelId.replace(/[^a-z0-9]+/gi, "-")}${dry ? "-dryrun" : ""}`;
  writeFileSync(`${outDir}/${slug}.json`, JSON.stringify(card, null, 2));
  writeFileSync(`${outDir}/${slug}.md`, markdown);

  console.log(`\n${markdown}\n`);
  console.log(`Written: ${outDir}/${slug}.json and .md`);
}

main().catch((e) => { console.error(e); process.exit(1); });
