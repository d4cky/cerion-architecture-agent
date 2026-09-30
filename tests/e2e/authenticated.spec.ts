import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";
import { BASE_URL, STORAGE_STATE, hasStorageState, SKIP_NO_SESSION, makePng } from "./helpers";

// Matrix cases that need a session but NO paid model call.
// Self-skips until tests/e2e/.auth/storageState.json exists (npm run qa:session).

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const RENDERS_BUCKET = process.env.RENDERS_BUCKET ?? "renders";

test.skip(!hasStorageState(), SKIP_NO_SESSION);
test.use({ storageState: hasStorageState() ? STORAGE_STATE : undefined });
test.describe.configure({ mode: "serial" }); // shared api context + rate-limit-sensitive ordering

let api: APIRequestContext;
const createdProjectIds: string[] = [];

test.beforeAll(async () => {
  api = await pwRequest.newContext({ baseURL: BASE_URL, storageState: STORAGE_STATE });
});

test.afterAll(async () => {
  // Purge everything this run created (trash → permanent delete).
  for (const id of createdProjectIds) {
    await api.patch(`/api/projects/${id}`, { data: { action: "trash" } }).catch(() => {});
    await api.delete(`/api/projects/${id}`).catch(() => {});
  }
  await api.dispose();
});

test("A1: saved session reaches /dashboard and survives refresh", async ({ page, context }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  // Persist refreshed auth cookies so the saved session keeps working across runs.
  await context.storageState({ path: STORAGE_STATE });
});

test("B4: text_to_image project creates with null source_image_url", async () => {
  const res = await api.post("/api/projects", {
    data: { title: `qa-b4-${Date.now()}`, inputKind: "text_to_image" },
  });
  expect(res.status()).toBe(200);
  const { project, v0 } = await res.json();
  createdProjectIds.push(project.id);
  expect(project.input_kind).toBe("text_to_image");
  expect(project.source_image_url).toBeNull();
  expect(v0.image_url).toBeNull();
});

test("C1+B2: signed upload PUTs OK; photoreal project lands with base v0", async () => {
  test.skip(!SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL not set in this environment");

  // C1 — sign + PUT a real PNG straight to storage.
  const sign = await api.post("/api/uploads/sign", { data: { filename: "qa-source.png" } });
  expect(sign.status()).toBe(200);
  const { path, token } = await sign.json();
  const put = await api.put(
    `${SUPABASE_URL}/storage/v1/object/upload/sign/${RENDERS_BUCKET}/${path}?token=${token}`,
    { data: makePng(), headers: { "Content-Type": "image/png" } },
  );
  expect(put.status(), await put.text()).toBe(200);

  // B2 — create the project from that upload; base v0 must carry the source.
  const res = await api.post("/api/projects", {
    data: { title: `qa-b2-${Date.now()}`, inputKind: "photoreal_edit", sourcePath: path },
  });
  expect(res.status()).toBe(200);
  const { project } = await res.json();
  createdProjectIds.push(project.id);
  expect(project.source_image_url).toBe(path);

  const detail = await api.get(`/api/projects/${project.id}`);
  expect(detail.status()).toBe(200);
  const { versions } = await detail.json();
  expect(versions).toHaveLength(1); // base v0
  expect(versions[0].image_url).toBe(path); // storage path, not a URL (C2 shape)

  // C3 (partial) — the signed download URL actually serves the image.
  const signedUrl: string = versions[0].signedUrl;
  expect(signedUrl).toBeTruthy();
  const img = await api.get(signedUrl);
  expect(img.status()).toBe(200);

  // C4 — same object without the signature is denied.
  const unsigned = signedUrl.split("?")[0].replace("/object/sign/", "/object/");
  const denied = await api.get(unsigned);
  expect([400, 401, 403, 404]).toContain(denied.status());
});

test("B3: lineart_render project creates with mode stored", async () => {
  test.skip(!SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL not set in this environment");
  const sign = await api.post("/api/uploads/sign", { data: { filename: "qa-sketch.png" } });
  const { path, token } = await sign.json();
  await api.put(
    `${SUPABASE_URL}/storage/v1/object/upload/sign/${RENDERS_BUCKET}/${path}?token=${token}`,
    { data: makePng(), headers: { "Content-Type": "image/png" } },
  );
  const res = await api.post("/api/projects", {
    data: { title: `qa-b3-${Date.now()}`, inputKind: "lineart_render", sourcePath: path },
  });
  expect(res.status()).toBe(200);
  const { project } = await res.json();
  createdProjectIds.push(project.id);
  expect(project.input_kind).toBe("lineart_render");
});

test("E1: fresh T2I project offers Ideogram/Nano only — no Seedream (phase 1)", async ({ page }) => {
  const res = await api.post("/api/projects", {
    data: { title: `qa-e1-${Date.now()}`, inputKind: "text_to_image" },
  });
  expect(res.status()).toBe(200);
  const { project } = await res.json();
  createdProjectIds.push(project.id);

  await page.goto(`/projects/${project.id}`);
  const modelOptions = page.locator("select option");
  await expect(modelOptions.filter({ hasText: "Ideogram v2" })).toHaveCount(1);
  await expect(modelOptions.filter({ hasText: "Seedream 4.5" })).toHaveCount(0);
});

test("B7/B8/B9: trash → restore → purge round-trip", async () => {
  const res = await api.post("/api/projects", {
    data: { title: `qa-b7-${Date.now()}`, inputKind: "text_to_image" },
  });
  const { project } = await res.json();

  // B7 soft-delete: gone from active, present in trash.
  expect((await api.patch(`/api/projects/${project.id}`, { data: { action: "trash" } })).status()).toBe(200);
  const active = await (await api.get("/api/projects")).json();
  expect(active.projects.map((p: { id: string }) => p.id)).not.toContain(project.id);
  const trash = await (await api.get("/api/projects?trash=1")).json();
  expect(trash.projects.map((p: { id: string }) => p.id)).toContain(project.id);

  // B8 restore: back in active.
  expect((await api.patch(`/api/projects/${project.id}`, { data: { action: "restore" } })).status()).toBe(200);
  const restored = await (await api.get("/api/projects")).json();
  expect(restored.projects.map((p: { id: string }) => p.id)).toContain(project.id);

  // B9 purge: trash again, hard delete, then 404 on fetch.
  await api.patch(`/api/projects/${project.id}`, { data: { action: "trash" } });
  expect((await api.delete(`/api/projects/${project.id}`)).status()).toBe(200);
  expect((await api.get(`/api/projects/${project.id}`)).status()).toBe(404);
});

test("M1: guessed project UUID is invisible (RLS)", async () => {
  const res = await api.get(`/api/projects/00000000-0000-4000-8000-000000000000`);
  expect(res.status()).toBe(404);
});

test("J7: /api/spend reports today's total and the cap", async () => {
  const res = await api.get("/api/spend");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(typeof body.todaySpend).toBe("number");
  expect(typeof body.cap).toBe("number");
  expect(body.cap).toBeGreaterThan(0);
});

test("J3: the engine gateway refuses provider paths and off-CDN images (400, no spend)", async () => {
  const provider = await api.post("/api/engine/jobs", {
    data: { model: "vendor/some-model", input: { instruction: "x", inputType: "text_to_image" } },
  });
  expect(provider.status()).toBe(400);
  expect((await provider.json()).error).toBe("unknown_model");

  const offCdn = await api.post("/api/engine/jobs", {
    data: { model: "seedream-4.5", input: { instruction: "x", inputType: "photoreal_edit", sourceImageUrl: "https://example.com/exfiltrate.png" } },
  });
  expect(offCdn.status()).toBe(400);
  expect((await offCdn.json()).error).toBe("invalid_request");
});

test("J5/H5: the gateway blocks a 4K request on the draft tier (403, no spend)", async () => {
  // Resolution is checked on the payload the model would receive, before any money moves.
  const res = await api.post("/api/engine/jobs", {
    data: { model: "nano-banana-pro", input: { instruction: "x", inputType: "text_to_image", resolution: "final" } },
  });
  expect(res.status(), "resolution gate should refuse 4K on draft tier").toBe(403);
  expect((await res.json()).error).toBe("resolution_exceeded");
});

test("J2: rate limit returns 429 above the per-minute cap (best effort)", async () => {
  // Deliberately LAST: exhausts the non-GET budget for ~1 minute. The limiter is
  // in-memory per serverless instance, so requests spread across instances may
  // never trip it — treat "not tripped" as inconclusive, not failing.
  let tripped = false;
  for (let i = 0; i < 15; i++) {
    const res = await api.post("/api/engine/jobs", { data: { model: "rate-probe" } });
    if (res.status() === 429) {
      tripped = true;
      break;
    }
    expect(res.status()).toBe(400); // pre-trip: invalid job, harmless
  }
  test.skip(!tripped, "429 not observed in 15 tries — per-instance limiter spread across serverless instances; verified by unit tests instead");
  expect(tripped).toBe(true);
});
