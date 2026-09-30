import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";
import { BASE_URL, STORAGE_STATE, hasStorageState, SKIP_NO_SESSION, makePng } from "./helpers";

// D1 live confirmation — the ONE paid generation in this suite (~$0.03 Seedream
// cost-mode path + ~$0.002 QC). Gated: runs only with QA_LIVE_GEN=1 AND a saved
// session. Replays the browser orchestrate() flow over HTTP: signed upload →
// project → engine job → job poll → QC → /api/versions persist → cleanup.
// Also asserts C2 (only our CDN is ever returned or persisted) and J6 (cost_usd).

const LIVE = process.env.QA_LIVE_GEN === "1";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const RENDERS_BUCKET = process.env.RENDERS_BUCKET ?? "renders";
const SEEDREAM = "seedream-4.5"; // cheapest eligible = cost-mode pick
const INSTRUCTION = "Add warm evening lighting to the building exterior.";

test.skip(!LIVE, "QA_LIVE_GEN!=1 — paid generation disabled by default");
test.skip(!hasStorageState(), SKIP_NO_SESSION);
test.skip(!SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL not set");

let api: APIRequestContext;
let projectId: string | undefined;

test.beforeAll(async () => {
  api = await pwRequest.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
});

test.afterAll(async () => {
  if (projectId) {
    await api.patch(`/api/projects/${projectId}`, { data: { action: "trash" } }).catch(() => {});
    await api.delete(`/api/projects/${projectId}`).catch(() => {});
  }
  await api.dispose();
});

async function startJob(data: unknown) {
  // One retry after 65s in case the J2 rate-limit probe ran in the same minute.
  let res = await api.post("/api/engine/jobs", { data });
  if (res.status() === 429) {
    await new Promise((r) => setTimeout(r, 65_000));
    res = await api.post("/api/engine/jobs", { data });
  }
  return res;
}

test("D1/C2/J6: one live Seedream cost-mode generation persists correctly", async () => {
  const spendBefore = (await (await api.get("/api/spend")).json()).todaySpend as number;

  // Source image: signed upload → photoreal project (same as C1/B2).
  const { path, token } = await (
    await api.post("/api/uploads/sign", { data: { filename: "qa-live-source.png" } })
  ).json();
  const put = await api.put(
    `${SUPABASE_URL}/storage/v1/object/upload/sign/${RENDERS_BUCKET}/${path}?token=${token}`,
    { data: makePng(), headers: { "Content-Type": "image/png" } },
  );
  expect(put.status()).toBe(200);
  const { project } = await (
    await api.post("/api/projects", {
      data: { title: `qa-live-${Date.now()}`, inputKind: "photoreal_edit", sourcePath: path },
    })
  ).json();
  projectId = project.id;
  const { versions } = await (await api.get(`/api/projects/${project.id}`)).json();
  const v0 = versions[0];
  expect(v0.signedUrl).toBeTruthy();

  // Start the job on the engine gateway (exactly what the browser adapter does).
  const submit = await startJob({
    model: SEEDREAM,
    input: { instruction: INSTRUCTION, inputType: "photoreal_edit", resolution: "draft", sourceImageUrl: v0.signedUrl },
  });
  expect(submit.status(), await submit.text()).toBe(202);
  const { job } = await submit.json();
  expect(typeof job).toBe("string");

  // Poll the job (polls are not rate-limited) until it lands, ≤ 3 min.
  let imageUrl = "";
  for (let i = 0; i < 60 && !imageUrl; i++) {
    await new Promise((r) => setTimeout(r, 3_000));
    const body = await (await api.get(`/api/engine/jobs/${job}`)).json().catch(() => ({}));
    if (body.status === "done") imageUrl = body.imageUrl;
    if (body.status === "failed") throw new Error(`generation failed: ${JSON.stringify(body)}`);
  }
  expect(imageUrl, "generation did not complete within 3 minutes").toBeTruthy();
  // C2 — the browser only ever sees our own CDN.
  expect(new URL(imageUrl).host).toBe(new URL(v0.signedUrl).host);

  // QC grade (best effort — a QC outage must not fail the generation, mirroring D8).
  let qcScore = 0;
  let passedThreshold = false;
  const qc = await api.post("/api/qc", {
    data: { imageUrl, sourceImageUrl: v0.signedUrl, instruction: INSTRUCTION },
  });
  if (qc.ok()) {
    const verdict = await qc.json();
    qcScore = verdict.score ?? 0;
    passedThreshold = qcScore >= 0.75;
  }

  // Persist — the server must re-home the image into private storage.
  const save = await api.post("/api/versions", {
    data: {
      projectId: project.id,
      parentVersionId: v0.id,
      instruction: INSTRUCTION,
      modelUsed: SEEDREAM,
      qcScore,
      imageUrl,
      costUsd: 0.03,
      passedThreshold,
      resolution: "draft",
      source: "revise",
      isWinner: true,
    },
  });
  expect(save.status(), await save.text()).toBe(200);
  const version = await save.json();

  // C2 — stored value is a storage path, never a URL.
  expect(version.image_url).not.toMatch(/^https?:/);
  expect(version.image_url).toContain(project.id);
  expect(version.signedUrl).toBeTruthy();
  expect((await api.get(version.signedUrl)).status()).toBe(200);

  // D4 — recorded as a child of the base version.
  expect(version.parent_id).toBe(v0.id);

  // J6 — the run's cost is recorded and shows up in today's spend.
  expect(Number(version.cost_usd)).toBeCloseTo(0.03, 5);
  const spendAfter = (await (await api.get("/api/spend")).json()).todaySpend as number;
  expect(spendAfter).toBeGreaterThanOrEqual(spendBefore + 0.029);
});
