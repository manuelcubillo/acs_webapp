/**
 * Presence DAL — "who is currently inside the facility?"
 *
 * Presence is a STATE question, not an event query. `action_logs` cannot answer
 * it: a scan row carries no direction, so no amount of filtering over the log
 * tells you whether the last scan was an entry or an exit. The answer lives in
 * one designated boolean field per holder type
 * (`holder_types.presence_field_definition_id`), and this module reads it.
 *
 * See ADR 2026-08-24-presence-control.md.
 */

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  holders,
  holderTypes,
  fieldDefinitions,
  fieldValues,
  actionDefinitions,
} from "@/lib/db/schema";
import { holderPhotoRoute } from "@/lib/storage/photo-routes";
import { extractValue } from "./field-values";
import { getFeedSummaryFieldConfig } from "./dashboard-settings";
import type { FieldType } from "./types";

/**
 * SQL predicate: is this `action_logs` row a presence toggle?
 *
 * Compares the action's target field against its holder type's presence
 * designation. Deliberately derived at READ time rather than stamped into
 * `action_logs.metadata` at write time — stamping would mean teaching the
 * generic `executeAction` path what presence is, which is exactly what the
 * `metadataExtra` seam exists to avoid.
 *
 * The accepted cost: if a tenant later disables presence on a holder type, the
 * designation goes NULL and that type's historical rows stop being flagged,
 * falling back to showing the action's name ("Presencia"). That is honest
 * degradation — the rows are still there, still correct, just no longer
 * labelled by direction — not a bug.
 *
 * Requires `action_definitions` and `holder_types` to be in scope in the query.
 */
export const isPresenceRowSql = sql<boolean>`(
  ${actionDefinitions.targetFieldDefinitionId} IS NOT NULL
  AND ${actionDefinitions.targetFieldDefinitionId} = ${holderTypes.presenceFieldDefinitionId}
)`;

/** One summary field rendered on an occupant row. */
export interface PresenceSummaryField {
  fieldDefinitionId: string;
  label: string;
  fieldType: FieldType;
  value: unknown;
}

/** A holder currently marked as inside. */
export interface PresenceOccupant {
  /**
   * Holder UUID. Needed because `executeActionAction` addresses a holder by id —
   * the same way `HolderDetailClient` and `DashboardView` already do. The public
   * identifier stays `code`: nothing here builds a URL from the UUID.
   */
  holderId: string;
  code: string;
  holderTypeId: string;
  holderTypeName: string;
  /**
   * When the presence flag was last written, from the trigger-maintained
   * `field_values.updated_at`. The toggle always changes the value, so this is
   * the moment they came in.
   */
  insideSince: Date;
  /** Stable photo route, or null when the holder holds no photo. */
  photoUrl: string | null;
  summaryFields: PresenceSummaryField[];
  /**
   * The holder type's system toggle action, so the operator can force an exit
   * through the normal execution path. Null only if provisioning was somehow
   * left half-applied.
   */
  presenceActionDefinitionId: string | null;
}

/**
 * Cheap existence check: does ANY active holder type of this tenant participate
 * in presence control?
 *
 * Drives the sidebar entry, so it runs on every dashboard page render. It reads
 * one small, tenant-scoped table and stops at the first hit.
 *
 * @param tenantId - Tenant UUID.
 * @returns true when at least one holder type has a presence designation.
 */
export async function tenantHasPresenceEnabled(
  tenantId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: holderTypes.id })
    .from(holderTypes)
    .where(
      and(
        eq(holderTypes.tenantId, tenantId),
        sql`${holderTypes.presenceFieldDefinitionId} IS NOT NULL`,
      ),
    )
    .limit(1);

  return !!row;
}

/**
 * Every holder of this tenant currently marked as inside.
 *
 * The join runs through `holder_types.presence_field_definition_id`, so a holder
 * type with presence turned off contributes nothing — its stored values are
 * still there, they are simply unreachable, which is exactly what disabling
 * should mean.
 *
 * Bounded by the nature of the domain (the people inside a facility right now),
 * so there is no pagination: the page filters client-side.
 *
 * @param tenantId - Tenant UUID.
 * @returns Occupants ordered by how long they have been inside (longest first).
 */
export async function getPresenceOccupants(
  tenantId: string,
): Promise<PresenceOccupant[]> {
  const rows = await db
    .select({
      holderId: holders.id,
      code: holders.code,
      holderTypeId: holderTypes.id,
      holderTypeName: holderTypes.name,
      insideSince: fieldValues.updatedAt,
      // Cache-busting token for the photo route. Note this is the HOLDER's
      // timestamp, not the joined presence field's `updatedAt` above — a toggle
      // must not invalidate the photo, and only an edit changes the photo.
      holderUpdatedAt: holders.updatedAt,
    })
    .from(holders)
    .innerJoin(holderTypes, eq(holderTypes.id, holders.holderTypeId))
    .innerJoin(
      fieldValues,
      and(
        eq(fieldValues.holderId, holders.id),
        eq(fieldValues.fieldDefinitionId, holderTypes.presenceFieldDefinitionId),
      ),
    )
    .where(
      and(
        eq(holders.tenantId, tenantId),
        eq(holders.status, "active"),
        eq(fieldValues.valueBoolean, true),
      ),
    )
    .orderBy(fieldValues.updatedAt);

  if (rows.length === 0) return [];

  const holderIds = [...new Set(rows.map((r) => r.holderId))];
  const holderTypeIds = [...new Set(rows.map((r) => r.holderTypeId))];

  // The per-holder-type summary field selection, reusing the config the dashboard
  // feed already ships (photo fields excluded — a photo's value is an object
  // key, and the thumbnail is addressed by route instead).
  const summaryConfig = await getFeedSummaryFieldConfig(tenantId);

  const summaryDefIds = [
    ...new Set(
      holderTypeIds.flatMap((ctId) =>
        (summaryConfig.get(ctId) ?? []).map((f) => f.fieldDefinitionId),
      ),
    ),
  ];

  // Which holders hold a photo. Existence only — the thumbnail is served by the
  // stable /api/photos/holders/[code] route, which signs per request. This page
  // is long-lived (an operator leaves it open), so an embedded signed URL would
  // expire in place. ADR 2026-07-17-stable-photo-routes.md.
  const photoDefs = await db
    .select({ id: fieldDefinitions.id })
    .from(fieldDefinitions)
    .where(
      and(
        inArray(fieldDefinitions.holderTypeId, holderTypeIds),
        eq(fieldDefinitions.fieldType, "photo"),
        eq(fieldDefinitions.isActive, true),
      ),
    );
  const photoDefIds = photoDefs.map((d) => d.id);

  // The holder type's system toggle, used by the per-row "force exit" switch.
  const presenceActions = await db
    .select({
      holderTypeId: actionDefinitions.holderTypeId,
      id: actionDefinitions.id,
    })
    .from(actionDefinitions)
    .where(
      and(
        inArray(actionDefinitions.holderTypeId, holderTypeIds),
        eq(actionDefinitions.actionType, "toggle"),
        eq(actionDefinitions.isSystem, true),
        eq(actionDefinitions.isActive, true),
      ),
    );
  const actionByHolderType = new Map(
    presenceActions.map((a) => [a.holderTypeId, a.id]),
  );

  // One pass over field_values for both the summary values and the photo flags.
  const wantedDefIds = [...new Set([...summaryDefIds, ...photoDefIds])];
  const valueRows =
    wantedDefIds.length > 0
      ? await db
          .select()
          .from(fieldValues)
          .where(
            and(
              inArray(fieldValues.holderId, holderIds),
              inArray(fieldValues.fieldDefinitionId, wantedDefIds),
            ),
          )
      : [];

  const photoDefIdSet = new Set(photoDefIds);
  const holdersWithPhoto = new Set<string>();
  const valueByKey = new Map<string, (typeof valueRows)[number]>();
  for (const row of valueRows) {
    valueByKey.set(`${row.holderId}:${row.fieldDefinitionId}`, row);
    // "Has a photo" means SOME active photo field of the holder holds a key —
    // the same condition the photo route uses to find one to serve.
    if (
      photoDefIdSet.has(row.fieldDefinitionId) &&
      typeof row.valueText === "string" &&
      row.valueText.length > 0
    ) {
      holdersWithPhoto.add(row.holderId);
    }
  }

  return rows.map((row): PresenceOccupant => {
    const defs = summaryConfig.get(row.holderTypeId) ?? [];
    const summaryFields = defs.map((def): PresenceSummaryField => {
      const fv = valueByKey.get(`${row.holderId}:${def.fieldDefinitionId}`);
      return {
        fieldDefinitionId: def.fieldDefinitionId,
        label: def.label,
        fieldType: def.fieldType as FieldType,
        value: fv ? extractValue(fv, def.fieldType as FieldType) : null,
      };
    });

    return {
      holderId: row.holderId,
      code: row.code,
      holderTypeId: row.holderTypeId,
      holderTypeName: row.holderTypeName,
      insideSince: row.insideSince,
      photoUrl: holdersWithPhoto.has(row.holderId)
        ? holderPhotoRoute(row.code, { updatedAt: row.holderUpdatedAt })
        : null,
      summaryFields,
      presenceActionDefinitionId: actionByHolderType.get(row.holderTypeId) ?? null,
    };
  });
}

/**
 * Map of `holderTypeId → system presence action id` for every holder type of this
 * tenant that has presence enabled.
 *
 * The dashboard ships it to the client so `feed-entries.ts` can flag a
 * locally-built row as a presence row, and so `ActiveHolderZone` knows which
 * auto-action to represent with `PresenceControl` instead of listing in the
 * auto-action summary.
 *
 * Derived from the SAME designation the server-side `isPresenceRowSql`
 * predicate uses — an action is presence when it targets its holder type's
 * `presence_field_definition_id` — so the client and server agree by
 * construction rather than by coincidence.
 *
 * @param tenantId - Tenant UUID.
 * @returns holderTypeId → actionDefinitionId. Empty when presence is unused.
 */
export async function getPresenceActionIdsByHolderType(
  tenantId: string,
): Promise<Record<string, string>> {
  const rows = await db
    .select({
      holderTypeId: holderTypes.id,
      actionDefinitionId: actionDefinitions.id,
    })
    .from(actionDefinitions)
    .innerJoin(holderTypes, eq(actionDefinitions.holderTypeId, holderTypes.id))
    .where(
      and(
        eq(holderTypes.tenantId, tenantId),
        eq(actionDefinitions.isActive, true),
        sql`${actionDefinitions.targetFieldDefinitionId} = ${holderTypes.presenceFieldDefinitionId}`,
      ),
    );

  const map: Record<string, string> = {};
  for (const row of rows) map[row.holderTypeId] = row.actionDefinitionId;
  return map;
}
