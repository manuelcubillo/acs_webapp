/**
 * Server Actions — Holder Designs
 *
 * All mutations are master-only and wrapped by actionHandler.
 * Zod validates at the boundary before calling the DAL.
 */

"use server";

import { z } from "zod";
import {
  actionHandler,
  requireMaster,
  requireOperator,
  type ActionResult,
} from "@/lib/api";
import {
  listCardDesigns,
  listDesignsForHolderType,
  getCardDesignById,
  createCardDesign,
  updateCardDesign,
  archiveCardDesign,
  duplicateCardDesign,
  linkDesignToHolderType,
  unlinkDesignFromHolderType,
  validateDesignAgainstHolderType,
} from "@/lib/dal";
import type {
  CardDesign,
  HolderTypeDesign,
  ListCardDesignsOptions,
  CardDesignValidationResult,
} from "@/lib/dal";
import { MAX_EXPORT_CM, MIN_EXPORT_CM } from "@/lib/card-designs/export-size";

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const CreateCardDesignSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).nullable().optional(),
  kind: z.enum(["card", "passbook"]),
  widthUnits: z.number().positive(),
  heightUnits: z.number().positive(),
  unit: z.enum(["mm", "px"]),
});

/**
 * Physical download size in centimetres. Bounded so the exported raster stays
 * sane (MAX_EXPORT_CM at 300 DPI ≈ 3543 px). Anything under MIN_EXPORT_CM is
 * rejected rather than stored, because the renderer would ignore it and fall
 * back to the legacy size — a silently misleading save.
 */
const ExportCmSchema = z
  .number()
  .min(MIN_EXPORT_CM)
  .max(MAX_EXPORT_CM)
  .nullable()
  .optional();

const UpdateCardDesignSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(1000).nullable().optional(),
    widthUnits: z.number().positive().optional(),
    heightUnits: z.number().positive().optional(),
    unit: z.enum(["mm", "px"]).optional(),
    /** Loosely validated here; structural validation runs in validateDesignAgainstHolderType. */
    layout: z.record(z.string(), z.unknown()).optional(),
    /** Export-only physical size of the downloaded PNG. Both-or-neither. */
    outputWidthCm: ExportCmSchema,
    outputHeightCm: ExportCmSchema,
    outputLockAspect: z.boolean().optional(),
  })
  /**
   * Both-or-neither: the renderer only honours the export size when BOTH
   * dimensions are present, so a half-set pair is normalised to "cleared"
   * instead of being persisted as a value that can never take effect.
   */
  .transform((data) => {
    const { outputWidthCm: w, outputHeightCm: h } = data;
    // Neither mentioned → leave whatever is stored untouched.
    if (w === undefined && h === undefined) return data;
    // Both real numbers → a complete, usable export size.
    if (typeof w === "number" && typeof h === "number") return data;
    // Anything else (one side only, or one side explicitly null) clears both.
    return { ...data, outputWidthCm: null, outputHeightCm: null };
  });

const DuplicateCardDesignSchema = z.object({
  newName: z.string().min(1).max(200),
});

const ListCardDesignsSchema = z.object({
  kind: z.enum(["card", "passbook"]).optional(),
});

// ─── Read actions ────────────────────────────────────────────────────────────

/**
 * List active holder designs linked to a holder type.
 * @role operator (read-only, all roles can view)
 */
export async function listDesignsForHolderTypeAction(
  holderTypeId: string,
): Promise<ActionResult<CardDesign[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    return listDesignsForHolderType(tenantId, holderTypeId);
  });
}

/**
 * List active holder designs for the current tenant.
 * @role master
 */
export async function listCardDesignsAction(
  opts?: ListCardDesignsOptions,
): Promise<ActionResult<CardDesign[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const parsed = opts ? ListCardDesignsSchema.parse(opts) : {};
    return listCardDesigns(tenantId, parsed);
  });
}

/**
 * Get a single holder design by ID.
 * @role master
 */
export async function getCardDesignAction(
  id: string,
): Promise<ActionResult<CardDesign>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    return getCardDesignById(tenantId, id);
  });
}

// ─── Write actions ────────────────────────────────────────────────────────────

/**
 * Create a new holder design.
 * @role master
 */
export async function createCardDesignAction(
  input: unknown,
): Promise<ActionResult<CardDesign>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const data = CreateCardDesignSchema.parse(input);
    return createCardDesign(tenantId, {
      name: data.name,
      description: data.description,
      kind: data.kind,
      widthUnits: data.widthUnits,
      heightUnits: data.heightUnits,
      unit: data.unit,
    });
  });
}

/**
 * Update a holder design's metadata and/or layout.
 * @role master
 */
export async function updateCardDesignAction(
  id: string,
  input: unknown,
): Promise<ActionResult<CardDesign>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const data = UpdateCardDesignSchema.parse(input);
    return updateCardDesign(tenantId, id, data);
  });
}

/**
 * Archive (soft-delete) a holder design and remove all its holder type links.
 * @role master
 */
export async function archiveCardDesignAction(
  id: string,
): Promise<ActionResult<void>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    await archiveCardDesign(tenantId, id);
  });
}

/**
 * Duplicate a holder design under a new name. Holder type links are NOT copied.
 * @role master
 */
export async function duplicateCardDesignAction(
  id: string,
  input: unknown,
): Promise<ActionResult<CardDesign>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const { newName } = DuplicateCardDesignSchema.parse(input);
    return duplicateCardDesign(tenantId, id, newName);
  });
}

// ─── Linking actions ──────────────────────────────────────────────────────────

/**
 * Link a holder design to a holder type.
 * Rejects if the holder type already has a design of the same kind.
 * @role master
 */
export async function linkDesignToHolderTypeAction(
  cardDesignId: string,
  holderTypeId: string,
): Promise<ActionResult<HolderTypeDesign>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    return linkDesignToHolderType(tenantId, cardDesignId, holderTypeId);
  });
}

/**
 * Unlink a holder design from a holder type (hard-delete the join row).
 * @role master
 */
export async function unlinkDesignFromHolderTypeAction(
  cardDesignId: string,
  holderTypeId: string,
): Promise<ActionResult<void>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    await unlinkDesignFromHolderType(tenantId, cardDesignId, holderTypeId);
  });
}

// ─── Validation action ────────────────────────────────────────────────────────

/**
 * Validate that every field-bound node in the design resolves against the
 * target holder type's active field definitions.
 * @role master
 */
export async function validateDesignAgainstHolderTypeAction(
  designId: string,
  holderTypeId: string,
): Promise<ActionResult<CardDesignValidationResult>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    return validateDesignAgainstHolderType(tenantId, designId, holderTypeId);
  });
}
