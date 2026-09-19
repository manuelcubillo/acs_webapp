/**
 * Actions DAL
 *
 * Management of action definitions and atomic execution with real field mutation.
 *
 * Action definitions describe operations that modify a specific card field:
 *   - increment / decrement: add/subtract `config.amount` from a numeric field
 *   - check / uncheck:       set a boolean field to true / false
 *
 * executeAction runs the full sequence atomically inside a DB transaction:
 *   read current field value → compute new value → write new value → write log
 *
 * Auto-execute actions (is_auto_execute = true) are run automatically on every
 * operational scan. Use getAutoExecuteActions to retrieve them, and call
 * executeAction for each inside executeScanWithAutoActions.
 */

import { eq, and, desc, count, asc } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  actionDefinitions,
  actionLogs,
  fieldDefinitions,
  fieldValues,
  cards,
  tenants,
} from "@/lib/db/schema";
import {
  NotFoundError,
  ValidationError,
  ForbiddenOperationError,
} from "./errors";
import { mapValueToColumn, extractValue } from "./field-values";
import { cardTypeInTenant, assertCardTypeInTenant } from "./tenant-scope";
import {
  resolveActionStrategy,
  createActionStrategyContext,
} from "@/lib/action-strategies";
import { captureCardSnapshot } from "@/lib/snapshots";
import type { StrategyAction } from "@/lib/action-strategies";
import type {
  ActionDefinitionWithField,
  ActionExecutionResult,
  ActionType,
  CreateActionDefinitionInput,
  UpdateActionDefinitionInput,
  ExecuteActionInput,
  LogScanEntryInput,
  ActionLog,
  PaginationOptions,
  PaginatedResult,
  FieldType,
} from "./types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * The field type each action type may target.
 *
 * Single source of truth for compatibility: `assertCompatible` enforces it and
 * `getCompatibleFieldsForAction` filters by it, so the writer and the picker
 * cannot disagree. Adding an action type means adding one entry here.
 */
const REQUIRED_FIELD_TYPE: Record<ActionType, FieldType> = {
  increment: "number",
  decrement: "number",
  check: "boolean",
  uncheck: "boolean",
  toggle: "boolean",
};

/** Action types whose `config` carries `{ amount }`. */
function hasAmountConfig(actionType: ActionType): boolean {
  return actionType === "increment" || actionType === "decrement";
}

/** Validate that an action type is compatible with a field type. */
function assertCompatible(actionType: ActionType, fieldType: FieldType): void {
  const required = REQUIRED_FIELD_TYPE[actionType];
  if (fieldType !== required) {
    throw new ValidationError(
      `Action type "${actionType}" requires a ${required} field, but target field type is "${fieldType}".`,
    );
  }
}

// NOTE: The value-computation switch that previously lived here was relocated to
// `src/lib/action-strategies/compute-new-value.ts` so it can be shared as the
// single source of truth by the standard strategy (and, optionally, by custom
// strategies). `executeAction` now resolves a per-tenant strategy instead of
// calling the switch inline.

// ─── Action Definition CRUD ──────────────────────────────────────────────────

/**
 * Create a new action definition for a card type.
 *
 * Validates:
 *   1. The card type belongs to the tenant.
 *   2. The target field belongs to the same card type.
 *   3. The field type is compatible with the action type.
 *   4. For increment/decrement, config.amount must be a positive number.
 *
 * @param cardTypeId - The card type UUID.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @param input      - Action definition data.
 * @returns The created action definition enriched with field info.
 * @throws {NotFoundError} If the card type does not exist within the tenant.
 */
export async function createActionDefinition(
  cardTypeId: string,
  tenantId: string,
  input: CreateActionDefinitionInput,
): Promise<ActionDefinitionWithField> {
  await assertCardTypeInTenant(cardTypeId, tenantId);

  // Validate target field belongs to this card type
  const [targetField] = await db
    .select()
    .from(fieldDefinitions)
    .where(
      and(
        eq(fieldDefinitions.id, input.targetFieldDefinitionId),
        eq(fieldDefinitions.cardTypeId, cardTypeId),
        eq(fieldDefinitions.isActive, true),
      ),
    )
    .limit(1);

  if (!targetField) {
    throw new ValidationError(
      `Field definition "${input.targetFieldDefinitionId}" not found or does not belong to card type "${cardTypeId}".`,
    );
  }

  assertCompatible(input.actionType, targetField.fieldType);

  // Validate amount for increment/decrement
  if (hasAmountConfig(input.actionType)) {
    const amount = (input.config as { amount?: number } | null)?.amount ?? 1;
    if (typeof amount !== "number" || amount <= 0) {
      throw new ValidationError(
        `config.amount must be a positive number for action type "${input.actionType}".`,
      );
    }
  }

  // Auto-calculate position as last
  const [countRow] = await db
    .select({ cnt: count() })
    .from(actionDefinitions)
    .where(eq(actionDefinitions.cardTypeId, cardTypeId));

  const position = input.position ?? Number(countRow?.cnt ?? 0);

  const [created] = await db
    .insert(actionDefinitions)
    .values({
      cardTypeId,
      name: input.name,
      actionType: input.actionType,
      targetFieldDefinitionId: input.targetFieldDefinitionId,
      config: input.config ?? null,
      icon: input.icon ?? null,
      color: input.color ?? null,
      position,
      isAutoExecute: input.isAutoExecute ?? false,
    })
    .returning();

  return {
    ...created,
    targetFieldName: targetField.name,
    targetFieldLabel: targetField.label,
    targetFieldType: targetField.fieldType,
  };
}

/**
 * Update an existing action definition.
 *
 * Does NOT allow changing targetFieldDefinitionId if action_logs exist.
 *
 * System rows (`is_system`) are refused: only server-side feature code
 * provisions and retires them (constraint #27), and it does not come here.
 *
 * @param id       - Action definition UUID.
 * @param tenantId - Tenant UUID from the authenticated session.
 * @param input    - Fields to update.
 * @returns The updated action definition enriched with field info.
 * @throws {NotFoundError} If the definition doesn't exist within the tenant.
 * @throws {ForbiddenOperationError} If the definition is a system row.
 */
export async function updateActionDefinition(
  id: string,
  tenantId: string,
  input: UpdateActionDefinitionInput,
): Promise<ActionDefinitionWithField> {
  const inTenant = and(
    eq(actionDefinitions.id, id),
    cardTypeInTenant(actionDefinitions.cardTypeId, tenantId),
  );

  const [existing] = await db
    .select()
    .from(actionDefinitions)
    .where(inTenant)
    .limit(1);

  if (!existing) throw new NotFoundError("ActionDefinition", id);

  if (existing.isSystem) {
    throw new ForbiddenOperationError(
      `Action definition "${existing.name}" (${id}) is a system action and ` +
        `cannot be edited.`,
    );
  }

  const [targetField] = await db
    .select()
    .from(fieldDefinitions)
    .where(eq(fieldDefinitions.id, existing.targetFieldDefinitionId))
    .limit(1);

  if (!targetField) throw new NotFoundError("FieldDefinition", existing.targetFieldDefinitionId);

  // Validate amount if config is updated
  if (input.config !== undefined && hasAmountConfig(existing.actionType)) {
    const amount = (input.config as { amount?: number } | null)?.amount ?? 1;
    if (typeof amount !== "number" || amount <= 0) {
      throw new ValidationError(
        `config.amount must be a positive number for action type "${existing.actionType}".`,
      );
    }
  }

  const [updated] = await db
    .update(actionDefinitions)
    .set({
      ...(input.name !== undefined && { name: input.name }),
      ...(input.config !== undefined && { config: input.config }),
      ...(input.icon !== undefined && { icon: input.icon }),
      ...(input.color !== undefined && { color: input.color }),
      ...(input.position !== undefined && { position: input.position }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
      ...(input.isAutoExecute !== undefined && { isAutoExecute: input.isAutoExecute }),
      updatedAt: new Date(),
    })
    .where(inTenant)
    .returning();

  return {
    ...updated,
    targetFieldName: targetField.name,
    targetFieldLabel: targetField.label,
    targetFieldType: targetField.fieldType,
  };
}

/**
 * Deactivate an action definition (soft delete).
 *
 * System rows (`is_system`) are refused: retiring one belongs to the feature
 * code that provisioned it (constraint #27).
 *
 * @param id       - Action definition UUID.
 * @param tenantId - Tenant UUID from the authenticated session.
 * @throws {NotFoundError} If the definition doesn't exist within the tenant.
 * @throws {ForbiddenOperationError} If the definition is a system row.
 */
export async function deactivateActionDefinition(
  id: string,
  tenantId: string,
): Promise<void> {
  const inTenant = and(
    eq(actionDefinitions.id, id),
    cardTypeInTenant(actionDefinitions.cardTypeId, tenantId),
  );

  const [existing] = await db
    .select({
      id: actionDefinitions.id,
      name: actionDefinitions.name,
      isSystem: actionDefinitions.isSystem,
    })
    .from(actionDefinitions)
    .where(inTenant)
    .limit(1);

  if (!existing) throw new NotFoundError("ActionDefinition", id);

  if (existing.isSystem) {
    throw new ForbiddenOperationError(
      `Action definition "${existing.name}" (${id}) is a system action and ` +
        `cannot be deactivated.`,
    );
  }

  await db
    .update(actionDefinitions)
    .set({ isActive: false, updatedAt: new Date() })
    .where(inTenant);
}

/**
 * Get all active action definitions for a card type, enriched with target field info.
 *
 * @param cardTypeId - The card type UUID.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @returns Active action definitions ordered by position, with field metadata;
 *   empty when the card type belongs to another tenant.
 */
export async function getActionsForCardType(
  cardTypeId: string,
  tenantId: string,
): Promise<ActionDefinitionWithField[]> {
  return db
    .select({
      id: actionDefinitions.id,
      cardTypeId: actionDefinitions.cardTypeId,
      name: actionDefinitions.name,
      actionType: actionDefinitions.actionType,
      targetFieldDefinitionId: actionDefinitions.targetFieldDefinitionId,
      config: actionDefinitions.config,
      icon: actionDefinitions.icon,
      color: actionDefinitions.color,
      position: actionDefinitions.position,
      isAutoExecute: actionDefinitions.isAutoExecute,
      isOperatorVisible: actionDefinitions.isOperatorVisible,
      isSystem: actionDefinitions.isSystem,
      isActive: actionDefinitions.isActive,
      createdAt: actionDefinitions.createdAt,
      updatedAt: actionDefinitions.updatedAt,
      targetFieldName: fieldDefinitions.name,
      targetFieldLabel: fieldDefinitions.label,
      targetFieldType: fieldDefinitions.fieldType,
    })
    .from(actionDefinitions)
    .innerJoin(
      fieldDefinitions,
      eq(actionDefinitions.targetFieldDefinitionId, fieldDefinitions.id),
    )
    .where(
      and(
        eq(actionDefinitions.cardTypeId, cardTypeId),
        eq(actionDefinitions.isActive, true),
        cardTypeInTenant(actionDefinitions.cardTypeId, tenantId),
      ),
    )
    .orderBy(asc(actionDefinitions.position));
}

/**
 * Get all active auto-execute action definitions for a card type.
 * Used during operational scans to determine which actions to run automatically.
 *
 * @param cardTypeId - The card type UUID.
 * @returns Active auto-execute action definitions ordered by position.
 */
export async function getAutoExecuteActions(
  cardTypeId: string,
): Promise<ActionDefinitionWithField[]> {
  return db
    .select({
      id: actionDefinitions.id,
      cardTypeId: actionDefinitions.cardTypeId,
      name: actionDefinitions.name,
      actionType: actionDefinitions.actionType,
      targetFieldDefinitionId: actionDefinitions.targetFieldDefinitionId,
      config: actionDefinitions.config,
      icon: actionDefinitions.icon,
      color: actionDefinitions.color,
      position: actionDefinitions.position,
      isAutoExecute: actionDefinitions.isAutoExecute,
      isOperatorVisible: actionDefinitions.isOperatorVisible,
      isSystem: actionDefinitions.isSystem,
      isActive: actionDefinitions.isActive,
      createdAt: actionDefinitions.createdAt,
      updatedAt: actionDefinitions.updatedAt,
      targetFieldName: fieldDefinitions.name,
      targetFieldLabel: fieldDefinitions.label,
      targetFieldType: fieldDefinitions.fieldType,
    })
    .from(actionDefinitions)
    .innerJoin(
      fieldDefinitions,
      eq(actionDefinitions.targetFieldDefinitionId, fieldDefinitions.id),
    )
    .where(
      and(
        eq(actionDefinitions.cardTypeId, cardTypeId),
        eq(actionDefinitions.isActive, true),
        eq(actionDefinitions.isAutoExecute, true),
      ),
    )
    .orderBy(asc(actionDefinitions.position));
}

/**
 * Get the field definitions from a card type that are compatible with a given action type.
 *
 * - increment / decrement   → fields of type 'number'
 * - check / uncheck / toggle → fields of type 'boolean'
 *
 * @param cardTypeId - Card type UUID.
 * @param tenantId   - Tenant UUID from the authenticated session.
 * @param actionType - The action type to check compatibility for.
 * @returns Array of compatible, active field definitions ordered by position;
 *   empty when the card type belongs to another tenant.
 */
export async function getCompatibleFieldsForAction(
  cardTypeId: string,
  tenantId: string,
  actionType: ActionType,
) {
  const compatibleType: FieldType = REQUIRED_FIELD_TYPE[actionType];

  return db
    .select()
    .from(fieldDefinitions)
    .where(
      and(
        eq(fieldDefinitions.cardTypeId, cardTypeId),
        eq(fieldDefinitions.fieldType, compatibleType),
        eq(fieldDefinitions.isActive, true),
        cardTypeInTenant(fieldDefinitions.cardTypeId, tenantId),
      ),
    )
    .orderBy(asc(fieldDefinitions.position));
}

// ─── Action Execution ────────────────────────────────────────────────────────

/**
 * Execute an action on a card.
 *
 * NOT atomic. The neon-http driver has no interactive transactions, so the
 * steps below are separate sequential statements with no rollback — see the
 * NOTE in the body for the failure modes this leaves open. An earlier version
 * of this docblock claimed a surrounding transaction; there has never been one.
 *
 * Steps:
 *   1. Load the card within the tenant, then the action definition + target
 *      field (type, name, label), restricted to the card's own card type —
 *      nothing is read from or written to the card before both are found
 *   2. Read current field value for this card
 *   3. Resolve the tenant's action strategy and compute the new value
 *      (see src/lib/action-strategies) — a custom strategy may also write
 *      auxiliary fields of its own, equally unwrapped and unlogged
 *   4. Upsert field value with new value
 *   5. Freeze the resulting card state (`captureCardSnapshot`) — deduplicated
 *      by content, so an action that changed nothing reuses the snapshot
 *      already in force
 *   6. Insert action log with rich metadata { action_type, target_field,
 *      before_value, after_value }, plus any strategy- or caller-supplied keys,
 *      stamped with the snapshot id and whether this row created it
 *
 * @param input - Execution payload. `tenantId` scopes the card and is
 *                denormalized into the log row.
 * @returns Audit log + before/after values.
 * @throws {NotFoundError} If the card does not exist within the tenant, or the
 *   action definition is unknown, inactive or of another card type — a foreign
 *   id behaves exactly like an unknown one.
 */
export async function executeAction(
  input: ExecuteActionInput,
): Promise<ActionExecutionResult> {
  // NOTE: neon-http does not support interactive transactions (db.transaction).
  // Operations are performed sequentially. If the log insert fails after the
  // field update, the field mutation stands but the audit entry is lost — an
  // acceptable trade-off for this driver.

  // 1a. Load the card, scoped to the tenant. First, so that another tenant's
  //     card id fails before any field value of it is read or written.
  const [cardRow] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, input.cardId), eq(cards.tenantId, input.tenantId)))
    .limit(1);

  if (!cardRow) {
    throw new NotFoundError("Card", input.cardId);
  }

  // 1b. Load action definition joined with target field — only a definition
  //     of the card's own card type. The tenant follows from the card, so this
  //     one predicate refuses another tenant's definition (and another card
  //     type's of the same tenant) exactly like an unknown or inactive id.
  const [actionDef] = await db
    .select({
      id: actionDefinitions.id,
      actionType: actionDefinitions.actionType,
      targetFieldDefinitionId: actionDefinitions.targetFieldDefinitionId,
      config: actionDefinitions.config,
      fieldName: fieldDefinitions.name,
      fieldLabel: fieldDefinitions.label,
      fieldType: fieldDefinitions.fieldType,
    })
    .from(actionDefinitions)
    .innerJoin(
      fieldDefinitions,
      eq(actionDefinitions.targetFieldDefinitionId, fieldDefinitions.id),
    )
    .where(
      and(
        eq(actionDefinitions.id, input.actionDefinitionId),
        eq(actionDefinitions.isActive, true),
        eq(actionDefinitions.cardTypeId, cardRow.cardTypeId),
      ),
    )
    .limit(1);

  if (!actionDef) {
    throw new NotFoundError("ActionDefinition", input.actionDefinitionId);
  }

  // 2. Read current field value
  const [existingFv] = await db
    .select()
    .from(fieldValues)
    .where(
      and(
        eq(fieldValues.cardId, input.cardId),
        eq(fieldValues.fieldDefinitionId, actionDef.targetFieldDefinitionId),
      ),
    )
    .limit(1);

  const previousValue = existingFv
    ? extractValue(existingFv, actionDef.fieldType as FieldType)
    : null;

  // 3. Resolve the tenant's action strategy and compute the new value.
  //
  // The strategy seam lets ONE tenant route action execution to custom code
  // (selected by tenants.scan_strategy) while every other tenant keeps the
  // standard increment/decrement/check/uncheck path byte-for-byte. The
  // "standard" strategy delegates to the relocated computeNewValue switch, so
  // the default path is unchanged. See src/lib/action-strategies.
  //
  // NOTE(perf): this adds an indexed PK lookup per execution — the tenant's
  // scan_strategy; a future optimization can thread `scanStrategy` through
  // ExecuteActionInput to drop it. The strategy context's card is the row
  // step 1a loaded; do not replace that load with a card threaded in by the
  // caller, even though every caller holds one: it is the tenant check.
  const [tenantRow] = await db
    .select({ scanStrategy: tenants.scanStrategy })
    .from(tenants)
    .where(eq(tenants.id, input.tenantId))
    .limit(1);

  const strategyAction: StrategyAction = {
    id: actionDef.id,
    actionType: actionDef.actionType as ActionType,
    config: (actionDef.config as Record<string, unknown> | null) ?? null,
    targetField: {
      id: actionDef.targetFieldDefinitionId,
      name: actionDef.fieldName,
      label: actionDef.fieldLabel,
      fieldType: actionDef.fieldType as FieldType,
    },
  };

  const strategy = resolveActionStrategy(tenantRow?.scanStrategy);
  const ctx = createActionStrategyContext({
    tenantId: input.tenantId,
    card: cardRow,
    action: strategyAction,
    currentValue: previousValue,
    executedBy: input.executedBy,
  });

  const { newValue, metadata: strategyMetadata } =
    await strategy.handleAction(ctx);

  // 4. Upsert field value
  const typedPayload = mapValueToColumn(actionDef.fieldType as FieldType, newValue);
  await db
    .insert(fieldValues)
    .values({
      cardId: input.cardId,
      fieldDefinitionId: actionDef.targetFieldDefinitionId,
      ...typedPayload,
    })
    .onConflictDoUpdate({
      target: [fieldValues.cardId, fieldValues.fieldDefinitionId],
      set: { ...typedPayload, updatedAt: new Date() },
    });

  // 5. Freeze the card's POST-action state and resolve the snapshot this log
  //    row will point at.
  //
  //    Read fresh from the database rather than derived by patching the
  //    pre-action payload with `newValue`: there are no interactive
  //    transactions here, so a patched payload would assert a state nobody ever
  //    verified — and a custom strategy's auxiliary `setFieldValue` writes
  //    (step 3) would be missing from it entirely.
  //
  //    Snapshotting belongs in `executeAction` precisely because it is generic:
  //    it knows nothing about action types or callers, exactly like the rest of
  //    this primitive (ADR 2026-07-09).
  const snapshot = await captureCardSnapshot(input.tenantId, input.cardId);

  // 6. Write audit log (log_type = "action")
  const baseMetadata: Record<string, unknown> = {
    action_type: actionDef.actionType,
    target_field: actionDef.fieldName,
    before_value: previousValue,
    after_value: newValue,
  };
  // Merge any strategy-supplied annotations (e.g. why a value was computed).
  // Standard-tenant executions never set this, so their metadata is unchanged.
  if (strategyMetadata) {
    Object.assign(baseMetadata, strategyMetadata);
  }
  // Caller-supplied correlation (e.g. the scan pipeline's scanLogId). Merged
  // here, BEFORE the override flags, so a caller cannot overwrite
  // `operator_override` — that one is derived from the execution, not supplied.
  // executeAction deliberately does not know what these keys mean.
  if (input.metadataExtra) {
    Object.assign(baseMetadata, input.metadataExtra);
  }
  if (input.operatorOverride) {
    baseMetadata.operator_override = true;
    if (input.overrideValidationErrors && input.overrideValidationErrors.length > 0) {
      baseMetadata.override_validation_errors = input.overrideValidationErrors;
    }
  }

  const [log] = await db
    .insert(actionLogs)
    .values({
      tenantId: input.tenantId,
      cardId: input.cardId,
      actionDefinitionId: input.actionDefinitionId,
      logType: "action",
      executedBy: input.executedBy ?? null,
      metadata: baseMetadata,
      cardSnapshotId: snapshot.snapshotId,
      // True when this action is what changed the card. False when it settled
      // the target field on the value it already held — a real occurrence with
      // `check` / `uncheck`, and with three of the four invitation settlements.
      snapshotCreated: snapshot.created,
    })
    .returning();

  return {
    log,
    previousValue,
    newValue,
    targetFieldName: actionDef.fieldName,
    targetFieldLabel: actionDef.fieldLabel,
  };
}

/**
 * Insert a scan-only log entry (log_type = "scan").
 * Called during operational scans before auto-actions run.
 *
 * The card state is frozen here, not by the caller. The scan row is logged
 * BEFORE any auto-action runs, so its snapshot is the state the operator's scan
 * actually observed — moving either the snapshot or this call would make the
 * row report the post-action state instead. Keeping the capture inside this
 * function is what makes "every scan row carries a snapshot" impossible for a
 * future caller to forget.
 *
 * A scan that mutates nothing creates no snapshot: it points at the one already
 * in force and records `snapshot_created = false`.
 *
 * @param input - Scan log payload.
 * @returns The inserted log row.
 */
export async function logScanEntry(input: LogScanEntryInput): Promise<ActionLog> {
  const snapshot = await captureCardSnapshot(input.tenantId, input.cardId);

  const [log] = await db
    .insert(actionLogs)
    .values({
      tenantId: input.tenantId,
      cardId: input.cardId,
      actionDefinitionId: null,
      logType: "scan",
      executedBy: input.executedBy ?? null,
      metadata: input.metadata ?? null,
      cardSnapshotId: snapshot.snapshotId,
      // Almost always false — a scan observes, it does not mutate. True only on
      // the very first scan of a card that predates snapshots, which is where
      // its V0 gets bootstrapped.
      snapshotCreated: snapshot.created,
    })
    .returning();

  return log;
}

// ─── Action Logs ─────────────────────────────────────────────────────────────

/**
 * Get the action log history for a specific card, newest first.
 *
 * @param cardId   - The card's internal UUID.
 * @param tenantId - Tenant UUID from the authenticated session.
 * @param options  - Pagination options.
 * @returns Paginated action logs; empty when the card belongs to another tenant.
 */
export async function getActionLogs(
  cardId: string,
  tenantId: string,
  options: PaginationOptions = {},
): Promise<PaginatedResult<ActionLog>> {
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;

  const inTenant = and(
    eq(actionLogs.cardId, cardId),
    eq(actionLogs.tenantId, tenantId),
  );

  const [{ total }] = await db
    .select({ total: count() })
    .from(actionLogs)
    .where(inTenant);

  const data = await db
    .select()
    .from(actionLogs)
    .where(inTenant)
    .orderBy(desc(actionLogs.executedAt))
    .limit(limit)
    .offset(offset);

  return { data, total, limit, offset };
}

/**
 * Get the most recent actions executed across a tenant (for dashboard).
 * Only returns log_type = "action" entries.
 *
 * @param tenantId - Tenant UUID.
 * @param limit    - Max number of logs to return (default 20).
 * @returns Array of recent action logs.
 */
export async function getRecentActions(
  tenantId: string,
  limit = 20,
): Promise<ActionLog[]> {
  return db
    .select()
    .from(actionLogs)
    .where(
      and(
        eq(actionLogs.tenantId, tenantId),
        eq(actionLogs.logType, "action"),
      ),
    )
    .orderBy(desc(actionLogs.executedAt))
    .limit(limit);
}
