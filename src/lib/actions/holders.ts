/**
 * Server Actions — Holders
 *
 * Create, read, update, delete and search operations on holders.
 * All tenant-scoped; tenantId is always taken from the session.
 *
 * Role matrix:
 *   OPERATOR: read holders, search, list, execute operational scans
 *   ADMIN:    above + create, update values, update code, delete
 *   MASTER:   all (inherits admin)
 */

"use server";

import { z } from "zod";
import {
  actionHandler,
  requireOperator,
  requireAdmin,
  HolderArchivedError,
  CredentialBlockedError,
  type ActionResult,
} from "@/lib/api";
import {
  createHolder,
  getHolderByCode,
  getHolderById,
  getHolderByCredential,
  getScanCredentialStatus,
  updateHolder,
  updateHolderCode,
  listHolders,
  searchHolders,
  getScanValidationsByHolderType,
  getAutoExecuteActions,
  getActionsForHolderType,
  logScanEntry,
  executeAction,
  getDashboardSettings,
} from "@/lib/dal";
import {
  CREDENTIAL_BLOCKED_METADATA_KEY,
  SCAN_LOG_ID_METADATA_KEY,
} from "@/lib/dal/metadata-keys";
import { loadClientSnapshots } from "@/lib/snapshots";
import type {
  HolderWithFields,
  PaginatedResult,
  SearchHoldersInput,
  ScanWithAutoActionsResult,
  AutoActionResult,
  ValidateBeforeActionResult,
  ResumeAutoActionsInput,
} from "@/lib/dal";
import {
  deactivateHolder,
  resolveLifecycleGate,
  buildLifecycleScanCheck,
} from "@/lib/server/lifecycle";
import {
  resolveCredentialGate,
  type CredentialGateResult,
} from "@/lib/server/credentials/credential-gate";
import {
  validateScan,
  hasErrorLevelFailures,
  getErrorLevelChecks,
  type ScanValidationResult,
} from "@/lib/validation/scan-validator";
import { CREDENTIAL_SCAN_MESSAGES } from "@/lib/validation/messages";
import {
  stripHolderPhotoKeys,
  stripHolderListPhotoKeys,
} from "@/lib/dal/photo-urls";

// ─── Composite types ──────────────────────────────────────────────────────────

/** Holder data enriched with scan validation results, returned on lookup/scan. */
export interface HolderScanResult {
  holder: HolderWithFields;
  scanResult: ScanValidationResult;
}

/** What a code read on the informational scan page leads to. */
export interface ResolvedScanCode {
  /** Public number of the holder the credential belongs to. */
  holderCode: string;
  credentialGate: CredentialGateResult;
}

/**
 * Redact the result holder's photo object keys to presence flags.
 *
 * `ActiveHolderZone` renders photo cells through the stable route
 * (`holderPhotoRoute`), so it needs to know a photo exists and nothing more —
 * ADR `2026-08-25-active-card-zone-stable-photo-route.md`. This used to sign
 * the keys instead, from when the panel read the value as an `<img src>`; that
 * shipped a bearer-token URL the client no longer looks at, and left the two
 * paths that forgot to call it shipping the raw key.
 *
 * Runs after `actionHandler` so validation (which used the raw holder, and never
 * reads photo values) is untouched.
 */
function stripScanResultPhotos(
  result: ActionResult<ScanWithAutoActionsResult>,
): ActionResult<ScanWithAutoActionsResult> {
  if (!result.success) return result;
  return {
    ...result,
    data: { ...result.data, holder: stripHolderPhotoKeys(result.data.holder) },
  };
}

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const SearchOperatorSchema = z.enum([
  "contains", "starts_with", "equals_text",
  "eq", "gt", "lt", "gte", "lte", "between",
  "is_true", "is_false",
  "date_eq", "date_before", "date_after", "date_between",
]);

const SearchFilterSchema = z.object({
  fieldDefinitionIds: z.array(z.string().uuid()).min(1),
  operator: SearchOperatorSchema,
  value: z.unknown(),
});

const CreateHolderSchema = z.object({
  holderTypeId: z.string().uuid(),
  /**
   * Client-facing code. Optional: omit it (or send it blank) and the DAL
   * allocates a random numeric one, unique within the tenant. A code that IS
   * sent is used verbatim — any charset, no extra validation, because it
   * usually comes off a pre-existing physical card.
   */
  code: z.string().max(100).optional(),
  /** Values keyed by fieldDefinitionId. */
  values: z.record(z.string().uuid(), z.unknown()),
});

const UpdateHolderSchema = z.object({
  /** Values keyed by fieldDefinitionId. */
  values: z.record(z.string().uuid(), z.unknown()),
});

const UpdateHolderCodeSchema = z.object({
  newCode: z.string().min(1).max(100),
});

const ListHoldersSchema = z.object({
  holderTypeId: z.string().uuid(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});

const SearchHoldersSchema = z.object({
  holderTypeIds: z.array(z.string().uuid()).min(1),
  codeContains: z.string().optional(),
  filters: z.array(SearchFilterSchema).optional(),
  status: z.enum(["all", "active", "inactive"]).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});

// ─── OPERATOR actions (read-only + action execution) ─────────────────────────

/**
 * Get a holder by its tenant-scoped code.
 * Also runs all active scan validations and returns results alongside the holder.
 * This is the INFORMATIONAL lookup — it does NOT log a scan entry or run auto-actions.
 * @role operator | admin | master
 */
export async function getHolderByCodeAction(
  code: string,
): Promise<ActionResult<HolderScanResult>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const holder = await getHolderByCode(code, tenantId);

    // Run scan validations (never throws — informational only). Validated on
    // the raw holder: the rules read typed values, never photo keys.
    const svRules = await getScanValidationsByHolderType(holder.holderTypeId, tenantId);
    const scanResult = validateScan(holder.fields, svRules);

    // Both callers are client components that address photos through the
    // stable route, so the key must not cross — see `stripHolderPhotoKeys`.
    return { holder: stripHolderPhotoKeys(holder), scanResult };
  });
}

/**
 * Find which holder a code read on `/holders/scan` belongs to.
 * INFORMATIONAL, like the page that calls it: no scan log, no auto-actions.
 * @role operator | admin | master
 */
export async function resolveScanCodeAction(
  identifier: string,
): Promise<ActionResult<ResolvedScanCode>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const { credential, holder } = await getHolderByCredential(identifier, tenantId);
    return {
      holderCode: holder.code,
      credentialGate: resolveCredentialGate(credential.status),
    };
  });
}

/**
 * Operational holder scan: logs a scan entry, runs auto-execute actions
 * sequentially (with re-validation between each), and returns full results.
 *
 * Flow:
 *   1. Resolve the credential to its holder + run initial scan validations.
 *   2. Log scan entry (log_type = "scan"), naming the credential. A blocked
 *      credential, like an archived holder, ends here: denied, no override.
 *   3. Fetch dashboard settings to check allow_override_on_error.
 *   4. If initial validations have error-level failures:
 *        - allow_override_on_error=true  → PAUSE (pausedForConfirmation=true)
 *        - allow_override_on_error=false → BLOCK (hasBlockingErrors=true, no modal)
 *   5. Execute each is_auto_execute action in order. After each action re-fetch
 *      the holder and re-evaluate validations. If error-level failures mid-loop:
 *        - allow_override_on_error=true  → PAUSE with remaining actions
 *        - allow_override_on_error=false → STOP permanently
 *   6. Return final holder state, per-action results, and final validation state.
 *
 * @role operator | admin | master
 */
export async function executeScanWithAutoActionsAction(
  code: string,
): Promise<ActionResult<ScanWithAutoActionsResult>> {
  const result = await actionHandler(async () => {
    const { userId, tenantId } = await requireOperator();

    // 1. Resolve what was read (throws NotFoundError if not found). Only
    //    credentials open: `holders.code` is never consulted here.
    const { credential, holder } = await getHolderByCredential(code, tenantId);
    const credentialGate = resolveCredentialGate(credential.status);
    const isCredentialBlocked = credentialGate.outcome === "denied_blocked";

    // 2. Run initial scan validations (pure — never throws)
    const svRules = await getScanValidationsByHolderType(holder.holderTypeId, tenantId);
    const baseScanResult = validateScan(holder.fields, svRules);

    // 3. Log the scan entry (log_type = "scan"). ALWAYS — an operational scan is
    //    a real physical event and is logged even for an archived holder
    //    (constraint #10). The lifecycle gate below only affects what runs next.
    //    Its id is CAPTURED: every auto-action below stamps it into
    //    metadata.scanLogId, which is what groups them under this scan in the
    //    feed. It is also returned to the client so a paused scan can hand it
    //    back to resumeAutoActionsAction.
    const scanLog = await logScanEntry({
      holderId: holder.id,
      tenantId,
      credentialId: credential.id,
      executedBy: userId,
      metadata: {
        method: "operational_scan",
        cardCode: code,
        ...(isCredentialBlocked ? { [CREDENTIAL_BLOCKED_METADATA_KEY]: true } : {}),
      },
    });
    const scanLogId = scanLog.id;
    /** The state the operator's scan OBSERVED — frozen before any action ran. */
    const scanSnapshotId = scanLog.holderSnapshotId;
    /** Correlation stamped on every action this scan causes. */
    const scanCorrelation = { [SCAN_LOG_ID_METADATA_KEY]: scanLogId };

    /**
     * The payloads the client needs to build these rows itself.
     *
     * One query, and the SAME resolution `getActivityFeed` uses, so the rows the
     * client appends now and the rows a Refrescar fetches later are projected by
     * one function from one shape. Photo object keys are stripped on the way.
     */
    const collectSnapshots = (executed: AutoActionResult[] = []) =>
      loadClientSnapshots(tenantId, [
        { holderSnapshotId: scanSnapshotId },
        ...executed.map((a) => ({ holderSnapshotId: a.result?.log.holderSnapshotId ?? null })),
      ]);

    // 4. Fetch dashboard settings to check override flag
    const settings = await getDashboardSettings(tenantId);
    const allowOverride = settings?.allowOverrideOnError ?? false;

    // 5. Evaluate the lifecycle gate once — the holder status does not change
    //    during the auto-action loop, so it is never re-evaluated per action.
    const lifecycleGate = resolveLifecycleGate(holder.status, allowOverride);

    // 5a. Blocked credential or archived holder → hard denial: no auto-actions,
    //     no override, no modal, even when allow_override_on_error is true. The
    //     scan is already logged.
    if (isCredentialBlocked || lifecycleGate.outcome === "denied_archived") {
      return {
        holder,
        scanResult: baseScanResult,
        autoActions: [],
        stoppedByValidation: true,
        stoppedAtAction: null,
        finalValidationResult: baseScanResult,
        hasBlockingErrors: true,
        pausedForConfirmation: false,
        pendingAutoActionIds: null,
        pendingAutoActionNames: null,
        pauseValidationErrors: null,
        lifecycleGate,
        credentialGate,
        scanLogId,

        scanSnapshotId,

        snapshots: await collectSnapshots()  /* no action ran */,
      };
    }

    // 5b. Switched-off holders (inactive/expired) surface as an error-level
    //     scan-validation failure by prepending a synthetic check, so the
    //     existing pause/block machinery drives the override flow with no
    //     special-casing. Active holders keep the real scan result untouched.
    const initialScanResult: ScanValidationResult =
      lifecycleGate.outcome === "allowed"
        ? baseScanResult
        : {
            passed: false,
            results: [buildLifecycleScanCheck(holder.status), ...baseScanResult.results],
          };

    // 6. Block or pause early if initial validations have error-level failures
    //    (real scan validations and/or the synthetic lifecycle check).
    if (hasErrorLevelFailures(initialScanResult)) {
      const autoActionDefs = await getAutoExecuteActions(holder.holderTypeId);
      if (allowOverride) {
        // PAUSE — client will show confirmation modal
        return {
          holder,
          scanResult: initialScanResult,
          autoActions: [],
          stoppedByValidation: true,
          stoppedAtAction: null,
          finalValidationResult: initialScanResult,
          hasBlockingErrors: true,
          pausedForConfirmation: true,
          pendingAutoActionIds: autoActionDefs.map((a) => a.id),
          pendingAutoActionNames: autoActionDefs.map((a) => a.name),
          pauseValidationErrors: getErrorLevelChecks(initialScanResult),
          lifecycleGate,
          credentialGate,
          scanLogId,

          scanSnapshotId,

          snapshots: await collectSnapshots()  /* no action ran */,
        };
      }
      // BLOCK — no modal, buttons disabled
      return {
        holder,
        scanResult: initialScanResult,
        autoActions: [],
        stoppedByValidation: true,
        stoppedAtAction: null,
        finalValidationResult: initialScanResult,
        hasBlockingErrors: true,
        pausedForConfirmation: false,
        pendingAutoActionIds: null,
        pendingAutoActionNames: null,
        pauseValidationErrors: null,
        lifecycleGate,
        credentialGate,
        scanLogId,

        scanSnapshotId,

        snapshots: await collectSnapshots()  /* no action ran */,
      };
    }

    // 7. Execute auto-execute actions sequentially, re-validating after each.
    //    Only reached for active holders (off-states paused/blocked above), so the
    //    lifecycle check is never present in this loop's re-validations.
    const autoActionDefs = await getAutoExecuteActions(holder.holderTypeId);
    const autoActions: AutoActionResult[] = [];
    let currentValidationResult = initialScanResult;
    let stoppedByValidation = false;
    let stoppedAtAction: string | null = null;

    for (let i = 0; i < autoActionDefs.length; i++) {
      const def = autoActionDefs[i];
      try {
        const execResult = await executeAction({
          holderId: holder.id,
          actionDefinitionId: def.id,
          tenantId,
          executedBy: userId,
          metadataExtra: scanCorrelation,
        });
        autoActions.push({
          actionDefinitionId: def.id,
          actionName: def.name,
          success: true,
          result: execResult,
        });

        // Re-fetch holder to get updated field values, then re-validate
        const updatedHolder = await getHolderById(holder.id, tenantId);
        const revalidation = validateScan(updatedHolder.fields, svRules);
        currentValidationResult = revalidation;

        if (hasErrorLevelFailures(revalidation)) {
          stoppedByValidation = true;
          stoppedAtAction = def.name;

          if (allowOverride) {
            // PAUSE — return remaining actions for client modal
            const remainingDefs = autoActionDefs.slice(i + 1);
            const finalHolder = await getHolderById(holder.id, tenantId);
            return {
              holder: finalHolder,
              scanResult: initialScanResult,
              autoActions,
              stoppedByValidation: true,
              stoppedAtAction: def.name,
              finalValidationResult: revalidation,
              hasBlockingErrors: true,
              pausedForConfirmation: true,
              pendingAutoActionIds: remainingDefs.map((a) => a.id),
              pendingAutoActionNames: remainingDefs.map((a) => a.name),
              pauseValidationErrors: getErrorLevelChecks(revalidation),
              lifecycleGate,
              credentialGate,
              scanLogId,

              scanSnapshotId,

              snapshots: await collectSnapshots(autoActions),
            };
          }
          // STOP permanently — no override
          break;
        }
      } catch (err) {
        autoActions.push({
          actionDefinitionId: def.id,
          actionName: def.name,
          success: false,
          error: err instanceof Error ? err.message : "Unknown error",
        });
        stoppedAtAction = def.name;
        break;
      }
    }

    // 8. Fetch final holder state (after all executed actions)
    const finalHolder = await getHolderById(holder.id, tenantId);

    return {
      holder: finalHolder,
      scanResult: initialScanResult,
      autoActions,
      stoppedByValidation,
      stoppedAtAction,
      finalValidationResult: currentValidationResult,
      hasBlockingErrors: hasErrorLevelFailures(currentValidationResult),
      pausedForConfirmation: false,
      pendingAutoActionIds: null,
      pendingAutoActionNames: null,
      pauseValidationErrors: null,
      lifecycleGate,
      credentialGate,
      scanLogId,

      scanSnapshotId,

      snapshots: await collectSnapshots(autoActions),
    };
  });

  return stripScanResultPhotos(result);
}

/**
 * Resumes a paused auto-action flow after operator confirmation.
 *
 * Called when executeScanWithAutoActionsAction returned pausedForConfirmation=true
 * and the operator confirmed they want to continue despite validation errors.
 * All actions executed through this endpoint are logged as operator_override=true.
 *
 * Returns the same ScanWithAutoActionsResult shape so the client handles both
 * responses uniformly (including potential re-pause on mid-loop errors).
 *
 * @role operator | admin | master
 */
export async function resumeAutoActionsAction(
  input: ResumeAutoActionsInput,
): Promise<ActionResult<ScanWithAutoActionsResult>> {
  const result = await actionHandler(async () => {
    const { userId, tenantId } = await requireOperator();

    // 1. Fetch holder by its public code — the scan already resolved it.
    const holder = await getHolderByCode(input.holderCode, tenantId);

    // 2. Re-check settings — setting may have changed while modal was open
    const settings = await getDashboardSettings(tenantId);
    const allowOverride = settings?.allowOverrideOnError ?? false;

    // 2b. Re-evaluate the lifecycle gate — the holder may have been archived while
    //     the modal was open. Archived is never overridable, so refuse the
    //     resume outright rather than run the pending actions.
    const lifecycleGate = resolveLifecycleGate(holder.status, allowOverride);
    if (lifecycleGate.outcome === "denied_archived") {
      throw new HolderArchivedError(lifecycleGate.reason ?? "El titular está archivado");
    }

    // 2c. Same for the credential: it may have been blocked while the modal was
    //     open. It is read from the scan's own log row, not from the client.
    const credentialGate = resolveCredentialGate(
      input.scanLogId
        ? await getScanCredentialStatus(input.scanLogId, holder.id, tenantId)
        : null,
    );
    if (credentialGate.outcome === "denied_blocked") {
      throw new CredentialBlockedError(
        credentialGate.reason ?? CREDENTIAL_SCAN_MESSAGES.blocked,
      );
    }

    // 3. Run current validations for final state tracking
    const svRules = await getScanValidationsByHolderType(holder.holderTypeId, tenantId);
    const initialScanResult = validateScan(holder.fields, svRules);

    const autoActions: AutoActionResult[] = [];
    let currentValidationResult = initialScanResult;
    let stoppedByValidation = false;
    let stoppedAtAction: string | null = null;

    // 4. Execute each pending action in order (with override flag)
    for (let i = 0; i < input.pendingActionIds.length; i++) {
      const actionId = input.pendingActionIds[i];

      // Fetch the action definition name for logging
      let actionName = `action_${actionId.slice(0, 8)}`;
      try {
        const allActions = await getActionsForHolderType(holder.holderTypeId, tenantId);
        const def = allActions.find((a) => a.id === actionId);
        if (def) actionName = def.name;
      } catch {
        // Non-critical — continue with fallback name
      }

      try {
        const execResult = await executeAction({
          holderId: holder.id,
          actionDefinitionId: actionId,
          tenantId,
          executedBy: userId,
          operatorOverride: true,
          overrideValidationErrors: input.overrideValidationErrors,
          // The ORIGINAL scan's id, round-tripped through the confirmation
          // modal. Without it a scan that paused for an override would split
          // into a scan group plus orphan action rows in the feed — the pause
          // can be many seconds long, so no time window could stitch them.
          ...(input.scanLogId
            ? { metadataExtra: { [SCAN_LOG_ID_METADATA_KEY]: input.scanLogId } }
            : {}),
        });
        autoActions.push({
          actionDefinitionId: actionId,
          actionName,
          success: true,
          result: execResult,
        });

        // Re-fetch holder and re-validate after each action
        const updatedHolder = await getHolderByCode(input.holderCode, tenantId);
        const revalidation = validateScan(updatedHolder.fields, svRules);
        currentValidationResult = revalidation;

        if (hasErrorLevelFailures(revalidation)) {
          stoppedByValidation = true;
          stoppedAtAction = actionName;

          if (allowOverride) {
            // PAUSE again — remaining actions after this one
            const remainingIds = input.pendingActionIds.slice(i + 1);
            const remainingNames = remainingIds.map((rid) => {
              const allNames = input.pendingActionIds.map((_, idx) => `action_${idx}`);
              return allNames[i + 1 + (remainingIds.indexOf(rid))] ?? rid.slice(0, 8);
            });
            const finalHolder = await getHolderByCode(input.holderCode, tenantId);
            return {
              holder: finalHolder,
              scanResult: initialScanResult,
              autoActions,
              stoppedByValidation: true,
              stoppedAtAction: actionName,
              finalValidationResult: revalidation,
              hasBlockingErrors: true,
              pausedForConfirmation: true,
              pendingAutoActionIds: remainingIds,
              pendingAutoActionNames: remainingNames,
              pauseValidationErrors: getErrorLevelChecks(revalidation),
              lifecycleGate,
              credentialGate,
              scanLogId: input.scanLogId ?? null,

              // No scan row is written here, so there is no scan snapshot to

              // report. Each resumed action row carries its own, in `snapshots`.

              scanSnapshotId: null,

              snapshots: await loadClientSnapshots(

                tenantId,

                autoActions.map((a) => ({ holderSnapshotId: a.result?.log.holderSnapshotId ?? null })),

              ),
            };
          }
          // No override allowed anymore — stop permanently
          break;
        }
      } catch (err) {
        autoActions.push({
          actionDefinitionId: actionId,
          actionName,
          success: false,
          error: err instanceof Error ? err.message : "Unknown error",
        });
        stoppedAtAction = actionName;
        break;
      }
    }

    // 5. Fetch final holder state
    const finalHolder = await getHolderByCode(input.holderCode, tenantId);

    return {
      holder: finalHolder,
      scanResult: initialScanResult,
      autoActions,
      stoppedByValidation,
      stoppedAtAction,
      finalValidationResult: currentValidationResult,
      hasBlockingErrors: hasErrorLevelFailures(currentValidationResult),
      pausedForConfirmation: false,
      pendingAutoActionIds: null,
      pendingAutoActionNames: null,
      pauseValidationErrors: null,
      lifecycleGate,
      credentialGate,
      scanLogId: input.scanLogId ?? null,

      // No scan row is written here, so there is no scan snapshot to

      // report. Each resumed action row carries its own, in `snapshots`.

      scanSnapshotId: null,

      snapshots: await loadClientSnapshots(

        tenantId,

        autoActions.map((a) => ({ holderSnapshotId: a.result?.log.holderSnapshotId ?? null })),

      ),
    };
  });

  return stripScanResultPhotos(result);
}

/**
 * Validates a holder's current field values against its scan validations.
 * Called before executing a manual action to check whether blocking errors exist.
 * Does NOT log a scan entry or mutate any data.
 *
 * @role operator | admin | master
 */
export async function validateBeforeActionAction(
  holderId: string,
): Promise<ActionResult<ValidateBeforeActionResult>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const holder = await getHolderById(holderId, tenantId);
    const svRules = await getScanValidationsByHolderType(holder.holderTypeId, tenantId);
    const scanResult = validateScan(holder.fields, svRules);

    // Lifecycle gate so the client can pre-empt a denied/blocked action or open
    // the override modal for a switched-off holder. Server-side enforcement still
    // happens in executeActionAction (this is a hint, not the gate of record).
    const settings = await getDashboardSettings(tenantId);
    const lifecycleGate = resolveLifecycleGate(
      holder.status,
      settings?.allowOverrideOnError ?? false,
    );

    return {
      scanResult,
      hasBlockingErrors: hasErrorLevelFailures(scanResult),
      lifecycleGate,
    };
  });
}

/**
 * Get a holder by its internal UUID.
 * @role operator | admin | master
 */
export async function getHolderByIdAction(
  id: string,
): Promise<ActionResult<HolderWithFields>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    return getHolderById(id, tenantId);
  });
}

/**
 * List holders for a given holder type (paginated).
 * @role operator | admin | master
 */
export async function listHoldersAction(
  input: unknown,
): Promise<ActionResult<PaginatedResult<HolderWithFields>>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const data = ListHoldersSchema.parse(input);
    const result = await listHolders(data.holderTypeId, tenantId, {
      limit: data.limit,
      offset: data.offset,
    });
    // List surfaces address photos through the stable route — see
    // `stripHolderListPhotoKeys`.
    return { ...result, data: stripHolderListPhotoKeys(result.data) };
  });
}

/**
 * Search holders with optional code partial match and field filters.
 * @role operator | admin | master
 */
export async function searchHoldersAction(
  input: unknown,
): Promise<ActionResult<PaginatedResult<HolderWithFields>>> {
  return actionHandler(async () => {
    const { tenantId } = await requireOperator();
    const data = SearchHoldersSchema.parse(input);

    const searchInput: SearchHoldersInput = {
      codeContains: data.codeContains,
      filters: data.filters,
      status: data.status,
    };

    const result = await searchHolders(data.holderTypeIds, tenantId, searchInput, {
      limit: data.limit,
      offset: data.offset,
    });
    // List surfaces address photos through the stable route — see
    // `stripHolderListPhotoKeys`.
    return { ...result, data: stripHolderListPhotoKeys(result.data) };
  });
}

// ─── ADMIN actions (holder mutations) ──────────────────────────────────────────

/**
 * Create a new holder for the current tenant.
 * @role admin | master
 */
export async function createHolderAction(
  input: unknown,
): Promise<ActionResult<HolderWithFields>> {
  return actionHandler(async () => {
    const { tenantId } = await requireAdmin();
    const data = CreateHolderSchema.parse(input);
    return createHolder(data.holderTypeId, tenantId, data.code, data.values);
  });
}

/**
 * Update a holder's field values.
 * @role admin | master
 */
export async function updateHolderAction(
  code: string,
  input: unknown,
): Promise<ActionResult<HolderWithFields>> {
  return actionHandler(async () => {
    // `userId` is threaded through so the `card_edit` audit row records WHO
    // edited the holder. The DAL never reads it from a global.
    const { tenantId, userId } = await requireAdmin();
    const data = UpdateHolderSchema.parse(input);
    return updateHolder(code, tenantId, data.values, userId);
  });
}

/**
 * Change a holder's public code.
 * Returns the full holder with enriched field values after the update.
 * @role admin | master
 */
export async function updateHolderCodeAction(
  id: string,
  input: unknown,
): Promise<ActionResult<HolderWithFields>> {
  return actionHandler(async () => {
    const { tenantId, userId } = await requireAdmin();
    const { newCode } = UpdateHolderCodeSchema.parse(input);
    // updateHolderCode returns the plain Holder row; fetch enriched result after.
    // `userId` is threaded so the `card_edit` row records WHO renamed the holder.
    await updateHolderCode(id, tenantId, newCode, userId);
    return getHolderById(id, tenantId);
  });
}

/**
 * Switch a holder off, looked up by its public code.
 *
 * @deprecated Misleading name — this never deleted anything, it set the holder to
 * `inactive`. Prefer the explicit lifecycle actions in
 * `src/lib/actions/lifecycle.ts` (`deactivateHolderAction` / `archiveHolderAction`),
 * which take a holder id. Kept as a thin wrapper so the behaviour stays reachable
 * by code; it now routes through the lifecycle service so the transition is
 * validated and audited like every other one.
 *
 * @role admin | master
 */
export async function deleteHolderAction(
  code: string,
): Promise<ActionResult<void>> {
  return actionHandler(async () => {
    const { userId, tenantId } = await requireAdmin();
    const holder = await getHolderByCode(code, tenantId);
    await deactivateHolder(holder.id, { userId, tenantId });
  });
}
