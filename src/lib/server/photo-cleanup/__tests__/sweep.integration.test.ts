/**
 * Integration tests for the photo cleanup: real database, in-memory bucket.
 *
 * What matters here is that every place holding an object key is really read.
 * A missed one would delete a photo somebody is looking at.
 *
 * Creates and deletes real rows, prefixed `__test_photoclean_`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq, like } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  cardDesigns,
  holders,
  fieldDefinitions,
  tenants,
  user,
} from "@/lib/db/schema";
import { createTenant } from "@/lib/dal/tenants";
import { createHolderType } from "@/lib/dal/holder-types";
import { createHolder, updateHolder } from "@/lib/dal/holders";
import {
  resetPhotoStorage,
  setPhotoStorage,
  type CardPhotoStorage,
  type StoredObject,
} from "@/lib/storage";
import { GET as purgeEndpoint } from "@/app/api/cron/purge-archived/route";
import { PHOTO_CLEANUP_MAX_DELETIONS } from "../plan";
import { runScheduledPhotoCleanup, sweepUnusedPhotos } from "../sweep";

const PREFIX = "__test_photoclean_";
const OLD = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

/** The bucket: key → last modified. */
let bucket: Map<string, Date>;
/** Keys the fake store refuses to delete. */
let undeletable: Set<string>;
let tenantId: string;
let holderTypeId: string;
let photoFieldId: string;

/** Put an object in the bucket and return its key. */
function put(name: string, kind = "cards", lastModified = OLD): string {
  const key = `${tenantId}/${kind}/owner/${name}.webp`;
  bucket.set(key, lastModified);
  return key;
}

beforeEach(async () => {
  bucket = new Map();
  undeletable = new Set();
  setPhotoStorage({
    list: async (): Promise<StoredObject[]> =>
      [...bucket].map(([key, lastModified]) => ({ key, size: 1, lastModified })),
    deleteMany: async (keys: string[]) => {
      for (const key of keys) if (!undeletable.has(key)) bucket.delete(key);
      return { failedKeys: keys.filter((key) => undeletable.has(key)) };
    },
  } as unknown as CardPhotoStorage);

  tenantId = (await createTenant({ name: `${PREFIX}tenant` })).id;
  holderTypeId = (
    await createHolderType(tenantId, {
      name: `${PREFIX}type`,
      fieldDefinitions: [{ name: "photo", label: "Photo", fieldType: "photo" }],
    })
  ).id;
  [{ id: photoFieldId }] = await db
    .select({ id: fieldDefinitions.id })
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.holderTypeId, holderTypeId));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetPhotoStorage();
  await db.delete(tenants).where(like(tenants.name, `${PREFIX}%`));
  await db.delete(user).where(like(user.id, `${PREFIX}%`));
});

/** Create a holder holding the given photo. */
function holderWithPhoto(code: string, key: string) {
  return createHolder(holderTypeId, tenantId, `${PREFIX}${code}`, {
    [photoFieldId]: key,
  });
}

describe("sweepUnusedPhotos", () => {
  it("keeps the photos of holders, avatars, logos and designs, in any state", async () => {
    const keys = {
      active: put("active"),
      archived: put("archived"),
      disabledField: put("disabled-field"),
      avatar: put("avatar", "members"),
      logo: put("logo", "branding"),
      design: put("design", "card-designs"),
      legacyDesign: put("legacy-design", "card-designs"),
    };
    await holderWithPhoto("active", keys.active);
    const archived = await holderWithPhoto("archived", keys.archived);
    await db
      .update(holders)
      .set({
        status: "archived",
        archivedAt: new Date(),
        statusBeforeArchive: "active",
      })
      .where(eq(holders.id, archived.id));
    // A second holder type whose photo field has been switched off.
    const other = await createHolderType(tenantId, {
      name: `${PREFIX}type2`,
      fieldDefinitions: [{ name: "photo", label: "Photo", fieldType: "photo" }],
    });
    const [field] = await db
      .select({ id: fieldDefinitions.id })
      .from(fieldDefinitions)
      .where(eq(fieldDefinitions.holderTypeId, other.id));
    await createHolder(other.id, tenantId, `${PREFIX}disabled`, {
      [field.id]: keys.disabledField,
    });
    await db
      .update(fieldDefinitions)
      .set({ isActive: false })
      .where(eq(fieldDefinitions.id, field.id));
    await db.insert(user).values({
      id: `${PREFIX}user`,
      name: "Photo Cleanup Test",
      email: `${PREFIX}user@example.com`,
      image: keys.avatar,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db
      .update(tenants)
      .set({ logoObjectKey: keys.logo })
      .where(eq(tenants.id, tenantId));
    await db.insert(cardDesigns).values({
      tenantId,
      name: "d",
      kind: "card",
      widthUnits: 1,
      heightUnits: 1,
      unit: "px",
      isActive: false,
      layout: {
        nodes: [
          { content: { source: "static", staticObjectKey: keys.design } },
          { content: { staticUrl: `http://localhost:9000/b/${keys.legacyDesign}` } },
        ],
      },
    });
    const unused = put("unused");

    const result = await sweepUnusedPhotos();

    expect(result).toMatchObject({ status: "completed", deleted: 1, inUse: 7 });
    expect(bucket.has(unused)).toBe(false);
    expect([...bucket.keys()].sort()).toEqual(Object.values(keys).sort());
  });

  it("deletes a replaced photo although the holder's history still names it", async () => {
    const before = put("before");
    const after = put("after");
    await holderWithPhoto("c", before);
    await updateHolder(`${PREFIX}c`, tenantId, { [photoFieldId]: after });

    await sweepUnusedPhotos();

    expect([...bucket.keys()]).toEqual([after]);
  });

  it("keeps a photo shared with another holder when one of them is purged", async () => {
    const shared = put("shared");
    const first = await holderWithPhoto("one", shared);
    await holderWithPhoto("two", shared);
    await db.delete(holders).where(eq(holders.id, first.id));

    expect(await sweepUnusedPhotos()).toMatchObject({ inUse: 1, deleted: 0 });
    expect(bucket.has(shared)).toBe(true);
  });

  it("deletes nothing on a dry run", async () => {
    await holderWithPhoto("c", put("used"));
    put("unused");
    expect(await sweepUnusedPhotos({ dryRun: true })).toMatchObject({
      status: "dry_run",
      unused: 1,
      deleted: 0,
    });
    expect(bucket.size).toBe(2);
  });

  it("deletes nothing above the limit", async () => {
    await holderWithPhoto("c", put("used"));
    for (let i = 0; i <= PHOTO_CLEANUP_MAX_DELETIONS; i += 1) put(`unused-${i}`);
    const size = bucket.size;

    expect((await sweepUnusedPhotos()).status).toBe("limit_exceeded");
    expect(bucket.size).toBe(size);

    const confirmed = await sweepUnusedPhotos({
      maxDeletions: PHOTO_CLEANUP_MAX_DELETIONS + 1,
    });
    expect(confirmed.status).toBe("completed");
    expect(bucket.size).toBe(1);
  });

  it("deletes nothing when the database uses no photo of the bucket", async () => {
    put("unused");
    expect((await sweepUnusedPhotos()).status).toBe("no_photos_in_use");
    expect(bucket.size).toBe(1);
  });

  it("reports the photos the store refused to delete", async () => {
    await holderWithPhoto("c", put("used"));
    undeletable.add(put("stuck"));
    put("unused");
    expect(await sweepUnusedPhotos()).toMatchObject({ deleted: 1, failed: 1 });
  });
});

describe("the daily job", () => {
  it("does not touch the bucket outside production", async () => {
    await holderWithPhoto("c", put("used"));
    put("unused");
    for (const environment of ["", "preview", "development"]) {
      vi.stubEnv("VERCEL_ENV", environment);
      expect((await runScheduledPhotoCleanup()).status).toBe("disabled");
    }
    expect(bucket.size).toBe(2);
  });

  it("removes the photo of a holder purged in the same run", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("CRON_SECRET", "secret");
    const kept = put("kept");
    await holderWithPhoto("kept", kept);
    const expired = await holderWithPhoto("expired", put("expired"));
    await db
      .update(holders)
      .set({
        status: "archived",
        archivedAt: new Date("2020-01-01"),
        statusBeforeArchive: "active",
      })
      .where(eq(holders.id, expired.id));

    const response = await purgeEndpoint(
      new NextRequest("http://localhost/api/cron/purge-archived", {
        headers: { authorization: "Bearer secret" },
      }),
    );

    const { data } = await response.json();
    expect(data).toMatchObject({
      deletedHolders: 1,
      photos: { status: "completed", deleted: 1 },
    });
    expect([...bucket.keys()]).toEqual([kept]);
  });

  it("still reports the purge when the object store fails", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("CRON_SECRET", "secret");
    vi.spyOn(console, "error").mockImplementation(() => {});
    setPhotoStorage({
      list: () => Promise.reject(new Error("store down")),
    } as unknown as CardPhotoStorage);

    const response = await purgeEndpoint(
      new NextRequest("http://localhost/api/cron/purge-archived", {
        headers: { authorization: "Bearer secret" },
      }),
    );

    expect(response.status).toBe(200);
    expect((await response.json()).data.photos.status).toBe("failed");
  });
});
