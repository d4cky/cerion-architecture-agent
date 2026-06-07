import { describe, expect, it } from "vitest";
import { collectProjectStoragePaths } from "../storageCleanup";

describe("collectProjectStoragePaths", () => {
  it("collects source and version paths without duplicates", () => {
    const paths = collectProjectStoragePaths(
      { source_image_url: "user/originals/a.png" },
      [
        { image_url: "user/proj/v1.png" },
        { image_url: "user/proj/v2.png" },
        { image_url: "user/proj/v1.png" },
        { image_url: null },
      ],
    );
    expect(paths).toEqual([
      "user/originals/a.png",
      "user/proj/v1.png",
      "user/proj/v2.png",
    ]);
  });

  it("returns empty when nothing is stored", () => {
    expect(collectProjectStoragePaths({ source_image_url: null }, [{ image_url: null }])).toEqual([]);
  });
});
