/**
 * Unit tests for the rules that decide which stored photos may be deleted.
 */

import { describe, expect, it } from "vitest";
import type { StoredObject } from "@/lib/storage/types";
import {
  PHOTO_CLEANUP_GRACE_DAYS,
  extractObjectKeys,
  planPhotoCleanup,
} from "../plan";

const NOW = new Date("2027-01-31T03:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

/** A stored object last modified `ageDays` before NOW. */
function object(key: string, ageDays = 30): StoredObject {
  return {
    key,
    size: 10,
    lastModified: new Date(NOW.getTime() - ageDays * DAY_MS),
  };
}

describe("planPhotoCleanup", () => {
  it("marks only old, unreferenced objects as unused", () => {
    const plan = planPhotoCleanup(
      [object("t/cards/a/used.webp"), object("t/cards/a/old.webp")],
      new Set(["t/cards/a/used.webp"]),
      NOW,
    );
    expect(plan.unused.map((o) => o.key)).toEqual(["t/cards/a/old.webp"]);
    expect(plan).toMatchObject({ total: 2, inUse: 1 });
  });

  it("keeps an unreferenced object until the grace period has fully passed", () => {
    const plan = planPhotoCleanup(
      [
        object("t/cards/a/new.webp", 0),
        object("t/cards/a/edge.webp", PHOTO_CLEANUP_GRACE_DAYS),
      ],
      new Set(),
      NOW,
    );
    expect(plan.unused).toEqual([]);
    expect(plan.tooRecent).toBe(2);
  });

  it("keeps an object whose date cannot be read", () => {
    const broken = { ...object("t/cards/a/x.webp"), lastModified: new Date(NaN) };
    const plan = planPhotoCleanup([broken], new Set(), NOW);
    expect(plan.unused).toEqual([]);
    expect(plan.tooRecent).toBe(1);
  });

  it("covers every photo kind and never touches a foreign layout", () => {
    const managed = ["cards", "card-designs", "members", "branding"].map((kind) =>
      object(`t/${kind}/o/x.webp`),
    );
    const foreign = ["backup.zip", "t/other/o/x.webp", "t/cards/x.webp", "t/cards//x.webp"];
    const plan = planPhotoCleanup(
      [...managed, ...foreign.map((key) => object(key))],
      new Set(),
      NOW,
    );
    expect(plan.unused).toEqual(managed);
    expect(plan.unrecognised).toBe(foreign.length);
  });
});

describe("extractObjectKeys", () => {
  it("finds a plain key and a key inside an absolute or signed URL", () => {
    const key = "t1/branding/t1/logo.png";
    expect(extractObjectKeys(key)).toContain(key);
    expect(extractObjectKeys(`https://b.s3.example.com/${key}?X-Amz=1`)).toContain(key);
    expect(extractObjectKeys(`http://localhost:9000/bucket/${key}`)).toContain(key);
  });
});
