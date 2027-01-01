/**
 * Server Actions — Holder / HolderType lifecycle
 *
 * Role matrix (deliberately asymmetric, matching the project's existing rules):
 *   Holders      → ADMIN  (holder CRUD is already admin-level)
 *   HolderTypes  → MASTER (every holder type mutation is master-only, and archiving
 *                        one cascades to every holder of that type)
 *
 * The `override` permission is unrelated to these actions: it governs scanning,
 * which is phase 2.
 */

"use server";

import { z } from "zod";
import {
  actionHandler,
  requireAdmin,
  requireMaster,
  type ActionResult,
} from "@/lib/api";
import {
  activateHolder,
  deactivateHolder,
  archiveHolder,
  restoreHolder,
  activateHolderType,
  deactivateHolderType,
  archiveHolderType,
  restoreHolderType,
  hardDeleteArchivedHolder,
  hardDeleteArchivedHolderType,
  hardDeleteAllArchived,
  type HolderTypeCascadeResult,
  type EmptyTrashResult,
} from "@/lib/server/lifecycle";
import { NotFoundError } from "@/lib/dal";
import type { Holder, HolderType } from "@/lib/dal";

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const HolderIdSchema = z.string().uuid();
const HolderTypeIdSchema = z.string().uuid();

// ─── Holder lifecycle (admin) ──────────────────────────────────────────────────

/**
 * Switch a holder back on: inactive | expired → active.
 * @role admin | master
 */
export async function activateHolderAction(
  holderId: unknown,
): Promise<ActionResult<Holder>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const id = HolderIdSchema.parse(holderId);
    return activateHolder(id, { userId, tenantId });
  });
}

/**
 * Switch a holder off: active → inactive. Not a delete — the holder is kept forever
 * and never enters the trash.
 * @role admin | master
 */
export async function deactivateHolderAction(
  holderId: unknown,
): Promise<ActionResult<Holder>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const id = HolderIdSchema.parse(holderId);
    return deactivateHolder(id, { userId, tenantId });
  });
}

/**
 * Move a holder to the trash. It stops appearing in management lists and starts
 * counting down to physical deletion.
 * @role admin | master
 */
export async function archiveHolderAction(
  holderId: unknown,
): Promise<ActionResult<Holder>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const id = HolderIdSchema.parse(holderId);
    return archiveHolder(id, { userId, tenantId });
  });
}

/**
 * Restore a holder from the trash to its pre-archive status.
 * Fails if the holder's type is still archived.
 * @role admin | master
 */
export async function restoreHolderAction(
  holderId: unknown,
): Promise<ActionResult<Holder>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const id = HolderIdSchema.parse(holderId);
    return restoreHolder(id, { userId, tenantId });
  });
}

// ─── HolderType lifecycle (master) ─────────────────────────────────────────────

/**
 * Switch a holder type back on: inactive → active. Does not touch its holders.
 * @role master
 */
export async function activateHolderTypeAction(
  holderTypeId: unknown,
): Promise<ActionResult<HolderType>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireMaster();
    const id = HolderTypeIdSchema.parse(holderTypeId);
    return activateHolderType(id, { userId, tenantId });
  });
}

/**
 * Switch a holder type off: active → inactive. Does not touch its holders.
 * @role master
 */
export async function deactivateHolderTypeAction(
  holderTypeId: unknown,
): Promise<ActionResult<HolderType>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireMaster();
    const id = HolderTypeIdSchema.parse(holderTypeId);
    return deactivateHolderType(id, { userId, tenantId });
  });
}

/**
 * Move a holder type to the trash, cascading to every one of its live holders.
 * @role master
 */
export async function archiveHolderTypeAction(
  holderTypeId: unknown,
): Promise<ActionResult<HolderTypeCascadeResult>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireMaster();
    const id = HolderTypeIdSchema.parse(holderTypeId);
    return archiveHolderType(id, { userId, tenantId });
  });
}

/**
 * Restore a holder type and exactly the holders it dragged into the trash.
 * Holders archived individually stay archived.
 * @role master
 */
export async function restoreHolderTypeAction(
  holderTypeId: unknown,
): Promise<ActionResult<HolderTypeCascadeResult>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireMaster();
    const id = HolderTypeIdSchema.parse(holderTypeId);
    return restoreHolderType(id, { userId, tenantId });
  });
}

// ─── Hard delete / purge (master) — phase 4 ──────────────────────────────────
//
// The physical delete is master-only and irreversible. Each action revalidates
// that the target is archived (the primitive's WHERE guards it) and surfaces a
// NOT_FOUND when nothing matched — i.e. the row was live, already purged, or of
// another tenant.

/**
 * Permanently delete one archived holder and everything that cascades from it.
 * Irreversible. Fails if the holder is not an archived row of the caller's tenant.
 * @role master
 */
export async function purgeArchivedHolderNowAction(
  holderId: unknown,
): Promise<ActionResult<{ deleted: true }>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const id = HolderIdSchema.parse(holderId);
    const removed = await hardDeleteArchivedHolder(id, tenantId);
    if (removed === 0) throw new NotFoundError("Archived holder", id);
    return { deleted: true as const };
  });
}

/**
 * Permanently delete one archived holder type and its whole cascade (every holder of
 * the type and all its schema). Irreversible. Fails if the type is not an
 * archived row of the caller's tenant.
 * @role master
 */
export async function purgeArchivedHolderTypeNowAction(
  holderTypeId: unknown,
): Promise<ActionResult<{ deleted: true }>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const id = HolderTypeIdSchema.parse(holderTypeId);
    const removed = await hardDeleteArchivedHolderType(id, tenantId);
    if (removed === 0) throw new NotFoundError("Archived holder type", id);
    return { deleted: true as const };
  });
}

/**
 * Empty the entire trash: permanently delete every archived holder type and holder
 * of the caller's tenant. Irreversible.
 * @role master
 */
export async function emptyTrashAction(): Promise<
  ActionResult<EmptyTrashResult>
> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    return hardDeleteAllArchived(tenantId);
  });
}
