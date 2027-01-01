/**
 * Server Actions — Holder Types
 *
 * All mutations go through `actionHandler` which normalises errors into
 * `ActionResult<T>`.
 *
 * Role matrix:
 *   OPERATOR: read holder types and field definitions (needed to render the UI)
 *   ADMIN:    (inherits operator — no additional holder-type permissions)
 *   MASTER:   create/edit/deactivate holder types, field definitions, action definitions
 */

"use server";

import { z } from "zod";
import {
  actionHandler,
  requireOperator,
  requireMaster,
  type ActionResult,
} from "@/lib/api";
import {
  createHolderType,
  getHolderTypeById,
  getHolderTypeWithFullSchema,
  updateHolderType,
  listHolderTypes,
  addFieldDefinition,
  updateFieldDefinition,
  deactivateFieldDefinition,
  reorderFieldDefinitions,
} from "@/lib/dal";
import {
  enablePresenceControl,
  disablePresenceControl,
} from "@/lib/server/presence/provisioning";
import type {
  HolderType,
  HolderTypeWithFields,
  HolderTypeWithFullSchema,
  FieldDefinition,
} from "@/lib/dal";

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const ValidationRuleSchema = z.object({
  rule: z.string(),
  /**
   * Optional on purpose: clearing a rule's input stores it with no `value` key
   * (JSON drops `undefined`), and the editor sends stored rules back as they
   * are. A bare `z.unknown()` rejects a missing key since zod 4.4+.
   */
  value: z.unknown().optional(),
  message: z.string().optional(),
});

const ValidationRulesSchema = z.object({
  rules: z.array(ValidationRuleSchema),
});

const FieldDefinitionInputSchema = z.object({
  name: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
  fieldType: z.enum(["text", "number", "boolean", "date", "photo", "select"]),
  isRequired: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
  defaultValue: z.string().nullable().optional(),
  validationRules: ValidationRulesSchema.nullable().optional(),
});

const CreateHolderTypeSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  fieldDefinitions: z.array(FieldDefinitionInputSchema).optional(),
});

const UpdateHolderTypeSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).nullable().optional(),
  isActive: z.boolean().optional(),
});

const UpdateFieldDefinitionSchema = z.object({
  label: z.string().min(1).max(200).optional(),
  isRequired: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
  defaultValue: z.string().nullable().optional(),
  validationRules: ValidationRulesSchema.nullable().optional(),
  isActive: z.boolean().optional(),
  fieldType: z
    .enum(["text", "number", "boolean", "date", "photo", "select"])
    .optional(),
});

// ─── OPERATOR actions (read-only) ─────────────────────────────────────────────

/**
 * Get a single holder type by ID (with its field definitions and action definitions).
 * @role operator | admin | master
 */
export async function getHolderTypeAction(
  id: string,
): Promise<ActionResult<HolderTypeWithFullSchema>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    return getHolderTypeWithFullSchema(id, tenantId);
  });
}

/**
 * List holder types for the current tenant.
 * @role operator | admin | master
 */
export async function listHolderTypesAction(): Promise<ActionResult<HolderType[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    return listHolderTypes(tenantId);
  });
}

// ─── MASTER actions (tenant configuration) ────────────────────────────────────

/**
 * Create a new holder type (with optional initial field definitions).
 * @role master
 */
export async function createHolderTypeAction(
  input: unknown,
): Promise<ActionResult<HolderTypeWithFields>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const data = CreateHolderTypeSchema.parse(input);
    return createHolderType(tenantId, {
      name: data.name,
      description: data.description,
      fieldDefinitions: data.fieldDefinitions?.map((fd) => ({
        name: fd.name,
        label: fd.label,
        fieldType: fd.fieldType,
        isRequired: fd.isRequired,
        position: fd.position,
        defaultValue: fd.defaultValue,
        validationRules: fd.validationRules ?? null,
      })),
    });
  });
}

/**
 * Update a holder type's name or description.
 * @role master
 */
export async function updateHolderTypeAction(
  id: string,
  input: unknown,
): Promise<ActionResult<HolderType>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const data = UpdateHolderTypeSchema.parse(input);
    return updateHolderType(id, tenantId, data);
  });
}

// Holder type lifecycle (activate / deactivate / archive / restore) lives in
// `src/lib/actions/lifecycle.ts`. The former `deactivateHolderTypeAction` here
// wrote `is_active` directly, bypassing validation and audit.

// ─── MASTER actions — Presence control ────────────────────────────────────────

/**
 * Turn presence control on or off for a holder type.
 *
 * The whole feature is this one boolean: the supporting field and toggle action
 * are provisioned and retired by the server, and are invisible everywhere a
 * master configures a holder type. Both directions are idempotent, so the wizard
 * can call this unconditionally on every submit without checking current state.
 *
 * Master-only, like every other holder-type mutation — enabling changes what a
 * scan DOES, which is the same blast radius as adding an auto-action.
 *
 * @param holderTypeId - Holder type UUID.
 * @param enabled    - Desired state.
 * @role master
 */
export async function setPresenceControlAction(
  holderTypeId: string,
  enabled: boolean,
): Promise<ActionResult<{ changed: boolean }>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const id = z.string().uuid().parse(holderTypeId);
    const want = z.boolean().parse(enabled);

    if (want) {
      const result = await enablePresenceControl(tenantId, id);
      return { changed: result.changed };
    }
    return disablePresenceControl(tenantId, id);
  });
}

// ─── MASTER actions — Field Definition management ─────────────────────────────

/**
 * Add a field definition to an existing holder type.
 * @role master
 */
export async function addFieldDefinitionAction(
  holderTypeId: string,
  input: unknown,
): Promise<ActionResult<FieldDefinition>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    await getHolderTypeById(holderTypeId, tenantId); // ownership check
    const data = FieldDefinitionInputSchema.parse(input);
    return addFieldDefinition(holderTypeId, {
      name: data.name,
      label: data.label,
      fieldType: data.fieldType,
      isRequired: data.isRequired,
      position: data.position,
      defaultValue: data.defaultValue,
      validationRules: data.validationRules ?? null,
    });
  });
}

/**
 * Update a field definition.
 * Note: `fieldType` changes are rejected by the DAL if values already exist.
 * @role master
 */
export async function updateFieldDefinitionAction(
  fieldDefinitionId: string,
  input: unknown,
): Promise<ActionResult<FieldDefinition>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const data = UpdateFieldDefinitionSchema.parse(input);
    return updateFieldDefinition(fieldDefinitionId, tenantId, data);
  });
}

/**
 * Deactivate (soft-delete) a field definition.
 * @role master
 */
export async function deactivateFieldDefinitionAction(
  fieldDefinitionId: string,
): Promise<ActionResult<void>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    await deactivateFieldDefinition(fieldDefinitionId, tenantId);
  });
}

/**
 * Reorder field definitions within a holder type.
 * @param orderedIds - Array of field definition IDs in the desired display order.
 * @role master
 */
export async function reorderFieldDefinitionsAction(
  holderTypeId: string,
  orderedIds: string[],
): Promise<ActionResult<void>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    await getHolderTypeById(holderTypeId, tenantId); // ownership check
    await reorderFieldDefinitions(holderTypeId, orderedIds);
  });
}
