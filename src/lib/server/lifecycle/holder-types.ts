/**
 * Holder type lifecycle transitions.
 *
 * Holder types are NOT audited: a transition only bumps `updated_at`. Their holders
 * ARE audited — archiving a type writes one `lifecycle` row per cascaded holder.
 *
 * ## Atomicity
 *
 * Archiving/restoring a holder type touches two tables and must not half-apply.
 * The Neon HTTP driver has no interactive transactions, so both writes plus the
 * audit rows are expressed as a SINGLE data-modifying CTE — one statement, one
 * implicit Postgres transaction.
 *
 * Note on CTE visibility: all sub-statements of a CTE see the same snapshot, so
 * the `holders` UPDATE reads each holder's pre-archive status correctly even though
 * the `holder_types` UPDATE runs in the same statement.
 *
 * ## Authorization
 *
 * No role checks here — the Server Actions in `src/lib/actions/lifecycle.ts` run
 * `requireMaster()` first. Holder type mutations are master-only across the whole
 * project, and archiving one cascades to every holder of that type.
 */

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { holderTypes } from "@/lib/db/schema";
import { NotFoundError, ForbiddenOperationError } from "@/lib/dal/errors";
import type { HolderType, LifecycleStatus } from "@/lib/dal/types";
import {
  assertTransitionAllowed,
  assertCanRestore,
} from "./state-machine";
import type { LifecycleActor } from "./holders";

/** Result of a cascading holder type transition. */
export interface HolderTypeCascadeResult {
  holderType: HolderType;
  /** How many holders the cascade touched. */
  affectedHolders: number;
}

/**
 * Fetch a holder type by id within a tenant, or throw.
 * Does not filter by status — lifecycle operations address archived rows too.
 */
async function requireHolderType(
  holderTypeId: string,
  tenantId: string,
): Promise<HolderType> {
  const [row] = await db
    .select()
    .from(holderTypes)
    .where(and(eq(holderTypes.id, holderTypeId), eq(holderTypes.tenantId, tenantId)))
    .limit(1);

  if (!row) throw new NotFoundError("HolderType", holderTypeId);
  return row;
}

/**
 * Apply a non-cascading status change to a holder type.
 * Used by activate / deactivate, which do not touch holders.
 *
 * @param expected - Status the row must still hold (concurrency guard).
 */
async function applyHolderTypeTransition(
  holderTypeId: string,
  actor: LifecycleActor,
  status: LifecycleStatus,
  expected: LifecycleStatus,
): Promise<HolderType> {
  const [updated] = await db
    .update(holderTypes)
    .set({
      status,
      archivedAt: null,
      archivedBy: null,
      statusBeforeArchive: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(holderTypes.id, holderTypeId),
        eq(holderTypes.tenantId, actor.tenantId),
        eq(holderTypes.status, expected),
      ),
    )
    .returning();

  if (!updated) {
    throw new ForbiddenOperationError(
      `HolderType ${holderTypeId} changed status concurrently; the transition was not applied. Retry.`,
    );
  }
  return updated;
}

/**
 * Switch a holder type back on: inactive → active.
 * Does not touch its holders.
 *
 * @throws {ValidationError} If it is not inactive (archived types must be restored).
 */
export async function activateHolderType(
  holderTypeId: string,
  actor: LifecycleActor,
): Promise<HolderType> {
  const type = await requireHolderType(holderTypeId, actor.tenantId);
  assertTransitionAllowed("activate", type.status, "HolderType");
  return applyHolderTypeTransition(holderTypeId, actor, "active", type.status);
}

/**
 * Switch a holder type off: active → inactive.
 * Does not touch its holders — this is an operational switch, not the trash.
 *
 * @throws {ValidationError} If it is not active.
 */
export async function deactivateHolderType(
  holderTypeId: string,
  actor: LifecycleActor,
): Promise<HolderType> {
  const type = await requireHolderType(holderTypeId, actor.tenantId);
  assertTransitionAllowed("deactivate", type.status, "HolderType");
  return applyHolderTypeTransition(holderTypeId, actor, "inactive", type.status);
}

/**
 * Move a holder type to the trash and cascade to all of its live holders.
 *
 * Each cascaded holder records `archived_via_type_id = holderTypeId` so that
 * restoring the type revives exactly these and leaves individually-archived
 * holders in the trash. Holders already archived are skipped — their own
 * `status_before_archive` must not be overwritten.
 *
 * @returns The archived holder type and how many holders were cascaded.
 * @throws {ValidationError} If the type is already archived.
 */
export async function archiveHolderType(
  holderTypeId: string,
  actor: LifecycleActor,
): Promise<HolderTypeCascadeResult> {
  const type = await requireHolderType(holderTypeId, actor.tenantId);
  assertTransitionAllowed("archive", type.status, "HolderType");

  const now = new Date();

  const result = await db.execute<{ affected_holders: number }>(sql`
    WITH archived_type AS (
      UPDATE holder_types SET
        status                = 'archived'::lifecycle_status,
        status_before_archive = status,
        archived_at           = ${now},
        archived_by           = ${actor.userId},
        updated_at            = now()
      WHERE id = ${holderTypeId}::uuid
        AND tenant_id = ${actor.tenantId}::uuid
        AND status = ${type.status}::lifecycle_status
      RETURNING id
    ), archived_holders AS (
      UPDATE holders SET
        status                = 'archived'::lifecycle_status,
        status_before_archive = status,
        archived_at           = ${now},
        archived_by           = ${actor.userId},
        archived_via_type_id  = ${holderTypeId}::uuid,
        updated_at            = now()
      WHERE holder_type_id IN (SELECT id FROM archived_type)
        AND tenant_id = ${actor.tenantId}::uuid
        AND status <> 'archived'::lifecycle_status
      RETURNING id, status_before_archive
    ), logged AS (
      INSERT INTO action_logs (tenant_id, holder_id, log_type, executed_by, metadata)
      SELECT
        ${actor.tenantId}::uuid,
        archived_holders.id,
        'lifecycle',
        ${actor.userId},
        jsonb_build_object(
          'from', archived_holders.status_before_archive,
          'to', 'archived',
          'transition', 'archive',
          'cascaded_from_card_type_id', ${holderTypeId}::text
        )
      FROM archived_holders
    )
    SELECT count(*)::int AS affected_holders FROM archived_holders
  `);

  const affectedHolders = result.rows[0]?.affected_holders ?? 0;
  const updated = await requireHolderType(holderTypeId, actor.tenantId);

  if (updated.status !== "archived") {
    throw new ForbiddenOperationError(
      `HolderType ${holderTypeId} changed status concurrently; the transition was not applied. Retry.`,
    );
  }

  return { holderType: updated, affectedHolders };
}

/**
 * Restore a holder type from the trash, plus exactly the holders it dragged in.
 *
 * Holders archived individually (`archived_via_type_id IS NULL`) stay archived —
 * they were put in the trash on purpose and must not be resurrected by a
 * type-level restore.
 *
 * @returns The restored holder type and how many holders were revived.
 * @throws {ValidationError} If the type is not archived.
 */
export async function restoreHolderType(
  holderTypeId: string,
  actor: LifecycleActor,
): Promise<HolderTypeCascadeResult> {
  const type = await requireHolderType(holderTypeId, actor.tenantId);
  const restoreTo = assertCanRestore(
    type.status,
    type.statusBeforeArchive,
    "HolderType",
  );

  const result = await db.execute<{ affected_holders: number }>(sql`
    WITH restored_type AS (
      UPDATE holder_types SET
        status                = ${restoreTo}::lifecycle_status,
        status_before_archive = NULL,
        archived_at           = NULL,
        archived_by           = NULL,
        updated_at            = now()
      WHERE id = ${holderTypeId}::uuid
        AND tenant_id = ${actor.tenantId}::uuid
        AND status = 'archived'::lifecycle_status
      RETURNING id
    ), restored_holders AS (
      UPDATE holders SET
        status                = status_before_archive,
        status_before_archive = NULL,
        archived_at           = NULL,
        archived_by           = NULL,
        archived_via_type_id  = NULL,
        updated_at            = now()
      WHERE holder_type_id IN (SELECT id FROM restored_type)
        AND tenant_id = ${actor.tenantId}::uuid
        AND status = 'archived'::lifecycle_status
        AND archived_via_type_id = ${holderTypeId}::uuid
      RETURNING id, status AS restored_to
    ), logged AS (
      INSERT INTO action_logs (tenant_id, holder_id, log_type, executed_by, metadata)
      SELECT
        ${actor.tenantId}::uuid,
        restored_holders.id,
        'lifecycle',
        ${actor.userId},
        jsonb_build_object(
          'from', 'archived',
          'to', restored_holders.restored_to,
          'transition', 'restore',
          'cascaded_from_card_type_id', ${holderTypeId}::text
        )
      FROM restored_holders
    )
    SELECT count(*)::int AS affected_holders FROM restored_holders
  `);

  const affectedHolders = result.rows[0]?.affected_holders ?? 0;
  const updated = await requireHolderType(holderTypeId, actor.tenantId);

  if (updated.status === "archived") {
    throw new ForbiddenOperationError(
      `HolderType ${holderTypeId} changed status concurrently; the transition was not applied. Retry.`,
    );
  }

  return { holderType: updated, affectedHolders };
}
