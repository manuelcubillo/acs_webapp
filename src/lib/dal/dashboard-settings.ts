/**
 * Dashboard Settings DAL
 *
 * Per-tenant operational dashboard configuration.
 * One row per tenant (upserted on save — never inserted twice).
 *
 * Also manages holder_type_summary_fields: the fields displayed inline on
 * each activity feed entry for quick holder identification.
 */

import { eq, and, asc, ne, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  dashboardSettings,
  holderTypeSummaryFields,
  fieldDefinitions,
} from "@/lib/db/schema";
import { assertHolderTypeInTenant, holderTypeInTenant } from "./tenant-scope";
import type {
  DashboardSettings,
  HolderTypeSummaryField,
  FeedSummaryFieldConfig,
  UpsertDashboardSettingsInput,
  SetHolderTypeSummaryFieldsInput,
} from "./types";

// ─── Dashboard Settings ───────────────────────────────────────────────────────

/**
 * Get dashboard settings for a tenant.
 * Returns null if no settings row exists yet (caller should use defaults).
 *
 * @param tenantId - Tenant UUID.
 */
export async function getDashboardSettings(
  tenantId: string,
): Promise<DashboardSettings | null> {
  const [row] = await db
    .select()
    .from(dashboardSettings)
    .where(eq(dashboardSettings.tenantId, tenantId))
    .limit(1);

  return row ?? null;
}

/**
 * Upsert dashboard settings for a tenant.
 * Creates the row if it doesn't exist; merges supplied fields otherwise.
 *
 * @param tenantId - Tenant UUID.
 * @param input    - Settings fields to set.
 * @returns The resulting (created or updated) settings row.
 */
export async function upsertDashboardSettings(
  tenantId: string,
  input: UpsertDashboardSettingsInput,
): Promise<DashboardSettings> {
  const now = new Date();

  const [row] = await db
    .insert(dashboardSettings)
    .values({
      tenantId,
      feedLimit: input.feedLimit ?? 20,
      showScanEntries: input.showScanEntries ?? true,
      showActionEntries: input.showActionEntries ?? true,
      allowOverrideOnError: input.allowOverrideOnError ?? false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [dashboardSettings.tenantId],
      set: {
        ...(input.feedLimit !== undefined && { feedLimit: input.feedLimit }),
        ...(input.showScanEntries !== undefined && { showScanEntries: input.showScanEntries }),
        ...(input.showActionEntries !== undefined && { showActionEntries: input.showActionEntries }),
        ...(input.allowOverrideOnError !== undefined && { allowOverrideOnError: input.allowOverrideOnError }),
        updatedAt: now,
      },
    })
    .returning();

  return row;
}

// ─── Holder Type Summary Fields ─────────────────────────────────────────────────

/**
 * Get the configured summary fields for a holder type, ordered by position.
 *
 * @param holderTypeId - Holder type UUID.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @returns Ordered list of summary field rows; empty when the holder type belongs
 *   to another tenant.
 */
export async function getSummaryFieldsForHolderType(
  holderTypeId: string,
  tenantId: string,
): Promise<HolderTypeSummaryField[]> {
  return db
    .select()
    .from(holderTypeSummaryFields)
    .where(
      and(
        eq(holderTypeSummaryFields.holderTypeId, holderTypeId),
        eq(holderTypeSummaryFields.tenantId, tenantId),
      ),
    )
    .orderBy(asc(holderTypeSummaryFields.position));
}

/**
 * Get summary fields for multiple holder types in a single query.
 * Returns a map keyed by holderTypeId for efficient lookup.
 *
 * @param holderTypeIds - Array of holder type UUIDs.
 * @param tenantId    - Tenant UUID (for security scoping).
 * @returns Map of holderTypeId → sorted summary field rows.
 */
export async function getSummaryFieldsForHolderTypes(
  holderTypeIds: string[],
  tenantId: string,
): Promise<Map<string, HolderTypeSummaryField[]>> {
  if (holderTypeIds.length === 0) return new Map();

  const rows = await db
    .select()
    .from(holderTypeSummaryFields)
    .where(
      and(
        eq(holderTypeSummaryFields.tenantId, tenantId),
        inArray(holderTypeSummaryFields.holderTypeId, holderTypeIds),
      ),
    )
    .orderBy(asc(holderTypeSummaryFields.holderTypeId), asc(holderTypeSummaryFields.position));

  const map = new Map<string, HolderTypeSummaryField[]>();
  for (const row of rows) {
    const existing = map.get(row.holderTypeId) ?? [];
    existing.push(row);
    map.set(row.holderTypeId, existing);
  }
  return map;
}

/**
 * Summary field configuration for every holder type of a tenant, shipped to the
 * dashboard client at page load.
 *
 * The dashboard builds the feed rows for its own scans locally instead of
 * re-querying the server (see `src/lib/dashboard/feed-entries.ts`). The values
 * arrive with the scan; only this selection — which fields, in what order, and
 * how to label them — has to be sent ahead of time. It is small and static.
 *
 * `label` and `fieldType` are included rather than resolved client-side from
 * the holder: a holder carries no field value row for a field left empty, so the
 * client would silently drop a configured-but-empty summary field that the
 * server-built feed renders as "—".
 *
 * Photo fields are excluded, mirroring `getActivityFeed`. The feed shows a
 * holder's photo as a thumbnail; a photo's *value* is an object key, which the
 * row would print as raw text.
 *
 * @param tenantId - Tenant UUID.
 * @returns Map of holderTypeId → ordered summary field config.
 */
export async function getFeedSummaryFieldConfig(
  tenantId: string,
): Promise<Map<string, FeedSummaryFieldConfig[]>> {
  const rows = await db
    .select({
      holderTypeId: holderTypeSummaryFields.holderTypeId,
      fieldDefinitionId: holderTypeSummaryFields.fieldDefinitionId,
      label: fieldDefinitions.label,
      fieldType: fieldDefinitions.fieldType,
    })
    .from(holderTypeSummaryFields)
    .innerJoin(
      fieldDefinitions,
      eq(holderTypeSummaryFields.fieldDefinitionId, fieldDefinitions.id),
    )
    .where(
      and(
        eq(holderTypeSummaryFields.tenantId, tenantId),
        ne(fieldDefinitions.fieldType, "photo"),
      ),
    )
    .orderBy(asc(holderTypeSummaryFields.position));

  const map = new Map<string, FeedSummaryFieldConfig[]>();
  for (const row of rows) {
    const existing = map.get(row.holderTypeId) ?? [];
    existing.push({
      fieldDefinitionId: row.fieldDefinitionId,
      label: row.label,
      fieldType: row.fieldType,
    });
    map.set(row.holderTypeId, existing);
  }
  return map;
}

/**
 * Replace the summary fields for a holder type with a new ordered list.
 * Deletes the tenant's existing rows for the holder type, then inserts the new ones.
 *
 * @param holderTypeId - Holder type UUID.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @param input      - New ordered list of field definition IDs.
 * @returns The newly created summary field rows.
 * @throws {NotFoundError} If the holder type does not exist within the tenant.
 */
export async function setHolderTypeSummaryFields(
  holderTypeId: string,
  tenantId: string,
  input: SetHolderTypeSummaryFieldsInput,
): Promise<HolderTypeSummaryField[]> {
  await assertHolderTypeInTenant(holderTypeId, tenantId);

  // Validate that all specified fields belong to this holder type and are active.
  if (input.fieldDefinitionIds.length > 0) {
    const fields = await db
      .select({ id: fieldDefinitions.id })
      .from(fieldDefinitions)
      .where(
        and(
          eq(fieldDefinitions.holderTypeId, holderTypeId),
          eq(fieldDefinitions.isActive, true),
          holderTypeInTenant(fieldDefinitions.holderTypeId, tenantId),
        ),
      );

    const validIds = new Set(fields.map((f) => f.id));
    for (const fid of input.fieldDefinitionIds) {
      if (!validIds.has(fid)) {
        throw new Error(
          `Field definition "${fid}" does not belong to holder type "${holderTypeId}" or is inactive.`,
        );
      }
    }
  }

  // NOTE: neon-http does not support interactive transactions (db.transaction).
  // Operations are performed sequentially. The delete + insert is not atomic,
  // but this is acceptable for settings updates which are low-frequency and
  // admin-only. Use the WebSocket driver if atomicity is required.

  // Delete the tenant's existing summary fields for this holder type.
  await db
    .delete(holderTypeSummaryFields)
    .where(
      and(
        eq(holderTypeSummaryFields.holderTypeId, holderTypeId),
        eq(holderTypeSummaryFields.tenantId, tenantId),
      ),
    );

  if (input.fieldDefinitionIds.length === 0) return [];

  // Insert new ones in order.
  const rows = await db
    .insert(holderTypeSummaryFields)
    .values(
      input.fieldDefinitionIds.map((fid, idx) => ({
        tenantId,
        holderTypeId,
        fieldDefinitionId: fid,
        position: idx,
      })),
    )
    .returning();

  return rows;
}
