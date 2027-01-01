/**
 * Photo cleanup — deciding which stored objects are unused.
 *
 * Pure: no database, no storage client. The decision to delete somebody's
 * photo is the part that has to be exhaustively testable, so it is kept apart
 * from the code that reads the inputs (`references.ts`) and the code that acts
 * on the result (`sweep.ts`).
 *
 * See ADR docs/context/decisions/2027-01-01-unused-photo-cleanup.md.
 */

import { KIND_PATH, type StoredObject } from "@/lib/storage/types";

/**
 * Minimum age, in days, before an unused object may be deleted.
 *
 * An upload reaches the bucket BEFORE the form that will reference it is saved,
 * so a young object without a reference is usually a holder being edited right
 * now, not garbage.
 */
export const PHOTO_CLEANUP_GRACE_DAYS = 7;

/**
 * Most objects an unattended run may delete.
 *
 * Above it the run deletes NOTHING and reports it. A day's normal turnover is
 * far below this; a larger number means either a bulk purge, which a person
 * should confirm with `pnpm photos:cleanup`, or a database that does not belong
 * to this bucket, where deleting would be a disaster.
 */
export const PHOTO_CLEANUP_MAX_DELETIONS = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

const KNOWN_KIND_SEGMENTS: ReadonlySet<string> = new Set(
  Object.values(KIND_PATH),
);

/**
 * An object key embedded anywhere in a string:
 * `<tenantId>/<kind>/<ownerId>/<file>`. Matches inside a URL as well, because
 * legacy values may hold the absolute URL of an object instead of its key.
 */
const OBJECT_KEY_PATTERN = new RegExp(
  `[^/\\s"'?#]+/(?:${[...KNOWN_KIND_SEGMENTS].join("|")})/[^/\\s"'?#]+/[^/\\s"'?#]+`,
  "g",
);

/** Every object key mentioned in a stored string, plus the string itself. */
export function extractObjectKeys(value: string): string[] {
  return [value, ...(value.match(OBJECT_KEY_PATTERN) ?? [])];
}

/** Whether a key has the layout `buildObjectKey` writes. */
function isManagedKey(key: string): boolean {
  const parts = key.split("/");
  return (
    parts.length === 4 &&
    parts.every((part) => part.length > 0) &&
    KNOWN_KIND_SEGMENTS.has(parts[1])
  );
}

export interface PhotoCleanupPlan {
  /** Objects in the bucket. */
  total: number;
  /** Objects something in the database still uses. */
  inUse: number;
  /** Unused, but younger than the grace period: left for a later run. */
  tooRecent: number;
  /** Unused, but not written by this application's key layout: never touched. */
  unrecognised: number;
  /** Objects that may be deleted. */
  unused: StoredObject[];
}

/**
 * Sort a bucket listing into what is used, what must wait and what can go.
 *
 * @param objects    - Full bucket listing.
 * @param referenced - Keys the database uses (see `loadReferencedPhotoKeys`).
 * @param now        - Clock, injected so the grace period can be tested.
 */
export function planPhotoCleanup(
  objects: StoredObject[],
  referenced: ReadonlySet<string>,
  now: Date,
): PhotoCleanupPlan {
  const cutoff = now.getTime() - PHOTO_CLEANUP_GRACE_DAYS * DAY_MS;
  const plan: PhotoCleanupPlan = {
    total: objects.length,
    inUse: 0,
    tooRecent: 0,
    unrecognised: 0,
    unused: [],
  };

  for (const object of objects) {
    if (referenced.has(object.key)) plan.inUse += 1;
    else if (!isManagedKey(object.key)) plan.unrecognised += 1;
    // `!(x < cutoff)` rather than `x >= cutoff`: an unreadable date is NaN,
    // and every comparison with NaN is false, so it counts as too recent.
    else if (!(object.lastModified.getTime() < cutoff)) plan.tooRecent += 1;
    else plan.unused.push(object);
  }

  return plan;
}
