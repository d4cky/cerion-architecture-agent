import { describe, it, expect } from "vitest";
import { endorseVersion } from "../endorse";

type Row = Record<string, unknown>;

/** Minimal Supabase stand-in: canned reads per table, and a log of every write. */
function fakeSb(rows: Record<string, Row | null>, log: string[]) {
  return {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows[table] ?? null }) }) }),
      update: (patch: Row) => ({
        eq: async (_col: string, id: string) => {
          log.push(`update ${table} ${id} ${JSON.stringify(patch)}`);
          return { error: null };
        },
      }),
      upsert: async (row: Row) => {
        log.push(`upsert ${table} version_id=${row.version_id}`);
        return { error: null };
      },
    }),
  } as never;
}

const version = (over: Row = {}) => ({
  id: "v1", project_id: "p1", feedback_text: "warm brick", image_url: "renders/v1.png",
  qc_score: 0.8, status: "approved", ...over,
});
const project = { id: "p1", org_id: "org1", source_image_url: "uploads/sketch.png" };

describe("endorseVersion", () => {
  it("marks the version approved before capturing it", async () => {
    const log: string[] = [];
    await endorseVersion(fakeSb({ render_versions: version(), projects: project }, log), {
      versionId: "v1", userId: "u1",
    });
    expect(log[0]).toContain('update render_versions v1 {"status":"approved"}');
  });

  it("captures the endorsed version as a training asset", async () => {
    const log: string[] = [];
    const ok = await endorseVersion(fakeSb({ render_versions: version(), projects: project }, log), {
      versionId: "v1", userId: "u1",
    });
    expect(ok).toBe(true);
    expect(log.some((l) => l === "upsert training_assets version_id=v1")).toBe(true);
  });

  it("is safe to run on a version that was already approved", async () => {
    const log: string[] = [];
    const ok = await endorseVersion(fakeSb({ render_versions: version({ status: "approved" }), projects: project }, log), {
      versionId: "v1", userId: "u1",
    });
    expect(ok).toBe(true);
  });

  it("reports failure when the version does not exist", async () => {
    const log: string[] = [];
    const ok = await endorseVersion(fakeSb({ render_versions: null, projects: project }, log), {
      versionId: "gone", userId: "u1",
    });
    expect(ok).toBe(false);
  });

  it("never throws — a flywheel write must not break the render it follows", async () => {
    const exploding = {
      from: () => ({
        update: () => ({ eq: async () => { throw new Error("db down"); } }),
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
      }),
    } as never;
    await expect(endorseVersion(exploding, { versionId: "v1", userId: "u1" })).resolves.toBe(false);
  });
});
