/**
 * DAL Types
 *
 * Shared TypeScript types and interfaces for the data access layer.
 * Uses Drizzle's InferSelectModel / InferInsertModel where possible,
 * and defines custom shapes for DAL-specific inputs and outputs.
 */

import type { InferSelectModel } from "drizzle-orm";
import type {
  tenants,
  holderTypes,
  fieldDefinitions,
  holders,
  credentials,
  fieldValues,
  actionDefinitions,
  actionLogs,
  tenantMembers,
  memberInvitations,
  scanValidations,
  dashboardSettings,
  holderTypeSummaryFields,
  holderTypeActiveZoneFields,
  cardDesigns,
  holderTypeDesigns,
} from "@/lib/db/schema";
// Type-only, and deliberately: `SnapshotFieldChange` is what the `/history`
// Detail column renders, so it belongs on `ActionHistoryEntry`. The diff module
// imports `FieldType` from here in return — a cycle that exists only in the
// type system and is erased at compile time.
import type { SnapshotFieldChange } from "@/lib/snapshots/diff";
import type { SnapshotPayloadMap } from "@/lib/snapshots/resolve";

// ─── Drizzle-derived row types ──────────────────────────────────────────────

export type Tenant = InferSelectModel<typeof tenants>;
export type HolderType = InferSelectModel<typeof holderTypes>;
export type FieldDefinition = InferSelectModel<typeof fieldDefinitions>;
export type Holder = InferSelectModel<typeof holders>;
/** What a holder presents at the door — see the `credentials` table. */
export type Credential = InferSelectModel<typeof credentials>;
export type CredentialStatus = Credential["status"];
export type FieldValue = InferSelectModel<typeof fieldValues>;
export type ActionDefinition = InferSelectModel<typeof actionDefinitions>;
export type ActionLog = InferSelectModel<typeof actionLogs>;
export type TenantMember = InferSelectModel<typeof tenantMembers>;
export type MemberInvitation = InferSelectModel<typeof memberInvitations>;
export type ScanValidation = InferSelectModel<typeof scanValidations>;
export type DashboardSettings = InferSelectModel<typeof dashboardSettings>;
export type HolderTypeSummaryField = InferSelectModel<typeof holderTypeSummaryFields>;
export type HolderTypeActiveZoneField = InferSelectModel<typeof holderTypeActiveZoneFields>;
/** Raw `card_designs` row as Drizzle returns it (numeric columns come back as strings). */
export type CardDesignRow = InferSelectModel<typeof cardDesigns>;

/**
 * Holder design as the DAL exposes it.
 *
 * The export-size columns are `numeric` in Postgres, which the driver returns
 * as `string`. The DAL maps them to `number | null` so every consumer — the
 * editor, the preview modal, the renderer — sees one numeric shape. Both cm
 * values are always set together or both NULL (NULL = legacy export size).
 */
export type CardDesign = Omit<
  CardDesignRow,
  "outputWidthCm" | "outputHeightCm"
> & {
  outputWidthCm: number | null;
  outputHeightCm: number | null;
};

export type HolderTypeDesign = InferSelectModel<typeof holderTypeDesigns>;

/** Role a user holds within a tenant. Hierarchical: master > admin > operator. */
export type TenantRole = TenantMember["role"];

// ─── Field type enum literal ────────────────────────────────────────────────

export type FieldType = FieldDefinition["fieldType"];

// ─── Scan mode ───────────────────────────────────────────────────────────────

export type ScanMode = Tenant["scanMode"];

// ─── Log type ────────────────────────────────────────────────────────────────

export type LogType = ActionLog["logType"];

// ─── Lifecycle status ────────────────────────────────────────────────────────

/**
 * Lifecycle status shared by holders and holder types.
 * `expired` is reachable on holders only — `holder_types` carries a CHECK
 * constraint forbidding it.
 */
export type LifecycleStatus = Holder["status"];

// ─── Tenant inputs ──────────────────────────────────────────────────────────

export interface CreateTenantInput {
  name: string;
}

export interface UpdateTenantInput {
  name?: string;
  /** Object key of the tenant logo in the photo storage bucket (or null to clear). */
  logoObjectKey?: string | null;
}

/** Settings the master can configure for their tenant. */
export interface UpdateTenantSettingsInput {
  scanMode?: ScanMode;
  /**
   * Days an archived holder / holder type stays in the trash before the purge job
   * deletes it permanently. Validated to 1..365 at the action boundary.
   */
  archiveRetentionDays?: number;
}

// ─── HolderType inputs ────────────────────────────────────────────────────────

export interface CreateHolderTypeInput {
  name: string;
  description?: string;
  /** Optional initial field definitions to create in the same transaction. */
  fieldDefinitions?: CreateFieldDefinitionInput[];
}

/**
 * Descriptive updates only. Lifecycle status is not settable here — it goes
 * through `src/lib/server/lifecycle/holder-types.ts`.
 */
export interface UpdateHolderTypeInput {
  name?: string;
  description?: string | null;
}

// ─── FieldDefinition inputs ─────────────────────────────────────────────────

export interface CreateFieldDefinitionInput {
  name: string;
  label: string;
  fieldType: FieldType;
  isRequired?: boolean;
  position?: number;
  defaultValue?: string | null;
  validationRules?: Record<string, unknown> | null;
}

export interface UpdateFieldDefinitionInput {
  label?: string;
  isRequired?: boolean;
  position?: number;
  defaultValue?: string | null;
  validationRules?: Record<string, unknown> | null;
  isActive?: boolean;
  /** Will be rejected if field already has existing values. */
  fieldType?: FieldType;
}

// ─── Holder inputs ────────────────────────────────────────────────────────────

/**
 * Values keyed by fieldDefinitionId.
 * The DAL determines which typed column to populate based on the
 * field_type of each definition.
 */
export type FieldValueMap = Record<string, unknown>;

export interface CreateHolderInput {
  holderTypeId: string;
  tenantId: string;
  code: string;
  values: FieldValueMap;
}

export interface UpdateHolderInput {
  values: FieldValueMap;
}

// ─── Holder outputs ───────────────────────────────────────────────────────────

/** A field value enriched with its definition metadata. */
export interface EnrichedFieldValue {
  fieldDefinitionId: string;
  name: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  /**
   * True for a server-provisioned field. Carried here so surfaces that render
   * a holder's values (holder detail, holder form) can drop it with
   * `excludeSystemFields` — the DAL itself stays unfiltered.
   */
  isSystem: boolean;
  value: unknown;
  raw: FieldValue;
}

/** A holder with all its enriched field values. */
export interface HolderWithFields extends Holder {
  fields: EnrichedFieldValue[];
}

/** A holder type with its active field definitions. */
export interface HolderTypeWithFields extends HolderType {
  fieldDefinitions: FieldDefinition[];
}

/** A holder type with field definitions and action definitions. */
export interface HolderTypeWithFullSchema extends HolderTypeWithFields {
  actionDefinitions: ActionDefinitionWithField[];
  scanValidations: ScanValidationWithField[];
}

// ─── Search / filter ────────────────────────────────────────────────────────

/** @deprecated Use FieldFilterOperator — kept for Zod schema backwards compat */
export type SearchOperator = FieldFilterOperator;

export interface SearchFilter {
  fieldDefinitionIds: string[];
  operator: FieldFilterOperator;
  value: unknown;
}

/**
 * Lifecycle status filter for holder search.
 * `archived` is intentionally absent — archived holders never appear in search
 * (the `notArchived` scope always applies). `inactive` groups `inactive` +
 * `expired`, which behave identically. `all` (the default) imposes no filter.
 */
export type HolderSearchStatus = "all" | "active" | "inactive";

export interface SearchHoldersInput {
  /** Optional partial match on holder code. */
  codeContains?: string;
  /** Dynamic field filters. */
  filters?: SearchFilter[];
  /** Lifecycle status filter. Defaults to `all` when omitted. */
  status?: HolderSearchStatus;
}

// ─── Archived (trash) views — phase 4 ────────────────────────────────────────

/**
 * One archived holder as shown in the trash view.
 *
 * `id` is the internal UUID, carried ONLY as the argument for the restore /
 * purge Server Actions — it is never displayed nor placed in a URL. The
 * displayed identifier is `code` (constraint: holder UUIDs are not exposed).
 */
export interface ArchivedHolderListItem {
  id: string;
  code: string;
  holderTypeName: string;
  archivedAt: Date;
  /** Resolved name of the user who archived it; null if that user was removed. */
  archivedByName: string | null;
  /**
   * True when the holder was dragged into the trash by archiving its holder type.
   * Such a holder cannot be restored until its type is restored first.
   */
  archivedViaType: boolean;
}

/** One archived holder type as shown in the trash view. */
export interface ArchivedHolderTypeListItem {
  id: string;
  name: string;
  /** How many holders a hard delete would cascade away (every holder of the type). */
  holderCount: number;
  archivedAt: Date;
  /** Resolved name of the user who archived it; null if that user was removed. */
  archivedByName: string | null;
}

// ─── Pagination ─────────────────────────────────────────────────────────────

export interface PaginationOptions {
  limit?: number;
  offset?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

// ─── Action Definition inputs ────────────────────────────────────────────────

export type ActionType = ActionDefinition["actionType"];

export interface CreateActionDefinitionInput {
  name: string;
  actionType: ActionType;
  /** The field this action will modify. Must be compatible with actionType. */
  targetFieldDefinitionId: string;
  /** increment/decrement: { amount: number }. check/uncheck: null. */
  config?: { amount?: number } | null;
  /** lucide-react icon name (optional) */
  icon?: string | null;
  /** Button color key (optional) */
  color?: string | null;
  position?: number;
  /**
   * When true, this action is executed automatically on every operational scan.
   * Only one per holder type is recommended.
   */
  isAutoExecute?: boolean;
}

export interface UpdateActionDefinitionInput {
  name?: string;
  config?: { amount?: number } | null;
  icon?: string | null;
  color?: string | null;
  position?: number;
  isActive?: boolean;
  isAutoExecute?: boolean;
}

/** Returned by executeAction — carries before/after field values */
export interface ActionExecutionResult {
  log: ActionLog;
  previousValue: unknown;
  newValue: unknown;
  targetFieldName: string;
  targetFieldLabel: string;
}

/**
 * `ActionExecutionResult` as a Server Action returns it.
 *
 * `snapshots` carries the payload of the snapshot `log.holder_snapshot_id` points
 * at, so the client can build the feed row with `projectSnapshotFields` — the
 * same function `getActivityFeed` uses. Populated at the Server Action
 * boundary, not by the DAL: that is also where photo object keys are stripped.
 */
export type ActionExecutionResultWithSnapshots = ActionExecutionResult & {
  snapshots: SnapshotPayloadMap;
};

// ─── Action inputs ──────────────────────────────────────────────────────────

export interface ExecuteActionInput {
  /** Internal holder UUID. */
  holderId: string;
  actionDefinitionId: string;
  /** Tenant UUID — denormalized into the log row for efficient feed queries. */
  tenantId: string;
  /** Auth user ID of the person executing the action. */
  executedBy?: string;
  /**
   * When true, the action is executed despite error-level validation failures.
   * Logged in action_log metadata as { operator_override: true }.
   */
  operatorOverride?: boolean;
  /** Error messages being overridden — stored in metadata for audit trail. */
  overrideValidationErrors?: string[];
  /**
   * Extra keys merged into the action log's `metadata` by the CALLER.
   *
   * This is how correlation reaches the log without `executeAction` learning
   * anything about scans, presence, or any other caller-specific concern: it
   * stays a pure read → compute → write → log primitive and simply carries
   * whatever annotation it is handed.
   *
   * The scan pipeline uses it for `{ scanLogId }` — see
   * `SCAN_LOG_ID_METADATA_KEY` in `src/lib/dal/metadata-keys.ts`.
   *
   * Merged BEFORE the override flags, so a caller cannot overwrite
   * `operator_override`.
   */
  metadataExtra?: Record<string, unknown>;
}

// ─── Scan log input ──────────────────────────────────────────────────────────

/** Input for inserting a pure scan entry (log_type = "scan"). */
export interface LogScanEntryInput {
  holderId: string;
  /** The credential presented. Always set by the operational scan. */
  credentialId?: string;
  tenantId: string;
  /** Auth user ID. */
  executedBy?: string;
  /** Additional context (e.g. { method: "qr" | "barcode" | "manual" }). */
  metadata?: Record<string, unknown>;
}

// ─── Auto-action results ─────────────────────────────────────────────────────

/** Result of a single auto-executed action within an operational scan. */
export interface AutoActionResult {
  actionDefinitionId: string;
  actionName: string;
  success: boolean;
  result?: ActionExecutionResult;
  /** Error message if the action failed (non-blocking — other actions still run). */
  error?: string;
}

/** Full result of executeScanWithAutoActions. */
export interface ScanWithAutoActionsResult {
  /** The holder that was scanned (final state after all auto-actions). */
  holder: HolderWithFields;
  /**
   * `action_logs.id` of the scan row this call wrote.
   *
   * Every auto-action executed as part of this scan carries it in
   * `metadata.scanLogId`, which is what lets the feed group them under one
   * entry. It is returned to the client so a PAUSED scan can hand it back to
   * `resumeAutoActionsAction` — otherwise the resumed actions would correlate
   * to nothing and the scan would split into two feed entries.
   *
   * Null only on the resume path, which writes no scan row of its own and
   * echoes back the id it was given.
   */
  scanLogId: string | null;
  /**
   * `holder_snapshots.id` the scan row points at — the holder's state as the
   * operator's scan OBSERVED it, before any auto-action ran.
   *
   * The client feed builder must use this one for the scan row, never
   * `holder.fields`: `holder` is the FINAL state, after the auto-actions. Building
   * the scan row from it would show a balance of 9 where the server, on the
   * next Refrescar, shows the 10 that was actually scanned.
   *
   * Null only when the row predates snapshots, which cannot happen for a row
   * this call just wrote, or on the resume path, which writes no scan row.
   */
  scanSnapshotId: string | null;
  /**
   * snapshotId → payload, for every snapshot the rows this call wrote point at:
   * the scan row's plus one per executed action (`result.log.holderSnapshotId`).
   *
   * Deduplicated, and the same shape the server read path produces, so both
   * feed builders consume one structure. Photo values are stripped.
   */
  snapshots: SnapshotPayloadMap;
  /** Initial scan validation result at scan time, before any auto-actions ran. */
  scanResult: import("@/lib/validation/scan-validator").ScanValidationResult;
  /** Results of each auto-execute action that was attempted. */
  autoActions: AutoActionResult[];
  /**
   * True if the auto-action loop was stopped because re-validation after an
   * action produced error-level failures. Also true if initial validation
   * had blocking errors (in which case autoActions is empty).
   */
  stoppedByValidation: boolean;
  /** Name of the action at which the loop stopped (validation or execution error). */
  stoppedAtAction: string | null;
  /**
   * Validation state after the last executed auto-action.
   * Equals scanResult when no auto-actions ran (e.g. initial blocking errors).
   */
  finalValidationResult: import("@/lib/validation/scan-validator").ScanValidationResult;
  /**
   * True if finalValidationResult contains error-level failures.
   * When true, the dashboard disables manual action buttons (unless override is enabled).
   */
  hasBlockingErrors: boolean;

  // ── Pause/resume fields ────────────────────────────────────────────────────

  /**
   * True when allow_override_on_error is enabled and the loop paused because
   * of error-level failures. The client should show AutoActionConfirmModal.
   * False when no pause was needed or override is disabled.
   */
  pausedForConfirmation: boolean;
  /**
   * IDs of action definitions not yet executed (to resume from).
   * Null when pausedForConfirmation is false.
   */
  pendingAutoActionIds: string[] | null;
  /**
   * Human-readable names of pending actions (for modal display).
   * Null when pausedForConfirmation is false.
   */
  pendingAutoActionNames: string[] | null;
  /**
   * Error-level checks that caused the pause (for modal display).
   * Null when pausedForConfirmation is false.
   */
  pauseValidationErrors: import("@/lib/validation/scan-validator").ScanValidationCheck[] | null;

  /**
   * Verdict of the lifecycle gate evaluated once at scan time (phase 2).
   * `allowed` for active holders; `requires_override` / `blocked` for
   * inactive/expired holders; `denied_archived` for archived holders. Drives the
   * operational surface colour and whether manual actions are offered. The
   * override machinery above (`pausedForConfirmation`, `hasBlockingErrors`) is
   * reused for the off-states, so consumers only special-case `denied_archived`.
   */
  lifecycleGate: import("@/lib/server/lifecycle/scan-gate").LifecycleGateResult;
  /**
   * Verdict on the credential presented. `denied_blocked` is a hard denial that
   * wins over everything else in this result: no action ran and none may be
   * offered, even though the holder itself may be in perfect order.
   */
  credentialGate: import("@/lib/server/credentials/credential-gate").CredentialGateResult;
  /**
   * The holder type's operator-visible actions, i.e. the controls the panel
   * renders. Travels with the scan so the client does not ask for it in a
   * second request, which the next queued scan would have to wait for.
   */
  manualActions: ActionDefinitionWithField[];
}

/** Result returned by validateBeforeActionAction. */
export interface ValidateBeforeActionResult {
  scanResult: import("@/lib/validation/scan-validator").ScanValidationResult;
  /** True if any error-level validation fails on the holder's current state. */
  hasBlockingErrors: boolean;
  /**
   * Verdict of the lifecycle gate for the holder being acted upon (phase 2). Lets
   * the client pre-empt a denied/blocked action or open the override modal for a
   * switched-off holder before invoking the mutating action.
   */
  lifecycleGate: import("@/lib/server/lifecycle/scan-gate").LifecycleGateResult;
}

/** Input for resumeAutoActionsAction — continues a paused auto-action flow. */
export interface ResumeAutoActionsInput {
  /** Holder's public code (NOT uuid). */
  holderCode: string;
  /** action_definition IDs to execute in order (from pendingAutoActionIds). */
  pendingActionIds: string[];
  /** Error messages being overridden — stored in each action's metadata. */
  overrideValidationErrors: string[];
  /**
   * `action_logs.id` of the scan that paused, from the pausing call's
   * `ScanWithAutoActionsResult.scanLogId`.
   *
   * Stamped onto every action this resume executes, so a scan that paused for
   * an override and was then confirmed stays ONE feed entry instead of
   * splitting into a scan group plus a handful of orphan action rows.
   *
   * Optional: an older client, or a resume triggered from somewhere that never
   * had a scan, simply produces uncorrelated rows — which render standalone.
   */
  scanLogId?: string | null;
}

// ─── Action Definition with target field info ────────────────────────────────

/** ActionDefinition enriched with the target field's name and type */
export interface ActionDefinitionWithField extends ActionDefinition {
  targetFieldName: string;
  targetFieldLabel: string;
  targetFieldType: FieldType;
}

// ─── Scan Validation inputs ──────────────────────────────────────────────────

export type ScanValidationSeverity = "error" | "warning";

export interface CreateScanValidationInput {
  fieldDefinitionId: string;
  rule: string;
  value?: unknown;
  errorMessage: string;
  severity?: ScanValidationSeverity;
  position?: number;
}

export interface UpdateScanValidationInput {
  rule?: string;
  value?: unknown;
  errorMessage?: string;
  severity?: ScanValidationSeverity;
  position?: number;
  isActive?: boolean;
}

// ─── Scan Validation enriched ────────────────────────────────────────────────

/** ScanValidation enriched with field metadata */
export interface ScanValidationWithField extends ScanValidation {
  fieldName: string;
  fieldLabel: string;
  fieldType: FieldType;
  /**
   * Mandatory flag of the target field definition.
   *
   * Travels with the rule rather than with the value on purpose: a field left
   * blank on holder creation has no `field_values` row at all, so it is absent
   * from `EnrichedFieldValue[]` and its `isRequired` would be unreachable at
   * scan time. Drives the empty-value skip in `validateScan`.
   */
  fieldIsRequired: boolean;
}

// ─── TenantMember inputs ─────────────────────────────────────────────────────

export interface AddMemberInput {
  role: TenantRole;
}

export interface UpdateMemberRoleInput {
  role: TenantRole;
}

/** Member row enriched with the auth user's name and email for display. */
export interface MemberWithUser extends TenantMember {
  userName: string;
  userEmail: string;
  userUsername: string | null;
  /** Object key of the user's avatar (Better Auth `user.image` column). */
  userImage: string | null;
}

/** Invitation row enriched with the inviter's name. */
export interface InvitationWithInviter extends MemberInvitation {
  inviterName: string;
}

/** Input for updating a member's Better Auth user profile. */
export interface UpdateMemberProfileInput {
  name?: string;
  email?: string;
}

/** Input for creating a member invitation. */
export interface CreateInvitationInput {
  email: string;
  role: TenantRole;
  invitedByUserId: string;
  token: string;
  expiresAt: Date;
}

// ─── Holder Design inputs ───────────────────────────────────────────────────────

export type DesignKind = CardDesign["kind"];
export type DimensionUnit = CardDesign["unit"];

export interface CreateCardDesignInput {
  name: string;
  description?: string | null;
  kind: DesignKind;
  widthUnits: number;
  heightUnits: number;
  unit: DimensionUnit;
  /**
   * Optional physical download size in centimetres. Left unset by the create
   * modal — a new design exports at the legacy size until configured.
   */
  outputWidthCm?: number | null;
  outputHeightCm?: number | null;
}

export interface UpdateCardDesignInput {
  name?: string;
  description?: string | null;
  widthUnits?: number;
  heightUnits?: number;
  unit?: DimensionUnit;
  layout?: Record<string, unknown>;
  /**
   * Physical download size in centimetres. Both-or-neither: passing `null` for
   * both clears the configuration and reverts that design to the legacy export
   * size. Omitting them leaves the stored values untouched.
   */
  outputWidthCm?: number | null;
  outputHeightCm?: number | null;
  /** Editor-only: whether the two cm fields follow the design's aspect ratio. */
  outputLockAspect?: boolean;
}

export interface ListCardDesignsOptions {
  kind?: DesignKind;
}

/** Result of validateDesignAgainstHolderType. */
export interface CardDesignValidationResult {
  ok: boolean;
  /** Field definition IDs referenced in the layout that are missing or incompatible. */
  missingFieldBindings: string[];
}

// ─── Dashboard Settings inputs ───────────────────────────────────────────────

export interface UpsertDashboardSettingsInput {
  feedLimit?: number;
  showScanEntries?: boolean;
  showActionEntries?: boolean;
  /** When true, operators can override error-level validation failures via modal confirmation. */
  allowOverrideOnError?: boolean;
}

// ─── Holder Type Summary Fields inputs ─────────────────────────────────────────

export interface SetHolderTypeSummaryFieldsInput {
  /** Ordered list of fieldDefinitionIds to show in the activity feed summary. */
  fieldDefinitionIds: string[];
}

// ─── Holder Type Active Zone Fields (ActiveHolderZone 3×3 grid) ──────────────────

/**
 * One cell assignment in the ActiveHolderZone grid, as submitted by the settings
 * editor. Geometry is validated by the Server Action before it reaches the DAL.
 */
export interface ActiveZoneCellInput {
  fieldDefinitionId: string;
  /** Cell index 0..8. row = floor(position / 3), col = position % 3. */
  position: number;
  /** 1 = one cell. 2 = photo also occupying the cell at position + 3. */
  rowSpan: 1 | 2;
}

export interface SetHolderTypeActiveZoneFieldsInput {
  /** Full replacement layout. An empty array clears the holder type's grid. */
  cells: ActiveZoneCellInput[];
}

/**
 * One configured grid cell resolved against its field definition, ready to
 * render. Carries `label` and `fieldType` so the panel can draw a configured
 * cell whose holder holds no value for it — `holder.fields` omits fields with no
 * `field_values` row, so resolving labels from the holder alone would silently
 * drop those cells and shift the grid.
 */
export interface ActiveZoneFieldConfig {
  fieldDefinitionId: string;
  label: string;
  fieldType: FieldType;
  position: number;
  rowSpan: number;
}

// ─── Activity Feed ───────────────────────────────────────────────────────────

/** A single entry in the operational dashboard activity feed. */
/**
 * One configured summary field of a holder type, without any holder's value.
 * Shipped to the dashboard client so it can build feed rows for its own scans
 * locally. See `getFeedSummaryFieldConfig`.
 */
export interface FeedSummaryFieldConfig {
  fieldDefinitionId: string;
  label: string;
  fieldType: ActivityFeedSummaryField["fieldType"];
}

export interface ActivityFeedEntry {
  id: string;
  logType: LogType;
  holderId: string;
  /** Public holder code (for display and navigation). */
  holderCode: string;
  /** Holder type name (for display). */
  holderTypeName: string;
  /** Holder type UUID (for routing). */
  holderTypeId: string;
  /** Action definition UUID (null for scan entries). */
  actionDefinitionId: string | null;
  /** Action name (null for scan entries). */
  actionName: string | null;
  /**
   * Route serving the holder's primary photo (lowest-position active photo
   * field), or null when the holder type has no photo field or none was uploaded.
   * Stable per holder and session-authenticated — NOT a signed storage URL. See
   * `holderPhotoRoute` in `src/lib/storage/photo-routes.ts`.
   */
  holderPhotoUrl: string | null;
  executedAt: Date;
  executedBy: string | null;
  metadata: unknown;
  /**
   * True when the action was executed with error-level validation failures
   * present (operator chose to override). Extracted from metadata.operator_override.
   */
  operatorOverride: boolean;
  /**
   * True on a scan refused because the card presented was blocked. Projected out
   * of metadata by BOTH builders, like `scanLogId`.
   */
  credentialBlocked: boolean;
  /**
   * `action_logs.id` of the scan this action row belongs to, or null.
   *
   * Projected out of `metadata.scanLogId` by BOTH builders — the DAL reads it
   * from the stored jsonb, `feed-entries.ts` sets it directly — so
   * `groupFeedRows` reads one typed field instead of casting `unknown` at
   * render time. Null on scan rows themselves (a scan anchors its group rather
   * than joining one), on manual actions, and on every row written before
   * 2026-08-25 (there is no backfill, by design).
   */
  scanLogId: string | null;
  /**
   * True when this action row is a presence toggle. Derived from the join
   * server-side (`isPresenceRowSql`) and from the holder type's presence action
   * id client-side. Renderers branch on THIS, never on `action_type`.
   */
  isPresence: boolean;
  /**
   * For a presence row, the value the toggle settled on: `true` = now inside.
   * Feeds `presenceDirectionLabel`. Null on every non-presence row.
   */
  presenceAfterValue: boolean | null;
  /**
   * Selected field values for this holder, configured per holder type via
   * holder_type_summary_fields. Surfaced inline so operators can identify holders.
   */
  summaryFields: ActivityFeedSummaryField[];
}

/** A single field value shown inline on an activity feed entry. */
export interface ActivityFeedSummaryField {
  fieldDefinitionId: string;
  label: string;
  fieldType: FieldType;
  value: unknown;
}

/** Options for the getActivityFeed DAL function. */
export interface ActivityFeedOptions {
  /**
   * Max RAW rows to return. Callers rendering the feed pass
   * `feedRawBudget(feedLimit)`, not the tenant's display limit — the display
   * limit counts grouped entries and is applied by `ActivityFeed`.
   */
  limit?: number;
  /** Include scan-only entries. Default: true. */
  includeScanEntries?: boolean;
  /** Include action execution entries. Default: true. */
  includeActionEntries?: boolean;
}

// ─── Action History ───────────────────────────────────────────────────────────

export type FieldFilterOperator =
  | 'contains' | 'starts_with' | 'equals_text'
  | 'eq' | 'gt' | 'lt' | 'gte' | 'lte' | 'between'
  | 'is_true' | 'is_false'
  | 'date_eq' | 'date_before' | 'date_after' | 'date_between';

export interface FieldFilter {
  fieldDefinitionIds: string[];
  operator: FieldFilterOperator;
  /** Scalar for most operators. { min, max } for 'between' / 'date_between'. */
  value: unknown;
}

export interface ActionHistoryFilters {
  dateFrom?: Date;
  dateTo?: Date;
  /**
   * Log types to include. `undefined` means no constraint; an EMPTY array means
   * "nothing matches" (the user deselected every type) and is honoured as such
   * — see `buildWhere`.
   */
  logTypes?: LogType[];
  holderTypeIds?: string[];
  actionDefinitionIds?: string[];
  executedBy?: string;
  holderCode?: string;
  /**
   * Applied independently of `holderTypeIds`: each filter carries its own
   * `fieldDefinitionIds` (one per holder type), so it is self-contained.
   */
  fieldFilters?: FieldFilter[];
}

export interface ActionHistoryEntry {
  id: string;
  /**
   * Widened past `scan | action` by A2: `/history` is the audit surface, so it
   * shows `card_edit` and `lifecycle` rows too. The dashboard FEED still shows
   * only scans and actions — see `getActivityFeed`'s whitelist.
   */
  logType: LogType;
  holderId: string;
  /**
   * The holder's code TODAY. Everything addressable is built from this — the
   * detail link, the photo route — so it must stay live even when the holder was
   * renamed after this row was written. For display, prefer `holderCodeAtEvent`.
   */
  holderCode: string;
  /**
   * The holder's `updatedAt` TODAY — cache-busting token for the photo route,
   * live for the same reason `holderCode` is. Never frozen to the event: the
   * thumbnail resolves the holder's current photo, so a stale token would pin a
   * stale image. See `holderPhotoRoute`.
   */
  holderUpdatedAt: Date;
  holderTypeId: string;
  /** The holder type's name TODAY. For display, prefer `holderTypeNameAtEvent`. */
  holderTypeName: string;
  /**
   * The holder's code AS OF this event, from the frozen snapshot. Null for a row
   * written before migration 0022, which has no snapshot to read.
   */
  holderCodeAtEvent: string | null;
  /** The holder type's name AS OF this event. Null for a pre-0022 row. */
  holderTypeNameAtEvent: string | null;
  /**
   * Whether this row resolved a snapshot. False for pre-0022 rows, whose
   * summary values come from the live join and whose Detail column falls back
   * to `metadata.before_value` / `after_value`. There is no backfill.
   */
  hasSnapshot: boolean;
  /** Whether this row's event actually changed the holder (`snapshot_created`). */
  snapshotCreated: boolean;
  /**
   * Field-level changes this event produced, with the newest labels.
   *
   * Ordered for READING — identity first, then by label — not in payload order,
   * which is `fieldDefinitionId` order because the content hash has to be
   * reproducible. See `orderChangesForDisplay`.
   *
   * Empty unless the row both resolved a snapshot AND created it. System fields
   * are INCLUDED: filtering them is a presentation decision each renderer makes
   * with `excludeSystemFields`. `photo` changes carry a boolean presence flag,
   * never the object key.
   */
  snapshotChanges: SnapshotFieldChange[];
  actionDefinitionId: string | null;
  actionName: string | null;
  actionColor: string | null;
  actionIcon: string | null;
  executedAt: Date;
  executedBy: string | null;
  executedByName: string | null;
  metadata: Record<string, unknown> | null;
  operatorOverride: boolean;
  /**
   * True when this action row is a presence toggle — i.e. its target field is
   * its holder type's `presence_field_definition_id`.
   *
   * Derived at read time from the join, never stored. Renderers stay dumb: they
   * read this flag and never reason about presence themselves. See
   * `isPresenceRowSql`.
   */
  isPresence: boolean;
  summaryFields: ActionHistorySummaryField[];
}

/** A single summary field value shown in the history table's "Resumen" column. */
export interface ActionHistorySummaryField {
  /** The holder's own field_definition_id — addresses the photo object by route. */
  fieldDefinitionId: string;
  label: string;
  fieldType: FieldType;
  /**
   * Extracted field value. For `photo` fields this is a boolean presence flag,
   * never the object key: the thumbnail is addressed through
   * `holderPhotoRoute(holderCode, { fieldDefinitionId })`, so the key has no reason
   * to reach the browser. See ADR `2026-08-02-card-list-photos-stable-route.md`.
   */
  value: unknown;
}

export interface HistoryFilterOptions {
  holderTypes: { id: string; name: string }[];
  actionDefinitions: { id: string; name: string; holderTypeId: string; holderTypeName: string }[];
  users: { id: string; name: string }[];
}

export interface FilterableFieldDefinition {
  id: string;
  name: string;
  label: string;
  fieldType: FieldType;
  validationRules: unknown | null;
  /** True for a server-provisioned field — see `excludeSystemFields`. */
  isSystem: boolean;
}

/**
 * A "common" field that appears (same name + fieldType) across one or more
 * holder types. Used by FieldFilterBuilder to support multi-type filtering.
 *
 * fieldDefinitionIds contains one UUID per holder type that has this field,
 * in the same order as the holderTypeIds input to getCommonFieldDefinitions().
 */
export interface CommonFieldDefinition {
  name: string;
  label: string;
  fieldType: FieldType;
  validationRules: unknown | null;
  /** One field definition ID per holder type that has this field. */
  fieldDefinitionIds: string[];
  /**
   * True when the underlying field definitions are server-provisioned. A
   * system field is system in every holder type that has it (provisioning is the
   * only writer), so the flag is unambiguous across the intersection.
   */
  isSystem: boolean;
}
