import { describe, it, expect } from "vitest";
import {
  shouldCaptureForTraining,
  selectTrainableCohorts,
  MIN_TRAINING_IMAGES,
  type CohortAsset,
  type ExistingLora,
} from "../cohorts";
import { buildZip, crc32 } from "../zip";

describe("shouldCaptureForTraining", () => {
  it("captures explicit approvals", () => {
    expect(shouldCaptureForTraining({ status: "approved" })).toBe(true);
  });

  // The QC score is no longer a parameter, so an unendorsed render cannot be captured by
  // construction rather than by policy. A high score is Gemini's opinion, and the eval harness
  // establishes we cannot yet validate that judge; approving, or paying to render at 4K, is the
  // only signal that means a person wanted this.
  it("captures nothing else", () => {
    expect(shouldCaptureForTraining({ status: "ready" })).toBe(false);
    expect(shouldCaptureForTraining({ status: null })).toBe(false);
    expect(shouldCaptureForTraining({})).toBe(false);
  });
});

function assets(n: number, over: Partial<CohortAsset>): CohortAsset[] {
  return Array.from({ length: n }, (_, i) => ({ id: `a${i}`, user_id: "u1", org_id: null, ...over }));
}

describe("selectTrainableCohorts", () => {
  it("groups by org when present, ignoring per-user identity", () => {
    const cohorts = selectTrainableCohorts(assets(MIN_TRAINING_IMAGES, { org_id: "org1" }), []);
    expect(cohorts).toHaveLength(1);
    expect(cohorts[0]).toMatchObject({ scope: "org", id: "org1" });
    expect(cohorts[0].assetIds).toHaveLength(MIN_TRAINING_IMAGES);
  });

  it("falls back to a per-user cohort when there is no org", () => {
    const cohorts = selectTrainableCohorts(assets(MIN_TRAINING_IMAGES, { org_id: null, user_id: "u9" }), []);
    expect(cohorts[0]).toMatchObject({ scope: "user", id: "u9" });
  });

  it("requires the minimum image count", () => {
    expect(selectTrainableCohorts(assets(MIN_TRAINING_IMAGES - 1, { org_id: "orgX" }), [])).toHaveLength(0);
  });

  it("skips a scope that already has an active LoRA", () => {
    const existing: ExistingLora[] = [{ org_id: "org1", user_id: null, status: "training" }];
    expect(selectTrainableCohorts(assets(MIN_TRAINING_IMAGES, { org_id: "org1" }), existing)).toHaveLength(0);
  });

  it("retrains a scope whose previous LoRA failed", () => {
    const existing: ExistingLora[] = [{ org_id: "org1", user_id: null, status: "failed" }];
    expect(selectTrainableCohorts(assets(MIN_TRAINING_IMAGES, { org_id: "org1" }), existing)).toHaveLength(1);
  });
});

describe("buildZip", () => {
  it("produces a valid ZIP container with the right signature and entry count", () => {
    const enc = new TextEncoder();
    const zip = buildZip([
      { name: "img_000.png", data: enc.encode("hello") },
      { name: "img_001.png", data: enc.encode("world!!") },
    ]);
    // Local file header signature PK\x03\x04
    expect([zip[0], zip[1], zip[2], zip[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    // End-of-central-directory signature PK\x05\x06 appears near the end.
    const tail = zip.subarray(zip.length - 22);
    expect([tail[0], tail[1], tail[2], tail[3]]).toEqual([0x50, 0x4b, 0x05, 0x06]);
    // Total entries field in EOCD.
    expect(tail[10] | (tail[11] << 8)).toBe(2);
  });

  it("crc32 matches the known check value for 'IEND'-style input", () => {
    // CRC32 of ASCII "123456789" is the standard 0xCBF43926.
    expect(crc32(new TextEncoder().encode("123456789")) >>> 0).toBe(0xcbf43926);
  });
});
