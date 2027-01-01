/**
 * Holder Types DAL
 *
 * CRUD operations for holder type templates.
 * Holder types define the schema (field definitions + action definitions)
 * that holders of this type will follow.
 */

import { eq, and, asc, desc, count, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  holderTypes,
  holders,
  fieldDefinitions,
  user,
} from "@/lib/db/schema";
import { NotFoundError } from "./errors";
import { tenantHolderTypesNotArchived, onlyArchived } from "./scopes";
import { addFieldDefinition } from "./field-definitions";
import { getActionsForHolderType } from "./actions";
import { getScanValidationsByHolderType } from "./scan-validations";
import type {
  HolderType,
  CreateHolderTypeInput,
  UpdateHolderTypeInput,
  HolderTypeWithFields,
  HolderTypeWithFullSchema,
  FieldDefinition,
  ArchivedHolderTypeListItem,
} from "./types";

/**
 * Create a new holder type for a tenant.
 *
 * Optionally accepts initial field definitions which are created
 * alongside the holder type. Because neon-http doesn't support interactive
 * transactions, fields are inserted sequentially after the holder type.
 *
 * @param tenantId - The owning tenant UUID.
 * @param data     - Holder type creation payload, optionally including field definitions.
 * @returns The newly created holder type row.
 */
export async function createHolderType(
  tenantId: string,
  data: CreateHolderTypeInput,
): Promise<HolderTypeWithFields> {
  const [holderType] = await db
    .insert(holderTypes)
    .values({
      tenantId,
      name: data.name,
      description: data.description ?? null,
    })
    .returning();

  // Create initial field definitions if provided.
  const fds: FieldDefinition[] = [];
  if (data.fieldDefinitions?.length) {
    for (let i = 0; i < data.fieldDefinitions.length; i++) {
      const fdInput = data.fieldDefinitions[i];
      const fd = await addFieldDefinition(holderType.id, {
        ...fdInput,
        position: fdInput.position ?? i,
      });
      fds.push(fd);
    }
  }

  return { ...holderType, fieldDefinitions: fds };
}

/**
 * Get a holder type by ID with its active field definitions.
 *
 * Always scoped to a tenant for multi-tenant isolation.
 *
 * @param id       - Holder type UUID.
 * @param tenantId - Tenant UUID.
 * @returns The holder type with active field definitions sorted by position.
 * @throws {NotFoundError} If no holder type matches within the tenant.
 */
export async function getHolderTypeById(
  id: string,
  tenantId: string,
): Promise<HolderTypeWithFields> {
  const [holderType] = await db
    .select()
    .from(holderTypes)
    .where(and(eq(holderTypes.id, id), eq(holderTypes.tenantId, tenantId)))
    .limit(1);

  if (!holderType) {
    throw new NotFoundError("HolderType", id);
  }

  const fds = await db
    .select()
    .from(fieldDefinitions)
    .where(
      and(
        eq(fieldDefinitions.holderTypeId, id),
        eq(fieldDefinitions.isActive, true),
      ),
    )
    .orderBy(asc(fieldDefinitions.position));

  return { ...holderType, fieldDefinitions: fds };
}

/**
 * Get a holder type with its full schema: field definitions + action definitions.
 *
 * @param id       - Holder type UUID.
 * @param tenantId - Tenant UUID.
 * @returns The holder type with active field and action definitions.
 * @throws {NotFoundError} If no holder type matches within the tenant.
 */
export async function getHolderTypeWithFullSchema(
  id: string,
  tenantId: string,
): Promise<HolderTypeWithFullSchema> {
  const holderType = await getHolderTypeById(id, tenantId);

  const [actionDefinitions, scanValidations] = await Promise.all([
    getActionsForHolderType(id, tenantId),
    getScanValidationsByHolderType(id, tenantId),
  ]);

  return { ...holderType, actionDefinitions, scanValidations };
}

/**
 * Update a holder type's mutable descriptive fields (name, description).
 *
 * `status` is deliberately NOT settable here — every lifecycle transition goes
 * through `src/lib/server/lifecycle/holder-types.ts`, which validates the
 * transition, keeps the trash metadata coherent and cascades to holders.
 *
 * @param id       - Holder type UUID.
 * @param tenantId - Tenant UUID for multi-tenant isolation.
 * @param data     - Partial update payload.
 * @returns The updated holder type row.
 * @throws {NotFoundError} If no holder type matches within the tenant.
 */
export async function updateHolderType(
  id: string,
  tenantId: string,
  data: UpdateHolderTypeInput,
): Promise<HolderType> {
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (data.name !== undefined) set.name = data.name;
  if (data.description !== undefined) set.description = data.description;

  const [updated] = await db
    .update(holderTypes)
    .set(set)
    .where(and(eq(holderTypes.id, id), eq(holderTypes.tenantId, tenantId)))
    .returning();

  if (!updated) {
    throw new NotFoundError("HolderType", id);
  }

  return updated;
}

/**
 * List a tenant's holder types for management views.
 *
 * Excludes archived (trashed) types. `inactive` types ARE included: they are
 * operationally switched off, not deleted.
 *
 * Note: before the lifecycle migration this returned only `is_active = true`
 * rows, so deactivated types were hidden entirely. They are now visible, which
 * is the intended semantics of the three-state model. See ADR
 * 2026-07-17-card-lifecycle-archiving.md.
 *
 * @param tenantId - Tenant UUID.
 * @returns Array of non-archived holder types ordered by name.
 */
export async function listHolderTypes(tenantId: string): Promise<HolderType[]> {
  return db
    .select()
    .from(holderTypes)
    .where(tenantHolderTypesNotArchived(tenantId))
    .orderBy(asc(holderTypes.name));
}

/**
 * List a tenant's archived (trashed) holder types for the "Archived" view (phase 4).
 *
 * Returns only `status = 'archived'` types, newest first, each resolved to the
 * display name of whoever archived it (LEFT join — `archived_by` is
 * `ON DELETE SET NULL`, so the actor may be gone) and to `holderCount`: how many
 * holders a hard delete of the type would cascade away. For an archived type every
 * one of its holders is archived too (individual restore is blocked while the type
 * is in the trash), so the count is simply every holder of the type.
 *
 * @param tenantId - Tenant UUID (scopes the query).
 * @returns Archived holder types, ordered by archive time (most recent first).
 */
export async function listArchivedHolderTypes(
  tenantId: string,
): Promise<ArchivedHolderTypeListItem[]> {
  const rows = await db
    .select({
      id: holderTypes.id,
      name: holderTypes.name,
      archivedAt: holderTypes.archivedAt,
      archivedByName: user.name,
    })
    .from(holderTypes)
    .leftJoin(user, eq(holderTypes.archivedBy, user.id))
    .where(and(eq(holderTypes.tenantId, tenantId), onlyArchived(holderTypes.status)))
    .orderBy(desc(holderTypes.archivedAt));

  if (rows.length === 0) return [];

  // One grouped count for the cascade size of every listed type (avoids N+1).
  const typeIds = rows.map((r) => r.id);
  const counts = await db
    .select({ holderTypeId: holders.holderTypeId, total: count() })
    .from(holders)
    .where(and(eq(holders.tenantId, tenantId), inArray(holders.holderTypeId, typeIds)))
    .groupBy(holders.holderTypeId);

  const countByType = new Map(counts.map((c) => [c.holderTypeId, c.total]));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    holderCount: countByType.get(r.id) ?? 0,
    // Non-null for archived rows, guaranteed by holder_types_archive_metadata_ck.
    archivedAt: r.archivedAt as Date,
    archivedByName: r.archivedByName ?? null,
  }));
}
