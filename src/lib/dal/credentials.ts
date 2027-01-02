/**
 * Credentials DAL
 *
 * A credential is what a holder presents at the door; a holder has one or more.
 *
 * ⚠️ Door lookups go through `getHolderByCredential`, never `getHolderByCode`.
 * `holders.code` is the holder's stable public number: it addresses the record
 * (URLs, photos, history) and does not open anything.
 */

import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { actionLogs, credentials, holders, user } from "@/lib/db/schema";
import { NotFoundError } from "./errors";
import { withFieldValues } from "./holders";
import type { Credential, CredentialStatus, Holder, HolderWithFields } from "./types";

/** A presented credential together with the holder it belongs to. */
export interface HolderByCredential {
  credential: Credential;
  holder: HolderWithFields;
}

/**
 * Resolve the text a reader sent to its credential and holder row, without the
 * holder's field values. The scan uses this one so that it can load the values
 * together with everything else it needs; other callers want
 * `getHolderByCredential`.
 *
 * A blocked credential IS returned, and so is an archived holder: the caller has
 * to log the attempt and explain the denial, which "not found" would hide.
 *
 * @param identifier - Exactly what the reader sent.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @throws {NotFoundError} If the tenant has no such credential.
 */
export async function resolveCredential(
  identifier: string,
  tenantId: string,
): Promise<{ credential: Credential; holder: Holder }> {
  const [row] = await db
    .select({ credential: credentials, holder: holders })
    .from(credentials)
    .innerJoin(
      holders,
      and(eq(holders.id, credentials.holderId), eq(holders.tenantId, tenantId)),
    )
    .where(
      and(
        eq(credentials.tenantId, tenantId),
        eq(credentials.identifier, identifier),
      ),
    )
    .limit(1);

  if (!row) {
    throw new NotFoundError("Titular", `código:"${identifier}"`, { isPublic: true });
  }

  return row;
}

/**
 * `resolveCredential` plus the holder's field values.
 *
 * @param identifier - Exactly what the reader sent.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @throws {NotFoundError} If the tenant has no such credential.
 */
export async function getHolderByCredential(
  identifier: string,
  tenantId: string,
): Promise<HolderByCredential> {
  const { credential, holder } = await resolveCredential(identifier, tenantId);
  return { credential, holder: await withFieldValues(holder, tenantId) };
}

/**
 * CURRENT status of the credential a past scan was made with.
 *
 * A paused scan waits on a human, and the credential can be blocked meanwhile,
 * so resuming has to ask again. The credential is read from the scan's own log
 * row rather than taken from the client.
 *
 * @param scanLogId - `action_logs.id` of the scan.
 * @param holderId  - Holder being resumed; the log row must be this holder's.
 * @param tenantId  - Tenant UUID from the authenticated session.
 * @returns The status, or null when the log row is missing or names no credential.
 */
export async function getScanCredentialStatus(
  scanLogId: string,
  holderId: string,
  tenantId: string,
): Promise<CredentialStatus | null> {
  const [row] = await db
    .select({ status: credentials.status })
    .from(actionLogs)
    .innerJoin(
      credentials,
      and(
        eq(credentials.id, actionLogs.credentialId),
        eq(credentials.tenantId, tenantId),
      ),
    )
    .where(
      and(
        eq(actionLogs.id, scanLogId),
        // Management rows name a credential too, and they are not scans.
        eq(actionLogs.logType, "scan"),
        eq(actionLogs.holderId, holderId),
        eq(actionLogs.tenantId, tenantId),
      ),
    )
    .limit(1);

  return row?.status ?? null;
}

/**
 * The credential to print on a holder's physical card: the newest active one.
 *
 * @param holderId - Holder UUID.
 * @param tenantId - Tenant UUID from the authenticated session.
 * @returns The credential, or null when the holder has no active physical one —
 *          in which case there is nothing to print that would open.
 */
export async function getPrintableCredential(
  holderId: string,
  tenantId: string,
): Promise<Credential | null> {
  const [row] = await db
    .select()
    .from(credentials)
    .where(
      and(
        eq(credentials.holderId, holderId),
        eq(credentials.tenantId, tenantId),
        eq(credentials.type, "physical_card"),
        eq(credentials.status, "active"),
      ),
    )
    .orderBy(desc(credentials.createdAt), desc(credentials.id))
    .limit(1);

  return row ?? null;
}

/**
 * A credential as the holder page lists it. Addressed by `identifier`, which is
 * unique per tenant; the UUID stays on the server.
 */
export type HolderCredential = Pick<
  Credential,
  "identifier" | "type" | "status" | "createdAt" | "blockedAt" | "blockReason"
> & {
  /** Null when not blocked, or when that user no longer exists. */
  blockedByName: string | null;
};

/**
 * Every credential of a holder: active ones first, newest first within each.
 *
 * @param holderId - Holder UUID.
 * @param tenantId - Tenant UUID from the authenticated session.
 */
export async function listHolderCredentials(
  holderId: string,
  tenantId: string,
): Promise<HolderCredential[]> {
  return db
    .select({
      identifier: credentials.identifier,
      type: credentials.type,
      status: credentials.status,
      createdAt: credentials.createdAt,
      blockedAt: credentials.blockedAt,
      blockReason: credentials.blockReason,
      blockedByName: user.name,
    })
    .from(credentials)
    .leftJoin(user, eq(user.id, credentials.blockedBy))
    .where(and(eq(credentials.holderId, holderId), eq(credentials.tenantId, tenantId)))
    // The enum is declared active, blocked: ascending puts active first.
    .orderBy(asc(credentials.status), desc(credentials.createdAt), desc(credentials.id));
}
