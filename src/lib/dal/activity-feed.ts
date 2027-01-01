/**
 * Activity Feed DAL
 *
 * Retrieves the operational dashboard activity feed for a tenant.
 *
 * Each feed entry is a unified view of:
 *   - Scan-only log entries (log_type = "scan") — holder was scanned, no field mutation.
 *   - Action log entries (log_type = "action") — a named action was executed.
 *
 * Field values configured as "summary fields" for the holder's type come from the
 * FROZEN SNAPSHOT each log row points at, so a row keeps reading as it did when
 * it was written. The live `field_values` join remains for rows written before
 * migration 0022, which have no snapshot and are never backfilled.
 *
 * The projection is shared with the client mirror in
 * `src/lib/dashboard/feed-entries.ts` (`projectSnapshotFields`). That is not
 * tidiness: the feed has two producers, and the last time they each derived a
 * display value independently one said "Presencia" where the other said
 * "Entrada".
 *
 * The holder CODE and holder type name stay live here, unlike `/history`. The feed
 * is a twenty-row operational window answering "what is at the door now", and
 * the code is what the operator reads off the holder in their hand.
 */

import { eq, and, desc, inArray, or, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  actionLogs,
  holders,
  holderTypes,
  actionDefinitions,
  holderTypeSummaryFields,
  fieldValues,
  fieldDefinitions,
} from "@/lib/db/schema";
import type { ActivityFeedEntry, ActivityFeedOptions, ActivityFeedSummaryField } from "./types";
import { extractValue } from "./field-values";
import { isPresenceRowSql } from "./presence";
import { readBooleanAfterValue, readCredentialBlocked, readScanLogId } from "./metadata-keys";
import { holderPhotoRoute } from "@/lib/storage/photo-routes";
import { loadSnapshotsForLogRows, projectSnapshotFields } from "@/lib/snapshots";
import type { SummaryFieldConfig } from "@/lib/snapshots";
import type { FieldType } from "./types";

/**
 * Get the activity feed for a tenant's operational dashboard.
 *
 * Returns unified log entries (scans + actions), newest first, enriched with:
 *   - holder code and holder type name (for display)
 *   - action name (for action entries)
 *   - summary field values (configured per holder type)
 *   - a thumbnail route for holders that have a photo
 *
 * Called on dashboard page load and on manual refresh only — the feed does not
 * poll. See `src/components/dashboard/ActivityFeed.tsx`.
 *
 * @param tenantId - Tenant UUID.
 * @param options  - Filtering and limit options.
 * @returns Ordered array of activity feed entries.
 */
export async function getActivityFeed(
  tenantId: string,
  options: ActivityFeedOptions = {},
): Promise<ActivityFeedEntry[]> {
  const limit = options.limit ?? 20;
  const includeScan = options.includeScanEntries !== false;
  const includeAction = options.includeActionEntries !== false;

  // Build log_type filter.
  //
  // This is a positive WHITELIST — scan and/or action, never "everything except
  // X" — which is what excludes `lifecycle` and `card_edit` rows from the feed.
  //
  // For `card_edit` that exclusion is PERMANENT, not a staging step for A2: the
  // feed is an operational surface answering "what is happening at the door
  // right now", and an administrator correcting a phone number in the office is
  // not a door event. It belongs in `/history`, which is the audit surface.
  //
  // Adding a log type to the feed therefore means adding it here deliberately,
  // and mirroring it in `src/lib/dashboard/feed-entries.ts`.
  const logTypeConditions: ReturnType<typeof eq>[] = [];
  if (includeScan) logTypeConditions.push(eq(actionLogs.logType, "scan"));
  if (includeAction) logTypeConditions.push(eq(actionLogs.logType, "action"));

  if (logTypeConditions.length === 0) return [];

  const logTypeFilter =
    logTypeConditions.length === 1
      ? logTypeConditions[0]
      : or(...logTypeConditions)!;

  // ── Step 1: Fetch log rows joined with holder + holderType + actionDefinition ──

  const rows = await db
    .select({
      id: actionLogs.id,
      logType: actionLogs.logType,
      holderId: actionLogs.holderId,
      holderCode: holders.code,
      holderTypeId: holders.holderTypeId,
      holderTypeName: holderTypes.name,
      // Cache-busting token for the photo route — the holder's own timestamp,
      // which an action never bumps and an edit always does.
      holderUpdatedAt: holders.updatedAt,
      actionDefinitionId: actionLogs.actionDefinitionId,
      actionName: actionDefinitions.name,
      executedAt: actionLogs.executedAt,
      executedBy: actionLogs.executedBy,
      metadata: actionLogs.metadata,
      // Derived from the join, not stored — see `isPresenceRowSql`.
      isPresence: isPresenceRowSql,
      // The frozen holder state this row observed. Null before migration 0022.
      holderSnapshotId: actionLogs.holderSnapshotId,
    })
    .from(actionLogs)
    .innerJoin(holders, eq(actionLogs.holderId, holders.id))
    .innerJoin(holderTypes, eq(holders.holderTypeId, holderTypes.id))
    .leftJoin(
      actionDefinitions,
      eq(actionLogs.actionDefinitionId, actionDefinitions.id),
    )
    .where(
      and(
        eq(actionLogs.tenantId, tenantId),
        logTypeFilter,
      ),
    )
    .orderBy(desc(actionLogs.executedAt))
    .limit(limit);

  if (rows.length === 0) return [];

  // ── Step 2: Collect unique holderTypeIds and holderIds for enrichment ──────────

  const holderTypeIds = [...new Set(rows.map((r) => r.holderTypeId))];
  const holderIds = [...new Set(rows.map((r) => r.holderId))];

  // ── Step 2b: Work out which holders have a primary photo ─────────────────────
  // The photo identifies the holder at a glance in the feed. The primary one is
  // the lowest-position active photo field of the holder's type; photo fields
  // need not be configured as summary fields.
  //
  // We only resolve EXISTENCE here, not a URL: the thumbnail is served by the
  // stable /api/photos/holders/[code] route, which signs per request. Signing
  // here instead would hand the client a URL that both expires in 15 minutes
  // and busts its own browser cache on every load.

  const photoFieldDefs = await db
    .select({ id: fieldDefinitions.id })
    .from(fieldDefinitions)
    .where(
      and(
        inArray(fieldDefinitions.holderTypeId, holderTypeIds),
        eq(fieldDefinitions.fieldType, "photo"),
        eq(fieldDefinitions.isActive, true),
      ),
    );

  // "Has a photo" means: some active photo field of this holder holds a key —
  // exactly the condition under which /api/photos/holders/[code] finds one to
  // serve. Do NOT narrow this to the lowest-position photo *definition*: a holder
  // carries no value row for a field left empty, so a holder type whose first
  // photo field is blank and whose second is filled would be marked photo-less
  // here while the route happily served the second one.
  const holdersWithPhoto = new Set<string>();
  const photoDefIds = photoFieldDefs.map((d) => d.id);

  if (photoDefIds.length > 0 && holderIds.length > 0) {
    const photoRows = await db
      .select({
        holderId: fieldValues.holderId,
        valueText: fieldValues.valueText,
      })
      .from(fieldValues)
      .where(
        and(
          inArray(fieldValues.holderId, holderIds),
          inArray(fieldValues.fieldDefinitionId, photoDefIds),
        ),
      );

    for (const row of photoRows) {
      if (typeof row.valueText === "string" && row.valueText.length > 0) {
        holdersWithPhoto.add(row.holderId);
      }
    }
  }

  // ── Step 3: Load configured summary field definitions per holder type ─────────
  // Photo fields are excluded: a photo's value is an object key, which the row
  // would print as raw text. The holder's photo is already shown as a thumbnail.
  // `getFeedSummaryFieldConfig` applies the same rule for the client-built
  // rows — the two must agree or a refresh will reshuffle the feed.

  const summaryFieldDefs = await db
    .select({
      holderTypeId: holderTypeSummaryFields.holderTypeId,
      fieldDefinitionId: holderTypeSummaryFields.fieldDefinitionId,
      label: fieldDefinitions.label,
      fieldType: fieldDefinitions.fieldType,
      position: holderTypeSummaryFields.position,
    })
    .from(holderTypeSummaryFields)
    .innerJoin(
      fieldDefinitions,
      eq(holderTypeSummaryFields.fieldDefinitionId, fieldDefinitions.id),
    )
    .where(
      and(
        eq(holderTypeSummaryFields.tenantId, tenantId),
        inArray(holderTypeSummaryFields.holderTypeId, holderTypeIds),
        ne(fieldDefinitions.fieldType, "photo"),
      ),
    )
    .orderBy(holderTypeSummaryFields.position);

  // Build map: holderTypeId → ordered summary field config. Same shape the client
  // mirror receives from `getFeedSummaryFieldConfig`, so both feed the SAME
  // `projectSnapshotFields`.
  const summaryDefsByHolderType = new Map<string, SummaryFieldConfig[]>();
  for (const def of summaryFieldDefs) {
    const existing = summaryDefsByHolderType.get(def.holderTypeId) ?? [];
    existing.push({
      fieldDefinitionId: def.fieldDefinitionId,
      label: def.label,
      fieldType: def.fieldType as FieldType,
    });
    summaryDefsByHolderType.set(def.holderTypeId, existing);
  }

  // ── Step 3b: Resolve the frozen state of every row, in ONE query ───────────
  // Distinct snapshots, not one per row: a holder scanned twenty times in this
  // window points at one snapshot, which is fetched once.
  const snapshots = await loadSnapshotsForLogRows(tenantId, rows);

  // ── Step 4: Load field values for all holders that have summary fields ────────

  // Collect all fieldDefinitionIds needed across all holder types
  const allFieldDefIds = [...new Set(summaryFieldDefs.map((d) => d.fieldDefinitionId))];

  let holderFieldValues: {
    holderId: string;
    fieldDefinitionId: string;
    valueText: string | null;
    valueNumber: number | null;
    valueBoolean: boolean | null;
    valueDate: Date | null;
    valueJson: unknown;
  }[] = [];

  // Only the holders whose rows resolved NO snapshot — i.e. rows written before
  // migration 0022. On a feed built entirely after it, this query never runs.
  const fallbackHolderIds = [
    ...new Set(
      rows
        .filter((r) => !r.holderSnapshotId || !snapshots.has(r.holderSnapshotId))
        .map((r) => r.holderId),
    ),
  ];

  if (allFieldDefIds.length > 0 && fallbackHolderIds.length > 0) {
    holderFieldValues = await db
      .select({
        holderId: fieldValues.holderId,
        fieldDefinitionId: fieldValues.fieldDefinitionId,
        valueText: fieldValues.valueText,
        valueNumber: fieldValues.valueNumber,
        valueBoolean: fieldValues.valueBoolean,
        valueDate: fieldValues.valueDate,
        valueJson: fieldValues.valueJson,
      })
      .from(fieldValues)
      .where(
        and(
          inArray(fieldValues.holderId, fallbackHolderIds),
          inArray(fieldValues.fieldDefinitionId, allFieldDefIds),
        ),
      );
  }

  // Build lookup map: "holderId:fieldDefId" → raw value row
  const fvMap = new Map<string, typeof holderFieldValues[0]>();
  for (const fv of holderFieldValues) {
    fvMap.set(`${fv.holderId}:${fv.fieldDefinitionId}`, fv);
  }

  // ── Step 5: Assemble ActivityFeedEntry array ──────────────────────────────

  return rows.map((row): ActivityFeedEntry => {
    const defs = summaryDefsByHolderType.get(row.holderTypeId) ?? [];
    const resolved = row.holderSnapshotId
      ? (snapshots.get(row.holderSnapshotId) ?? null)
      : null;

    /** The live join, unchanged — the only thing serving pre-0022 rows. */
    const liveSummaryFields = (): ActivityFeedSummaryField[] =>
      defs.map((def) => {
        const fv = fvMap.get(`${row.holderId}:${def.fieldDefinitionId}`);
        const value = fv
          ? extractValue(
              {
                valueText: fv.valueText,
                valueNumber: fv.valueNumber,
                valueBoolean: fv.valueBoolean,
                valueDate: fv.valueDate,
                valueJson: fv.valueJson,
              } as Parameters<typeof extractValue>[0],
              def.fieldType as Parameters<typeof extractValue>[1],
            )
          : null;

        return {
          fieldDefinitionId: def.fieldDefinitionId,
          label: def.label,
          fieldType: def.fieldType as ActivityFeedSummaryField["fieldType"],
          value,
        };
      });

    // The values a SCAN row shows are the ones the operator's scan observed —
    // BEFORE the auto-actions it triggered ran, because `logScanEntry` freezes
    // the state first. The client mirror must do the same or the numbers will
    // change under the operator on the next Refrescar.
    const summaryFields: ActivityFeedSummaryField[] = resolved
      ? projectSnapshotFields(resolved.payload, defs)
      : liveSummaryFields();

    return {
      id: row.id,
      logType: row.logType,
      holderId: row.holderId,
      holderCode: row.holderCode,
      holderTypeName: row.holderTypeName,
      holderTypeId: row.holderTypeId,
      actionDefinitionId: row.actionDefinitionId,
      actionName: row.actionName ?? null,
      holderPhotoUrl: holdersWithPhoto.has(row.holderId)
        ? holderPhotoRoute(row.holderCode, { updatedAt: row.holderUpdatedAt })
        : null,
      executedAt: row.executedAt,
      executedBy: row.executedBy,
      metadata: row.metadata,
      operatorOverride:
        (row.metadata as Record<string, unknown> | null)?.operator_override === true,
      credentialBlocked: row.logType === "scan" && readCredentialBlocked(row.metadata),
      // Projected out of metadata here so `groupFeedRows` reads a typed field
      // rather than casting jsonb at render time. The client mirror sets the
      // same three fields directly — see `feed-entries.ts`.
      scanLogId: readScanLogId(row.metadata),
      isPresence: row.isPresence === true,
      presenceAfterValue: row.isPresence === true
        ? readBooleanAfterValue(row.metadata)
        : null,
      summaryFields,
    };
  });
}
