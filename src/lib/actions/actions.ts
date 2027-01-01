/**
 * Server Actions — Action Definitions & Execution
 *
 * Manage action definitions attached to holder types, and record action
 * executions as audit log entries.
 *
 * Role matrix:
 *   OPERATOR: view action definitions, execute actions, view logs
 *   ADMIN:    (inherits operator — no additional action-definition permissions)
 *   MASTER:   above + create/edit/deactivate action definitions
 */

"use server";

import { z } from "zod";
import {
  actionHandler,
  requireOperator,
  requireMaster,
  HolderArchivedError,
  LifecycleBlockedError,
  OverrideRequiredError,
  type ActionResult,
} from "@/lib/api";
import {
  createActionDefinition,
  updateActionDefinition,
  deactivateActionDefinition,
  getActionsForHolderType,
  getCompatibleFieldsForAction,
  executeAction,
  getActionLogs,
  getRecentActions,
  getHolderLifecycleStatus,
  getDashboardSettings,
} from "@/lib/dal";
import { resolveLifecycleGate } from "@/lib/server/lifecycle";
import { loadClientSnapshots } from "@/lib/snapshots";
import type {
  ActionDefinitionWithField,
  ActionExecutionResultWithSnapshots,
  ActionLog,
  FieldDefinition,
  PaginatedResult,
} from "@/lib/dal";

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const ActionTypeSchema = z.enum(["increment", "decrement", "check", "uncheck", "toggle"]);

const CreateActionDefinitionSchema = z.object({
  name: z.string().min(1).max(200),
  actionType: ActionTypeSchema,
  /** The field this action will modify. */
  targetFieldDefinitionId: z.string().uuid(),
  /** increment/decrement: { amount: number }; check/uncheck: null */
  config: z.object({ amount: z.number().positive().optional() }).nullable().optional(),
  /** lucide-react icon name (optional) */
  icon: z.string().max(100).nullable().optional(),
  /** Tailwind / hex color key (optional) */
  color: z.string().max(50).nullable().optional(),
  position: z.number().int().min(0).optional(),
  /** When true, this action is triggered automatically on every operational scan. */
  isAutoExecute: z.boolean().optional(),
});

const UpdateActionDefinitionSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  config: z.object({ amount: z.number().positive().optional() }).nullable().optional(),
  icon: z.string().max(100).nullable().optional(),
  color: z.string().max(50).nullable().optional(),
  position: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  isAutoExecute: z.boolean().optional(),
});

const ExecuteActionSchema = z.object({
  holderId: z.string().uuid(),
  actionDefinitionId: z.string().uuid(),
  /** When true, executes despite error-level validation failures (operator override). */
  operatorOverride: z.boolean().optional(),
  /** Validation error messages being overridden — stored in audit log metadata. */
  overrideValidationErrors: z.array(z.string()).optional(),
});

const GetActionLogsSchema = z.object({
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});

// ─── OPERATOR actions (read + execute) ────────────────────────────────────────

/**
 * List active action definitions for a holder type (enriched with field info).
 * @role operator | admin | master
 */
export async function getActionsForHolderTypeAction(
  holderTypeId: string,
): Promise<ActionResult<ActionDefinitionWithField[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    return getActionsForHolderType(holderTypeId, tenantId);
  });
}

/**
 * Get field definitions compatible with a given action type.
 * Used to populate the target-field selector in the wizard.
 * @role master
 */
export async function getCompatibleFieldsForActionAction(
  holderTypeId: string,
  actionType: string,
): Promise<ActionResult<FieldDefinition[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const parsed = ActionTypeSchema.parse(actionType);
    return getCompatibleFieldsForAction(holderTypeId, tenantId, parsed);
  });
}

/**
 * Execute an action on a holder.
 * The `executedBy` and `tenantId` fields are set server-side from the session.
 * Returns before/after field values alongside the log entry.
 *
 * Also returns `snapshots`: the payload of the snapshot the new log row points
 * at, so the client builds its feed row with `projectSnapshotFields` — the same
 * function `getActivityFeed` uses on refresh. Without it the client would build
 * the row from the holder's live values and the row would change on Refrescar.
 *
 * @role operator | admin | master
 */
export async function executeActionAction(
  input: unknown,
): Promise<ActionResult<ActionExecutionResultWithSnapshots>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireOperator();
    const data = ExecuteActionSchema.parse(input);

    // Lifecycle gate — the SERVER-SIDE source of truth for whether this action
    // may run. Unlike scan validations (which only inform, per constraint #9),
    // a holder's lifecycle status genuinely blocks or denies execution.
    const settings = await getDashboardSettings(tenantId);
    const status = await getHolderLifecycleStatus(data.holderId, tenantId);
    const gate = resolveLifecycleGate(status, settings?.allowOverrideOnError ?? false);

    if (gate.outcome === "denied_archived") {
      throw new HolderArchivedError(gate.reason ?? "El titular está archivado");
    }
    if (gate.outcome === "blocked") {
      throw new LifecycleBlockedError(gate.reason ?? "El titular está inactivo");
    }

    // Switched-off holder with override enabled: require the explicit operator
    // override flag. The client surfaces the override modal and retries with it.
    const overrideValidationErrors = [...(data.overrideValidationErrors ?? [])];
    if (gate.outcome === "requires_override") {
      if (!data.operatorOverride) {
        throw new OverrideRequiredError(gate.reason ?? "El titular está inactivo");
      }
      // Capture the lifecycle reason in the audit trail alongside any scan errors.
      if (gate.reason && !overrideValidationErrors.includes(gate.reason)) {
        overrideValidationErrors.push(gate.reason);
      }
    }

    const result = await executeAction({
      holderId: data.holderId,
      actionDefinitionId: data.actionDefinitionId,
      tenantId,
      executedBy: userId,
      operatorOverride: data.operatorOverride,
      overrideValidationErrors:
        overrideValidationErrors.length > 0 ? overrideValidationErrors : undefined,
    });

    // Resolved at the BOUNDARY, not in the DAL: this is also where photo object
    // keys are stripped, and keeping the sanitisation next to the wire crossing
    // is what stops an unsanitised payload reaching a browser.
    return {
      ...result,
      snapshots: await loadClientSnapshots(tenantId, [
        { holderSnapshotId: result.log.holderSnapshotId },
      ]),
    };
  });
}

/**
 * Get paginated action logs for a holder.
 * @role operator | admin | master
 */
export async function getActionLogsAction(
  holderId: string,
  input: unknown,
): Promise<ActionResult<PaginatedResult<ActionLog>>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const data = GetActionLogsSchema.parse(input ?? {});
    return getActionLogs(holderId, tenantId, data);
  });
}

/**
 * Get the most recent actions across the current tenant (for dashboard).
 * @role operator | admin | master
 */
export async function getRecentActionsAction(
  limit = 20,
): Promise<ActionResult<ActionLog[]>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    return getRecentActions(tenantId, limit);
  });
}

// ─── MASTER actions — Action Definition management ────────────────────────────

/**
 * Create an action definition for a holder type.
 * @role master
 */
export async function createActionDefinitionAction(
  holderTypeId: string,
  input: unknown,
): Promise<ActionResult<ActionDefinitionWithField>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const data = CreateActionDefinitionSchema.parse(input);
    return createActionDefinition(holderTypeId, tenantId, {
      name: data.name,
      actionType: data.actionType,
      targetFieldDefinitionId: data.targetFieldDefinitionId,
      config: data.config,
      icon: data.icon,
      color: data.color,
      position: data.position,
      isAutoExecute: data.isAutoExecute,
    });
  });
}

/**
 * Update an action definition.
 * @role master
 */
export async function updateActionDefinitionAction(
  id: string,
  input: unknown,
): Promise<ActionResult<ActionDefinitionWithField>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    const data = UpdateActionDefinitionSchema.parse(input);
    return updateActionDefinition(id, tenantId, data);
  });
}

/**
 * Deactivate (soft-delete) an action definition.
 * @role master
 */
export async function deactivateActionDefinitionAction(
  id: string,
): Promise<ActionResult<void>> {
  return actionHandler(async () => {
    const { tenantId } = await requireMaster();
    await deactivateActionDefinition(id, tenantId);
  });
}
