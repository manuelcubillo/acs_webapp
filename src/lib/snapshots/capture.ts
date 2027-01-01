/**
 * `captureHolderSnapshot` — load, build, dedupe, in one call.
 *
 * The four write paths (`logScanEntry`'s caller, `executeAction`, `createHolder`,
 * `updateHolder`) all want the same three steps, and doing them separately at
 * each site is how the payloads would drift apart. `ensureHolderSnapshot` stays
 * separate underneath so it can be exercised with a hand-made payload.
 */

import { ensureHolderSnapshot, type EnsureHolderSnapshotResult } from "./ensure-snapshot";
import { buildHolderSnapshotFromDb } from "./source";
import { NotFoundError } from "@/lib/dal/errors";

/**
 * Freeze a holder's CURRENT state and return the snapshot a log row should point
 * at.
 *
 * Call it AFTER the value write it is meant to describe has completed. The
 * payload is read fresh from the database on purpose: with no interactive
 * transactions, patching a pre-write payload with the value just written would
 * record a state that may never have existed.
 *
 * @param tenantId - Tenant UUID, always from the session.
 * @param holderId   - Internal holder UUID.
 * @returns The snapshot id to stamp, and whether this call created it.
 * @throws {NotFoundError} If the holder does not exist within the tenant.
 */
export async function captureHolderSnapshot(
  tenantId: string,
  holderId: string,
): Promise<EnsureHolderSnapshotResult> {
  const built = await buildHolderSnapshotFromDb(tenantId, holderId);
  if (!built) throw new NotFoundError("Holder", holderId);

  return ensureHolderSnapshot({ tenantId, holderId, payload: built.payload });
}
