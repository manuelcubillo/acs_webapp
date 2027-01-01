/**
 * Photo cleanup — every object key the database still uses.
 *
 * ⚠️ A NEW COLUMN THAT STORES AN OBJECT KEY MUST BE ADDED HERE. A source that is
 * missing from this list makes its photos look unused, and the cleanup deletes
 * them.
 *
 * Crosses tenants by design, like the retention purge: the bucket is shared and
 * a photo can be used by many holders, so "unused" only means something when it
 * is judged against the whole database.
 *
 * `holder_snapshots` is left out on purpose. Snapshots keep the key of a replaced
 * photo, but no surface serves a historical photo (`/history` renders the
 * holder's current one), so counting them would keep every replaced photo forever.
 */

import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  cardDesigns,
  fieldDefinitions,
  fieldValues,
  tenants,
  user,
} from "@/lib/db/schema";
import { extractObjectKeys } from "./plan";

/** Every string found at any depth of a JSON value. */
function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === "object") {
    Object.values(value).forEach((v) => collectStrings(v, out));
  }
  return out;
}

/**
 * Load the keys in use across every tenant.
 *
 * Nothing is filtered by status: a holder in the trash can still be restored, and
 * a deactivated field or design can be switched back on, so their photos stay.
 */
export async function loadReferencedPhotoKeys(): Promise<Set<string>> {
  const [photoValues, avatars, logos, designs] = await Promise.all([
    db
      .selectDistinct({ value: fieldValues.valueText })
      .from(fieldValues)
      .innerJoin(
        fieldDefinitions,
        eq(fieldDefinitions.id, fieldValues.fieldDefinitionId),
      )
      .where(
        and(
          eq(fieldDefinitions.fieldType, "photo"),
          isNotNull(fieldValues.valueText),
        ),
      ),
    db.select({ value: user.image }).from(user).where(isNotNull(user.image)),
    db
      .select({ value: tenants.logoObjectKey })
      .from(tenants)
      .where(isNotNull(tenants.logoObjectKey)),
    db.select({ layout: cardDesigns.layout }).from(cardDesigns),
  ]);

  const stored = [
    ...[...photoValues, ...avatars, ...logos].map((row) => row.value),
    // Walked generically instead of through the layout types: an image node
    // added by a later layout version is then covered without a change here.
    ...designs.flatMap((row) => collectStrings(row.layout)),
  ];

  const keys = new Set<string>();
  for (const value of stored) {
    if (!value) continue;
    for (const key of extractObjectKeys(value)) keys.add(key);
  }
  return keys;
}
