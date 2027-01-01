/**
 * Credentials DAL
 *
 * A credential is what a holder presents at the door; a holder has one or more.
 *
 * ⚠️ Door lookups go through `getHolderByCredential`, never `getHolderByCode`.
 * `holders.code` is the holder's stable public number: it addresses the record
 * (URLs, photos, history) and does not open anything.
 */

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { actionLogs, credentials, holders } from "@/lib/db/schema";
import { NotFoundError } from "./errors";
import { withFieldValues } from "./holders";
import type { Credential, CredentialStatus, HolderWithFields } from "./types";

/** A presented credential together with the holder it belongs to. */
export interface HolderByCredential {
  credential: Credential;
  holder: HolderWithFields;
}

/**
 * Resolve the text a reader sent to its credential and holder.
 *
 * A blocked credential IS returned, and so is an archived holder: the caller has
 * to log the attempt and explain the denial, which "not found" would hide.
 *
 * @param identifier - Exactly what the reader sent.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @throws {NotFoundError} If the tenant has no such credential.
 */
export async function getHolderByCredential(
  identifier: string,
  tenantId: string,
): Promise<HolderByCredential> {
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
    throw new NotFoundError("Titular", `código:"${identifier}"`);
  }

  return {
    credential: row.credential,
    holder: await withFieldValues(row.holder, tenantId),
  };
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
