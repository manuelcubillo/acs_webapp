/**
 * Holder lifecycle transitions.
 *
 * Each function validates the transition against the state machine, applies it,
 * and writes an audit row to `action_logs` (log_type = 'lifecycle').
 *
 * ## Atomicity
 *
 * The Neon HTTP driver has no interactive transactions, so every transition is
 * expressed as a SINGLE SQL statement using a data-modifying CTE. One statement
 * is one implicit transaction in Postgres, so the status change and its audit
 * row commit together or not at all — real atomicity without changing driver.
 *
 * ## Authorization
 *
 * These functions do NOT check roles: they are the service layer. The Server
 * Actions in `src/lib/actions/lifecycle.ts` run `requireAdmin()` first, per the
 * project convention that guards live at the action boundary.
 */

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { holders, holderTypes } from "@/lib/db/schema";
import { NotFoundError, ForbiddenOperationError } from "@/lib/dal/errors";
import type { Holder, LifecycleStatus } from "@/lib/dal/types";
import {
  assertTransitionAllowed,
  assertCanRestore,
  targetStatus,
} from "./state-machine";

/** Who is performing the transition. */
export interface LifecycleActor {
  /** Better Auth user id (text, not uuid). */
  userId: string;
  /** Tenant the actor operates in — always from the session, never from input. */
  tenantId: string;
}

/** Metadata recorded on every lifecycle audit row. */
interface LifecycleLogMeta {
  from: LifecycleStatus;
  to: LifecycleStatus;
  transition: string;
  /** Set when the holder was archived/restored as part of a holder type cascade. */
  cascaded_from_card_type_id?: string;
}

/**
 * Fetch a holder by id within a tenant, or throw.
 * Deliberately does not filter by status — lifecycle operations must be able to
 * address archived rows.
 */
async function requireHolder(holderId: string, tenantId: string): Promise<Holder> {
  const [holder] = await db
    .select()
    .from(holders)
    .where(and(eq(holders.id, holderId), eq(holders.tenantId, tenantId)))
    .limit(1);

  if (!holder) throw new NotFoundError("Holder", holderId);
  return holder;
}

/**
 * Apply a status change to one holder and audit it, in a single statement.
 *
 * @param holderId   - Holder UUID (already verified to belong to the tenant).
 * @param actor    - Who is acting.
 * @param set      - The column assignments for the new state.
 * @param meta     - Audit metadata (from / to / transition).
 * @param expected - The status the row must still hold, guarding against a
 *                   concurrent transition between our read and our write.
 * @returns The updated holder row.
 * @throws {ForbiddenOperationError} If the row changed status concurrently.
 */
async function applyHolderTransition(
  holderId: string,
  actor: LifecycleActor,
  set: {
    status: LifecycleStatus;
    archivedAt: Date | null;
    archivedBy: string | null;
    statusBeforeArchive: LifecycleStatus | null;
    archivedViaTypeId: string | null;
  },
  meta: LifecycleLogMeta,
  expected: LifecycleStatus,
): Promise<Holder> {
  // Raw SQL returns snake_case columns, so the CTE only reports how many rows it
  // touched; the row itself is re-read through Drizzle below to get a properly
  // typed `Holder`. The re-read is safe: the statement has already committed.
  const result = await db.execute<{ affected: number }>(sql`
    WITH updated AS (
      UPDATE holders SET
        status                = ${set.status}::lifecycle_status,
        archived_at           = ${set.archivedAt},
        archived_by           = ${set.archivedBy},
        status_before_archive = ${set.statusBeforeArchive}::lifecycle_status,
        archived_via_type_id  = ${set.archivedViaTypeId}::uuid,
        updated_at            = now()
      WHERE id = ${holderId}::uuid
        AND tenant_id = ${actor.tenantId}::uuid
        AND status = ${expected}::lifecycle_status
      RETURNING id
    ), logged AS (
      INSERT INTO action_logs (tenant_id, holder_id, log_type, executed_by, metadata)
      SELECT ${actor.tenantId}::uuid, updated.id, 'lifecycle', ${actor.userId}, ${JSON.stringify(meta)}::jsonb
      FROM updated
    )
    SELECT count(*)::int AS affected FROM updated
  `);

  if ((result.rows[0]?.affected ?? 0) === 0) {
    // The row existed when we read it, so a zero-row update means its status
    // moved underneath us.
    throw new ForbiddenOperationError(
      `Holder ${holderId} changed status concurrently; the transition was not applied. Retry.`,
    );
  }

  return requireHolder(holderId, actor.tenantId);
}

/**
 * Switch a holder back on: inactive | expired → active.
 *
 * @throws {NotFoundError} If the holder does not exist in the tenant.
 * @throws {ValidationError} If the holder is not inactive/expired.
 */
export async function activateHolder(
  holderId: string,
  actor: LifecycleActor,
): Promise<Holder> {
  const holder = await requireHolder(holderId, actor.tenantId);
  assertTransitionAllowed("activate", holder.status, "Holder");

  return applyHolderTransition(
    holderId,
    actor,
    {
      status: "active",
      archivedAt: null,
      archivedBy: null,
      statusBeforeArchive: null,
      archivedViaTypeId: null,
    },
    { from: holder.status, to: "active", transition: "activate" },
    holder.status,
  );
}

/**
 * Switch a holder off: active → inactive. Not a delete — the holder stays forever
 * and never enters the trash.
 *
 * @throws {NotFoundError} If the holder does not exist in the tenant.
 * @throws {ValidationError} If the holder is not active.
 */
export async function deactivateHolder(
  holderId: string,
  actor: LifecycleActor,
): Promise<Holder> {
  const holder = await requireHolder(holderId, actor.tenantId);
  assertTransitionAllowed("deactivate", holder.status, "Holder");

  return applyHolderTransition(
    holderId,
    actor,
    {
      status: "inactive",
      archivedAt: null,
      archivedBy: null,
      statusBeforeArchive: null,
      archivedViaTypeId: null,
    },
    { from: holder.status, to: "inactive", transition: "deactivate" },
    holder.status,
  );
}

/**
 * Move a holder to the trash: active | inactive | expired → archived.
 * Records the pre-archive status so restore can put it back exactly.
 *
 * @throws {NotFoundError} If the holder does not exist in the tenant.
 * @throws {ValidationError} If the holder is already archived.
 */
export async function archiveHolder(
  holderId: string,
  actor: LifecycleActor,
): Promise<Holder> {
  const holder = await requireHolder(holderId, actor.tenantId);
  assertTransitionAllowed("archive", holder.status, "Holder");

  return applyHolderTransition(
    holderId,
    actor,
    {
      status: targetStatus("archive"),
      archivedAt: new Date(),
      archivedBy: actor.userId,
      statusBeforeArchive: holder.status,
      // Archived on its own, not via a holder type cascade. Restoring the type
      // must therefore leave this holder in the trash.
      archivedViaTypeId: null,
    },
    { from: holder.status, to: "archived", transition: "archive" },
    holder.status,
  );
}

/**
 * Restore a holder from the trash to whatever it was before archiving.
 *
 * Refuses if the holder's type is still archived: the holder would come back alive
 * under a type that is itself counting down to physical deletion, and the purge
 * would then cascade it away — silently destroying the data the user just
 * rescued. The type must be restored first.
 *
 * @throws {NotFoundError} If the holder does not exist in the tenant.
 * @throws {ValidationError} If the holder is not archived.
 * @throws {ForbiddenOperationError} If its holder type is still archived.
 */
export async function restoreHolder(
  holderId: string,
  actor: LifecycleActor,
): Promise<Holder> {
  const holder = await requireHolder(holderId, actor.tenantId);
  const restoreTo = assertCanRestore(holder.status, holder.statusBeforeArchive, "Holder");

  await assertHolderTypeNotArchived(holder.holderTypeId, actor.tenantId);

  return applyHolderTransition(
    holderId,
    actor,
    {
      status: restoreTo,
      archivedAt: null,
      archivedBy: null,
      statusBeforeArchive: null,
      archivedViaTypeId: null,
    },
    { from: "archived", to: restoreTo, transition: "restore" },
    "archived",
  );
}

/**
 * Guard: a holder cannot be restored while its holder type sits in the trash.
 *
 * @throws {ForbiddenOperationError} If the owning holder type is archived.
 */
async function assertHolderTypeNotArchived(
  holderTypeId: string,
  tenantId: string,
): Promise<void> {
  const [type] = await db
    .select({ name: holderTypes.name, status: holderTypes.status })
    .from(holderTypes)
    .where(and(eq(holderTypes.id, holderTypeId), eq(holderTypes.tenantId, tenantId)))
    .limit(1);

  if (type && type.status === "archived") {
    throw new ForbiddenOperationError(
      `Cannot restore this holder because its holder type "${type.name}" is archived. ` +
        `Restore the holder type first — restoring the holder now would leave it ` +
        `scheduled for deletion along with its type.`,
    );
  }
}
