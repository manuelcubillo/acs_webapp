/**
 * Managing a holder's credentials: add, block, reactivate and replace.
 *
 * Nothing here ever deletes a credential. A blocked one keeps its identifier,
 * so a lost card is recognised (and refused) for ever, and nobody else can be
 * given its code by accident.
 *
 * ## Atomicity
 *
 * The Neon HTTP driver has no interactive transactions, so each operation is ONE
 * statement with data-modifying CTEs: the change and its `action_logs` row
 * commit together or not at all. For a replacement that also means the old card
 * can never end up blocked without the new one existing, or the reverse.
 *
 * ## Authorization
 *
 * This is the service layer and does not check roles. The Server Actions in
 * `src/lib/actions/credentials.ts` run `requireAdmin()` first.
 */

import { and, eq, ne, sql, type SQL } from "drizzle-orm";
import { withGeneratedCode } from "@/lib/card-codes";
import type { CredentialAuditMeta } from "@/lib/credentials/audit";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db/pg-errors";
import {
  credentials,
  CREDENTIALS_TENANT_IDENTIFIER_UNIQUE,
  holders,
} from "@/lib/db/schema";
import {
  DuplicateCodeError,
  ForbiddenOperationError,
  NotFoundError,
} from "@/lib/dal/errors";
import type { CredentialStatus, LifecycleStatus } from "@/lib/dal/types";
import { CREDENTIAL_MANAGEMENT_MESSAGES as MESSAGES } from "@/lib/validation/messages";

/** Who is acting, and in which tenant: always from the session. */
export interface CredentialActor {
  userId: string;
  tenantId: string;
}

/** The credential an operation left in place. */
export interface ManagedCredential {
  identifier: string;
}

// ─── Operations ──────────────────────────────────────────────────────────────

/**
 * Give a holder one more physical card.
 *
 * @param holderCode - The holder's public number.
 * @param identifier - What the reader sends for the card, or null to generate a
 *                     numeric code for a card that will be printed here.
 * @param actor      - Who is acting.
 * @throws {NotFoundError} If the tenant has no such holder.
 * @throws {ForbiddenOperationError} If the holder is archived.
 * @throws {DuplicateCodeError} If the identifier is already in use.
 */
export async function addCredential(
  holderCode: string,
  identifier: string | null,
  actor: CredentialActor,
): Promise<ManagedCredential> {
  const [holder] = await db
    .select({ id: holders.id, status: holders.status })
    .from(holders)
    .where(and(eq(holders.code, holderCode), eq(holders.tenantId, actor.tenantId)))
    .limit(1);
  if (!holder) throw new NotFoundError("Titular", holderCode, { isPublic: true });
  assertNotArchived(holder.status);

  return withNewIdentifier(identifier, holder.id, actor.tenantId, async (candidate) => {
    await db.execute(sql`
      WITH changed AS (
        INSERT INTO credentials (tenant_id, holder_id, type, identifier)
        VALUES (${actor.tenantId}::uuid, ${holder.id}::uuid, 'physical_card', ${candidate})
        RETURNING id, holder_id
      )
      ${insertLog(actor, { event: "added", identifier: candidate })}
    `);
  });
}

/**
 * Block a credential: from now on it is refused at the door, with no override.
 *
 * @throws {NotFoundError} If the tenant has no such credential.
 * @throws {ForbiddenOperationError} If it is already blocked, or its holder archived.
 */
export async function blockCredential(
  identifier: string,
  reason: string,
  actor: CredentialActor,
): Promise<ManagedCredential> {
  const credential = await requireCredential(identifier, actor.tenantId, "active");

  const result = await db.execute<{ id: string }>(sql`
    WITH changed AS (${setBlocked(credential.id, reason, actor)})
    ${insertLog(actor, { event: "blocked", identifier, reason })}
    RETURNING id
  `);
  assertApplied(result.rows);
  return { identifier };
}

/**
 * Make a blocked credential open again, e.g. a lost card that turned up.
 *
 * @throws {NotFoundError} If the tenant has no such credential.
 * @throws {ForbiddenOperationError} If it is already active, or its holder archived.
 */
export async function reactivateCredential(
  identifier: string,
  actor: CredentialActor,
): Promise<ManagedCredential> {
  const credential = await requireCredential(identifier, actor.tenantId, "blocked");

  const result = await db.execute<{ id: string }>(sql`
    WITH changed AS (
      UPDATE credentials
      SET status = 'active', blocked_at = NULL, blocked_by = NULL,
          block_reason = NULL, updated_at = now()
      WHERE id = ${credential.id}::uuid
        AND tenant_id = ${actor.tenantId}::uuid
        AND status = 'blocked'
      RETURNING id, holder_id
    )
    ${insertLog(actor, { event: "reactivated", identifier })}
    RETURNING id
  `);
  assertApplied(result.rows);
  return { identifier };
}

/**
 * Block a credential and give its holder a new one in its place.
 *
 * @param identifier    - The credential to retire.
 * @param newIdentifier - The new card, or null to generate a numeric code.
 * @param reason        - Why the old one is blocked.
 * @param actor         - Who is acting.
 * @returns The NEW credential.
 * @throws {NotFoundError} If the tenant has no such credential.
 * @throws {ForbiddenOperationError} If it is already blocked, or its holder archived.
 * @throws {DuplicateCodeError} If the new identifier is already in use.
 */
export async function replaceCredential(
  identifier: string,
  newIdentifier: string | null,
  reason: string,
  actor: CredentialActor,
): Promise<ManagedCredential> {
  const old = await requireCredential(identifier, actor.tenantId, "active");

  return withNewIdentifier(newIdentifier, old.holderId, actor.tenantId, async (candidate) => {
    const meta: CredentialAuditMeta = {
      event: "replaced",
      identifier: candidate,
      previousIdentifier: identifier,
      reason,
    };
    // Everything hangs from `retired`: if somebody blocked the card meanwhile it
    // is empty, and then nothing is created or logged either.
    const result = await db.execute<{ id: string }>(sql`
      WITH retired AS (${setBlocked(old.id, reason, actor)}),
      changed AS (
        INSERT INTO credentials (tenant_id, holder_id, type, identifier)
        SELECT ${actor.tenantId}::uuid, retired.holder_id, retired.type, ${candidate}
        FROM retired
        RETURNING id, holder_id
      )
      ${insertLog(actor, meta)}
      RETURNING id
    `);
    assertApplied(result.rows);
  });
}

// ─── SQL fragments ───────────────────────────────────────────────────────────

/** Block one credential, only if it is still active. */
function setBlocked(credentialId: string, reason: string, actor: CredentialActor): SQL {
  return sql`
    UPDATE credentials
    SET status = 'blocked', blocked_at = now(), blocked_by = ${actor.userId},
        block_reason = ${reason}, updated_at = now()
    WHERE id = ${credentialId}::uuid
      AND tenant_id = ${actor.tenantId}::uuid
      AND status = 'active'
    RETURNING id, holder_id, type
  `;
}

/** Audit whatever the CTE named `changed` touched: one row per credential. */
function insertLog(actor: CredentialActor, meta: CredentialAuditMeta): SQL {
  return sql`
    INSERT INTO action_logs
      (tenant_id, holder_id, log_type, executed_by, credential_id, metadata)
    SELECT ${actor.tenantId}::uuid, changed.holder_id, 'credential',
           ${actor.userId}, changed.id, ${JSON.stringify(meta)}::jsonb
    FROM changed
  `;
}

// ─── Checks ──────────────────────────────────────────────────────────────────

/** The trash is read-only: an archived holder is restored before being changed. */
function assertNotArchived(status: LifecycleStatus): void {
  if (status === "archived") {
    throw new ForbiddenOperationError(MESSAGES.holderArchived);
  }
}

/** A statement that changed nothing lost a race with another administrator. */
function assertApplied(rows: unknown[]): void {
  if (rows.length === 0) {
    throw new ForbiddenOperationError(MESSAGES.changedMeanwhile);
  }
}

/** Find a credential and check it can go through the requested change. */
async function requireCredential(
  identifier: string,
  tenantId: string,
  expected: CredentialStatus,
): Promise<{ id: string; holderId: string }> {
  const [row] = await db
    .select({
      id: credentials.id,
      holderId: credentials.holderId,
      status: credentials.status,
      holderStatus: holders.status,
    })
    .from(credentials)
    .innerJoin(holders, eq(holders.id, credentials.holderId))
    .where(
      and(eq(credentials.identifier, identifier), eq(credentials.tenantId, tenantId)),
    )
    .limit(1);

  if (!row) throw new NotFoundError("Carnet", identifier, { isPublic: true });
  assertNotArchived(row.holderStatus);
  if (row.status !== expected) {
    throw new ForbiddenOperationError(
      row.status === "blocked" ? MESSAGES.alreadyBlocked : MESSAGES.alreadyActive,
    );
  }
  return row;
}

/**
 * Run an insert with the identifier given, or with generated ones until one is
 * free. The unique constraint is the arbiter of what is taken.
 *
 * Another holder's public number is refused too, although the constraint would
 * allow it: the two would be indistinguishable on screen.
 *
 * @throws {DuplicateCodeError} If a given identifier is taken.
 */
async function withNewIdentifier(
  identifier: string | null,
  holderId: string,
  tenantId: string,
  insert: (candidate: string) => Promise<void>,
): Promise<ManagedCredential> {
  const tryInsert = async (candidate: string): Promise<ManagedCredential | null> => {
    const [namesake] = await db
      .select({ id: holders.id })
      .from(holders)
      .where(
        and(
          eq(holders.tenantId, tenantId),
          eq(holders.code, candidate),
          ne(holders.id, holderId),
        ),
      )
      .limit(1);
    if (namesake) return null;

    try {
      await insert(candidate);
      return { identifier: candidate };
    } catch (error) {
      if (isUniqueViolation(error, CREDENTIALS_TENANT_IDENTIFIER_UNIQUE)) return null;
      throw error;
    }
  };

  if (identifier === null) return withGeneratedCode(tryInsert);

  const created = await tryInsert(identifier);
  if (created === null) throw new DuplicateCodeError(identifier);
  return created;
}
