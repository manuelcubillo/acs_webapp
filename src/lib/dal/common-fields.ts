/**
 * Common Fields DAL
 *
 * Computes the "common" field definitions across one or more holder types.
 * A field is "common" when it appears with the same name + fieldType in
 * ALL selected holder types.
 *
 * Used by FieldFilterBuilder when multiple holder types are selected, so that
 * field-level filters can target the same logical field across types using
 * an IN clause over multiple fieldDefinitionIds.
 */

import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { fieldDefinitions } from "@/lib/db/schema";
import { holderTypeInTenant } from "./tenant-scope";
import type { CommonFieldDefinition } from "./types";

/**
 * Returns field definitions that are common across ALL given holder types:
 * fields whose name + fieldType pair appears in every selected holder type.
 * Photo fields are excluded (not filterable).
 *
 * - If one holder type is given: returns all its active filterable fields
 *   (equivalent to getFilterableFieldDefinitions but returns CommonFieldDefinition shape).
 * - If multiple: only fields present in ALL selected holder types are returned.
 *
 * The returned fieldDefinitionIds array contains the UUID for each holder type,
 * in the same order as holderTypeIds. The first ID matches holderTypeIds[0], etc.
 *
 * @param holderTypeIds - One or more holder type UUIDs.
 * @param tenantId    - Tenant UUID from the authenticated session.
 * @returns Common field definitions with per-holder-type IDs. A holder type of
 *   another tenant contributes no field, exactly like a non-existent one, so
 *   the intersection it takes part in comes back empty.
 */
export async function getCommonFieldDefinitions(
  holderTypeIds: string[],
  tenantId: string,
): Promise<CommonFieldDefinition[]> {
  if (holderTypeIds.length === 0) return [];

  const rows = await db
    .select({
      id: fieldDefinitions.id,
      name: fieldDefinitions.name,
      label: fieldDefinitions.label,
      fieldType: fieldDefinitions.fieldType,
      validationRules: fieldDefinitions.validationRules,
      holderTypeId: fieldDefinitions.holderTypeId,
      position: fieldDefinitions.position,
      isSystem: fieldDefinitions.isSystem,
    })
    .from(fieldDefinitions)
    .where(
      and(
        inArray(fieldDefinitions.holderTypeId, holderTypeIds),
        eq(fieldDefinitions.isActive, true),
        holderTypeInTenant(fieldDefinitions.holderTypeId, tenantId),
      ),
    )
    .orderBy(fieldDefinitions.position);

  // Exclude photo fields (not searchable)
  const filterable = rows.filter((r) => r.fieldType !== "photo");

  // Group by "name:fieldType" — the logical field identity across holder types
  type GroupEntry = {
    name: string;
    label: string;
    fieldType: string;
    validationRules: unknown | null;
    isSystem: boolean;
    // Map from holderTypeId → { id, position }
    byHolderType: Map<string, { id: string; position: number }>;
  };

  const groups = new Map<string, GroupEntry>();
  for (const row of filterable) {
    const key = `${row.name}:${row.fieldType}`;
    const existing = groups.get(key);
    if (existing) {
      existing.byHolderType.set(row.holderTypeId, { id: row.id, position: row.position });
    } else {
      groups.set(key, {
        name: row.name,
        label: row.label,
        fieldType: row.fieldType,
        validationRules: row.validationRules,
        isSystem: row.isSystem,
        byHolderType: new Map([[row.holderTypeId, { id: row.id, position: row.position }]]),
      });
    }
  }

  const result: CommonFieldDefinition[] = [];
  for (const [, group] of groups) {
    // Only include fields that appear in ALL selected holder types
    if (!holderTypeIds.every((id) => group.byHolderType.has(id))) continue;

    // fieldDefinitionIds preserves holderTypeIds order so callers can index by position
    const fieldDefinitionIds = holderTypeIds.map((ctId) => group.byHolderType.get(ctId)!.id);

    result.push({
      name: group.name,
      label: group.label,
      fieldType: group.fieldType as CommonFieldDefinition["fieldType"],
      validationRules: group.validationRules,
      fieldDefinitionIds,
      isSystem: group.isSystem,
    });
  }

  // Sort by the position of the first holder type's field (stable ordering)
  result.sort((a, b) => {
    const aPos = groups.get(`${a.name}:${a.fieldType}`)?.byHolderType.get(holderTypeIds[0])?.position ?? 0;
    const bPos = groups.get(`${b.name}:${b.fieldType}`)?.byHolderType.get(holderTypeIds[0])?.position ?? 0;
    return aPos - bPos;
  });

  return result;
}
