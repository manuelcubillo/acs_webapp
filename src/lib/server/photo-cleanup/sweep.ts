/**
 * Photo cleanup — deletes the stored photos nothing uses any more.
 *
 * Deleting rows never deletes objects: a purged holder, a replaced photo and an
 * upload whose form was never saved all leave their file behind. Instead of
 * deleting at each of those places, one sweep compares the bucket with the
 * database. It therefore also picks up whatever an earlier run failed to delete.
 *
 * Runs after the daily purge (`runScheduledPhotoCleanup`) and by hand through
 * `pnpm photos:cleanup`.
 */

import { getPhotoStorage } from "@/lib/storage";
import {
  PHOTO_CLEANUP_MAX_DELETIONS,
  planPhotoCleanup,
  type PhotoCleanupPlan,
} from "./plan";
import { loadReferencedPhotoKeys } from "./references";

export type PhotoCleanupStatus =
  /** Ran; `deleted` may be zero. */
  | "completed"
  /** Counted only, nothing deleted (`dryRun`). */
  | "dry_run"
  /** More unused photos than allowed: nothing deleted. */
  | "limit_exceeded"
  /** The database references no photo of this bucket: nothing deleted. */
  | "no_photos_in_use"
  /** Not the production deployment: bucket not even listed. */
  | "disabled"
  /** An error stopped the run; details are in the server log. */
  | "failed";

export interface PhotoCleanupResult {
  status: PhotoCleanupStatus;
  total: number;
  inUse: number;
  tooRecent: number;
  unrecognised: number;
  /** Objects that qualified for deletion. */
  unused: number;
  /** Bytes held by those objects. */
  unusedBytes: number;
  /** Objects actually deleted. */
  deleted: number;
  /** Objects the store refused to delete; the next run retries them. */
  failed: number;
}

export interface PhotoCleanupOptions {
  /** Count without deleting. */
  dryRun?: boolean;
  /** Overrides `PHOTO_CLEANUP_MAX_DELETIONS`. */
  maxDeletions?: number;
  /** Clock override, for tests. */
  now?: Date;
}

/** Build a result; every count defaults to zero. */
function toResult(
  status: PhotoCleanupStatus,
  plan?: PhotoCleanupPlan,
  outcome: { deleted: number; failed: number } = { deleted: 0, failed: 0 },
): PhotoCleanupResult {
  return {
    status,
    total: plan?.total ?? 0,
    inUse: plan?.inUse ?? 0,
    tooRecent: plan?.tooRecent ?? 0,
    unrecognised: plan?.unrecognised ?? 0,
    unused: plan?.unused.length ?? 0,
    unusedBytes: plan?.unused.reduce((sum, o) => sum + o.size, 0) ?? 0,
    ...outcome,
  };
}

/**
 * Compare the bucket with the database and delete what is unused.
 *
 * ⚠️ The bucket is listed BEFORE the references are read, and the order matters:
 * a photo saved while this runs is then either absent from the listing or
 * present in the references. The other way round it could be listed, missing
 * from the references, and deleted.
 */
export async function sweepUnusedPhotos(
  options: PhotoCleanupOptions = {},
): Promise<PhotoCleanupResult> {
  const storage = getPhotoStorage();
  const objects = await storage.list();
  const referenced = await loadReferencedPhotoKeys();
  const plan = planPhotoCleanup(objects, referenced, options.now ?? new Date());

  if (options.dryRun) return toResult("dry_run", plan);
  if (plan.unused.length === 0) return toResult("completed", plan);

  // Not one object in use means the database does not belong to this bucket.
  if (plan.inUse === 0) return toResult("no_photos_in_use", plan);

  const limit = options.maxDeletions ?? PHOTO_CLEANUP_MAX_DELETIONS;
  if (plan.unused.length > limit) return toResult("limit_exceeded", plan);

  const { failedKeys } = await storage.deleteMany(
    plan.unused.map((object) => object.key),
  );
  return toResult("completed", plan, {
    deleted: plan.unused.length - failedKeys.length,
    failed: failedKeys.length,
  });
}

/**
 * The unattended daily run.
 *
 * Only the production deployment may delete: `VERCEL_ENV` is set by Vercel
 * itself. Any other environment can hold production's bucket credentials next to
 * a database that is not production's, and would see live photos as unused.
 *
 * Never throws. It runs after the retention purge, whose result must be reported
 * even when the object store is down.
 */
export async function runScheduledPhotoCleanup(): Promise<PhotoCleanupResult> {
  if (process.env.VERCEL_ENV !== "production") return toResult("disabled");

  try {
    const result = await sweepUnusedPhotos();
    // Counts only: an object key must not reach the logs.
    const healthy = result.status === "completed" && result.failed === 0;
    (healthy ? console.info : console.error)(
      `[photo-cleanup] ${result.status}`,
      result,
    );
    return result;
  } catch (error) {
    console.error("[photo-cleanup] failed", error);
    return toResult("failed");
  }
}
