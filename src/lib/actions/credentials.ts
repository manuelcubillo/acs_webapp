/**
 * Server Actions — a holder's credentials (its cards).
 *
 * ADMIN and above, like every other change to a holder. Cards are addressed by
 * what they carry (`identifier`, unique per tenant), never by UUID; the tenant
 * always comes from the session.
 */

"use server";

import { z } from "zod";
import { actionHandler, requireAdmin, type ActionResult } from "@/lib/api";
import {
  addCredential,
  blockCredential,
  reactivateCredential,
  replaceCredential,
  type ManagedCredential,
} from "@/lib/server/credentials/manage";

// ─── Zod schemas ─────────────────────────────────────────────────────────────

/** An existing card, exactly as stored. */
const ExistingIdentifierSchema = z.string().min(1).max(200);

/**
 * A card being registered. Trimmed like the dashboard trims what it reads, or a
 * card saved with a stray space would never match. Null asks for a generated one.
 */
const NewIdentifierSchema = z.string().trim().min(1).max(200).nullable();

const ReasonSchema = z.string().trim().min(1).max(200);

const AddSchema = z.object({
  holderCode: z.string().min(1),
  identifier: NewIdentifierSchema,
});

const BlockSchema = z.object({
  identifier: ExistingIdentifierSchema,
  reason: ReasonSchema,
});

const ReactivateSchema = z.object({ identifier: ExistingIdentifierSchema });

const ReplaceSchema = BlockSchema.extend({ newIdentifier: NewIdentifierSchema });

// ─── Actions ─────────────────────────────────────────────────────────────────

/**
 * Give a holder one more card.
 * @role admin | master
 */
export async function addCredentialAction(
  input: unknown,
): Promise<ActionResult<ManagedCredential>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const { holderCode, identifier } = AddSchema.parse(input);
    return addCredential(holderCode, identifier, { userId, tenantId });
  });
}

/**
 * Block a card, recording why.
 * @role admin | master
 */
export async function blockCredentialAction(
  input: unknown,
): Promise<ActionResult<ManagedCredential>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const { identifier, reason } = BlockSchema.parse(input);
    return blockCredential(identifier, reason, { userId, tenantId });
  });
}

/**
 * Make a blocked card open again.
 * @role admin | master
 */
export async function reactivateCredentialAction(
  input: unknown,
): Promise<ActionResult<ManagedCredential>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const { identifier } = ReactivateSchema.parse(input);
    return reactivateCredential(identifier, { userId, tenantId });
  });
}

/**
 * Block a card and register the one that replaces it, in one step.
 * @role admin | master
 */
export async function replaceCredentialAction(
  input: unknown,
): Promise<ActionResult<ManagedCredential>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const { identifier, newIdentifier, reason } = ReplaceSchema.parse(input);
    return replaceCredential(identifier, newIdentifier, reason, { userId, tenantId });
  });
}
