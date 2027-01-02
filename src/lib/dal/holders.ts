/**
 * Holders DAL
 *
 * CRUD operations for holders (people, dwellings or vouchers in the registry).
 * Holders are always identified externally by their `code` (tenant-scoped),
 * never by their internal UUID. The primary lookup path is (tenant_id, code).
 */

import {
  eq,
  and,
  asc,
  desc,
  like,
  count,
  sql,
  inArray,
  exists,
  or,
} from "drizzle-orm";
import { db } from "@/lib/db";
import { fieldValueTextEquals, fieldValueTextIlike } from "./field-value-sql";
import {
  actionLogs,
  holders,
  holderTypes,
  fieldValues,
  user,
  credentials,
  HOLDERS_TENANT_CODE_UNIQUE,
  CREDENTIALS_TENANT_IDENTIFIER_UNIQUE,
} from "@/lib/db/schema";
import { isUniqueViolation } from "@/lib/db/pg-errors";
import { withGeneratedCode } from "@/lib/card-codes";
import {
  NotFoundError,
  ValidationError,
  DuplicateCodeError,
} from "./errors";
import { notArchived, onlyArchived } from "./scopes";
import { assertHolderTypeInTenant } from "./tenant-scope";
import { getFieldDefinitionsByHolderType } from "./field-definitions";
import { mapValueToColumn, extractValue } from "./field-values";
import { validateHolder as runEngineValidation } from "@/lib/validation";
import { captureHolderSnapshot } from "@/lib/snapshots";
import type {
  Holder,
  HolderWithFields,
  EnrichedFieldValue,
  FieldValueMap,
  FieldDefinition,
  LifecycleStatus,
  PaginationOptions,
  PaginatedResult,
  SearchHoldersInput,
  SearchFilter,
  ArchivedHolderListItem,
} from "./types";

// ─── Internal helpers ───────────────────────────────────────────────────────

/**
 * Enrich raw field value rows with their definition metadata.
 * Returns an array sorted by field definition position.
 *
 * @param definitions - The holder type's definitions, or the pending read of
 *   them: the two reads are independent, and waiting for both at once saves a
 *   network round trip on Neon.
 */
async function enrichFieldValues(
  holderId: string,
  definitions: FieldDefinition[] | Promise<FieldDefinition[]>,
): Promise<EnrichedFieldValue[]> {
  const [defs, rows] = await Promise.all([
    definitions,
    db.select().from(fieldValues).where(eq(fieldValues.holderId, holderId)),
  ]);

  const defsMap = new Map(defs.map((d) => [d.id, d]));

  return rows
    .map((row) => {
      const def = defsMap.get(row.fieldDefinitionId);
      if (!def) return null;
      return {
        fieldDefinitionId: def.id,
        name: def.name,
        label: def.label,
        fieldType: def.fieldType,
        isRequired: def.isRequired,
        isSystem: def.isSystem,
        value: extractValue(row, def.fieldType),
        raw: row,
      } satisfies EnrichedFieldValue;
    })
    .filter((v): v is EnrichedFieldValue => v !== null)
    .sort((a, b) => {
      const posA = defs.find((d) => d.id === a.fieldDefinitionId)?.position ?? 0;
      const posB = defs.find((d) => d.id === b.fieldDefinitionId)?.position ?? 0;
      return posA - posB;
    });
}

/**
 * Validate field values using the shared validation engine.
 *
 * Delegates to validateHolder() from @/lib/validation, which runs the same
 * logic as the frontend form validation. Throws ValidationError with a
 * human-readable message listing all failures if any rule is violated.
 *
 * Also validates unknown field IDs (not belonging to this holder type).
 *
 * @throws {ValidationError} If any required field is missing or a rule fails.
 */
function validateFieldValues(
  values: FieldValueMap,
  defs: FieldDefinition[],
): void {
  // Guard: reject values for unknown/inactive field definitions.
  const knownIds = new Set(defs.map((d) => d.id));
  for (const fdId of Object.keys(values)) {
    if (!knownIds.has(fdId)) {
      throw new ValidationError(
        `Unknown field definition ID: ${fdId}. ` +
          `It may not belong to this holder type or has been deactivated.`,
      );
    }
  }

  // Run the shared engine (same logic as the frontend).
  const result = runEngineValidation(
    defs.map((d) => ({
      id: d.id,
      name: d.name,
      label: d.label,
      fieldType: d.fieldType,
      isRequired: d.isRequired,
      validationRules: d.validationRules as import("@/lib/validation").ValidationRules | null,
    })),
    values as Record<string, unknown>,
  );

  if (!result.valid) {
    const summary = result.errors.map((e) => `• ${e.message}`).join("\n");
    throw new ValidationError(`Holder validation failed:\n${summary}`);
  }

  // Also validate raw type compatibility via mapValueToColumn so the DB
  // layer never receives a value in the wrong typed column.
  const defsMap = new Map(defs.map((d) => [d.id, d]));
  for (const [fdId, value] of Object.entries(values)) {
    if (value !== null && value !== undefined) {
      mapValueToColumn(defsMap.get(fdId)!.fieldType, value);
    }
  }
}

/**
 * Insert field value rows for a holder.
 * Skips null/undefined values.
 */
async function insertFieldValues(
  holderId: string,
  values: FieldValueMap,
  defs: FieldDefinition[],
): Promise<void> {
  const defsMap = new Map(defs.map((d) => [d.id, d]));
  const rows = Object.entries(values)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([fdId, value]) => {
      const def = defsMap.get(fdId)!;
      return {
        holderId,
        fieldDefinitionId: fdId,
        ...mapValueToColumn(def.fieldType, value),
      };
    });

  if (rows.length > 0) {
    await db.insert(fieldValues).values(rows);
  }
}

/**
 * Whether a code is taken in a tenant: as some holder's number, or as the
 * identifier of any credential. Both count, because a holder's number doubles as
 * the identifier of its first card.
 */
async function isCodeTaken(code: string, tenantId: string): Promise<boolean> {
  const [byHolder, byCredential] = await Promise.all([
    db
      .select({ id: holders.id })
      .from(holders)
      .where(and(eq(holders.tenantId, tenantId), eq(holders.code, code)))
      .limit(1),
    db
      .select({ id: credentials.id })
      .from(credentials)
      .where(
        and(eq(credentials.tenantId, tenantId), eq(credentials.identifier, code)),
      )
      .limit(1),
  ]);
  return byHolder.length > 0 || byCredential.length > 0;
}

/**
 * Insert the holder row and its first physical credential, and return the holder.
 *
 * ⚠️ ONE statement, not two: the Neon HTTP driver has no interactive
 * transactions, and a holder left without a credential is a person whose card
 * does not open. The id is generated here so both rows can name it; foreign keys
 * are checked at the end of the statement, so their order does not matter.
 */
async function insertHolderRow(
  holderTypeId: string,
  tenantId: string,
  code: string,
): Promise<Holder> {
  const id = crypto.randomUUID();
  const firstCredential = db.$with("first_credential").as(
    db
      .insert(credentials)
      .values({ tenantId, holderId: id, type: "physical_card", identifier: code })
      .returning({ id: credentials.id }),
  );

  const [holder] = await db
    .with(firstCredential)
    .insert(holders)
    .values({ id, holderTypeId, tenantId, code })
    .returning();

  return holder;
}

/**
 * Insert attempt for an autogenerated candidate code.
 *
 * Resolves `null` when that exact code is already taken in this tenant, which
 * is the allocation loop's signal to generate another one. The match is
 * narrowed by name to the two unique constraints a code can hit, the holder's
 * `(tenant_id, code)` and the credential's `(tenant_id, identifier)`: a violation of any
 * other constraint — or any other failure whatsoever — propagates untouched,
 * so a real bug can never be retried away as a code collision.
 */
async function insertHolderRowIfCodeIsFree(
  holderTypeId: string,
  tenantId: string,
  code: string,
): Promise<Holder | null> {
  try {
    return await insertHolderRow(holderTypeId, tenantId, code);
  } catch (error) {
    if (
      isUniqueViolation(error, HOLDERS_TENANT_CODE_UNIQUE) ||
      isUniqueViolation(error, CREDENTIALS_TENANT_IDENTIFIER_UNIQUE)
    ) {
      return null;
    }
    throw error;
  }
}

/**
 * Attach a holder row's enriched field values.
 *
 * Exported for the other DAL modules that find a holder by something other than
 * its own columns (see `credentials.ts`). The row must already be tenant-checked.
 */
export async function withFieldValues(
  holder: Holder,
  tenantId: string,
): Promise<HolderWithFields> {
  const fields = await enrichFieldValues(
    holder.id,
    getFieldDefinitionsByHolderType(holder.holderTypeId, tenantId),
  );
  return { ...holder, fields };
}

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Create a new holder with its field values.
 *
 * Validates:
 * 1. Code uniqueness within the tenant, among holders and credentials.
 * 2. All required fields have values.
 * 3. Value types match their field definitions.
 *
 * ## Code handling
 *
 * - **Given a code** — used verbatim, whatever its charset (it is usually
 *   printed on a pre-existing physical card). Checked for uniqueness up front
 *   and rejected with `DuplicateCodeError`, exactly as it always has been.
 * - **No code** (absent, or blank) — the holder gets a random purely-numeric code
 *   allocated by `withGeneratedCode`: generate, attempt the insert, and on a
 *   `(tenant_id, code)` collision generate another. There is deliberately **no**
 *   pre-check SELECT on that path — the Neon HTTP driver has no interactive
 *   transactions, so a check-then-insert would be racy; the unique index is the
 *   arbiter. See `src/lib/card-codes/` for the adaptive length policy.
 *
 * The holder is born with one physical credential carrying that same code — see
 * `insertHolderRow`.
 *
 * Only the holder row and that credential are inside the retry loop. Field values are written
 * afterwards, once a code is secured, so a collision can never leave orphans.
 *
 * @param holderTypeId - Holder type UUID.
 * @param tenantId   - Tenant UUID.
 * @param code       - Client-facing holder code (unique per tenant). Omit, or
 *                     pass an empty value, to have one generated.
 * @param values     - Field values keyed by field definition ID.
 * @returns The created holder with enriched field values.
 * @throws {NotFoundError} If the holder type does not exist within the tenant.
 * @throws {DuplicateCodeError} If an explicitly given code already exists for this tenant.
 * @throws {ValidationError} On field validation failures.
 * @throws {CardCodeExhaustedError} If no generated code could be placed.
 */
export async function createHolder(
  holderTypeId: string,
  tenantId: string,
  code: string | null | undefined,
  values: FieldValueMap,
): Promise<HolderWithFields> {
  // The holder type comes from the caller: a holder must never point at another
  // tenant's type, whose field definitions it would then hold values for.
  await assertHolderTypeInTenant(holderTypeId, tenantId);

  // A blank code is "no code", not a code made of spaces. Anything else is
  // taken verbatim — never trimmed, never reformatted.
  const manualCode = code != null && code.trim() !== "" ? code : null;

  // Check code uniqueness (manual codes only).
  if (manualCode !== null && (await isCodeTaken(manualCode, tenantId))) {
    throw new DuplicateCodeError(manualCode, tenantId);
  }

  // Get active field definitions for this holder type.
  const defs = await getFieldDefinitionsByHolderType(holderTypeId, tenantId);

  // Validate values before any insert, so a rejected holder leaves no row behind.
  validateFieldValues(values, defs);

  // Insert holder.
  const holder =
    manualCode !== null
      ? await insertHolderRow(holderTypeId, tenantId, manualCode)
      : await withGeneratedCode((candidate) =>
          insertHolderRowIfCodeIsFree(holderTypeId, tenantId, candidate),
        );

  // Insert field values.
  await insertFieldValues(holder.id, values, defs);

  // Freeze the holder's state at birth, so its very first log row already has a
  // V0 to point at rather than lazily bootstrapping one on the first scan.
  // Creation writes NO audit row — holder creation auditing is a separate
  // concern and out of scope here.
  const snapshot = await captureHolderSnapshot(tenantId, holder.id);

  // Return enriched result.
  const fields = await enrichFieldValues(holder.id, defs);
  return { ...holder, currentSnapshotId: snapshot.snapshotId, fields };
}

/**
 * Get a holder by its client-facing code within a tenant.
 *
 * Addresses the RECORD: pages, photos, edits. ⚠️ Not for what a reader sends at
 * the door — that is a credential, see `getHolderByCredential`. Uses the
 * composite index `holders_tenant_code_idx`.
 *
 * @param code     - Client-facing holder code.
 * @param tenantId - Tenant UUID.
 * @returns The holder with all enriched field values.
 * @throws {NotFoundError} If no holder matches within the tenant.
 */
export async function getHolderByCode(
  code: string,
  tenantId: string,
): Promise<HolderWithFields> {
  const [holder] = await db
    .select()
    .from(holders)
    .where(and(eq(holders.tenantId, tenantId), eq(holders.code, code)))
    .limit(1);

  if (!holder) {
    throw new NotFoundError("Titular", `código:"${code}"`);
  }

  return withFieldValues(holder, tenantId);
}

/**
 * Read only a holder's lifecycle status within a tenant.
 *
 * A light lookup (no field enrichment) used by the action-execution gate to
 * decide, server-side, whether the holder may be acted upon given its status.
 * Also confirms the holder belongs to the tenant.
 *
 * @param id       - Holder internal UUID.
 * @param tenantId - Tenant UUID.
 * @returns The holder's `lifecycle_status`.
 * @throws {NotFoundError} If no holder matches within the tenant.
 */
export async function getHolderLifecycleStatus(
  id: string,
  tenantId: string,
): Promise<LifecycleStatus> {
  const [row] = await db
    .select({ status: holders.status })
    .from(holders)
    .where(and(eq(holders.id, id), eq(holders.tenantId, tenantId)))
    .limit(1);

  if (!row) {
    throw new NotFoundError("Holder", id);
  }

  return row.status;
}

/**
 * Count the live (non-archived) holders belonging to a holder type.
 *
 * "Live" mirrors exactly what an archive cascade touches: every holder of the
 * type whose status is not already `archived` (i.e. `active` + `inactive` +
 * `expired`). Used to warn the operator how many holders will be dragged into the
 * trash before archiving a holder type (see `archiveHolderType`).
 *
 * @param holderTypeId - The holder type whose holders are counted.
 * @param tenantId   - Tenant UUID (scopes the count).
 * @returns The number of non-archived holders of that type.
 */
export async function countLiveHoldersForHolderType(
  holderTypeId: string,
  tenantId: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(holders)
    .where(
      and(
        eq(holders.holderTypeId, holderTypeId),
        eq(holders.tenantId, tenantId),
        notArchived(holders.status),
      ),
    );

  return row?.total ?? 0;
}

/**
 * List a tenant's archived (trashed) holders for the "Archived" view (phase 4).
 *
 * Returns only `status = 'archived'` rows, newest first, each resolved to its
 * holder type name and the display name of whoever archived it. The user join is
 * a LEFT join on purpose: `archived_by` is `ON DELETE SET NULL`, so the actor
 * may no longer exist. The internal `id` is included solely as the argument for
 * the restore / purge Server Actions — callers must display `code`, never it.
 *
 * The purge countdown is deliberately NOT computed here: it lives in
 * `src/lib/server/lifecycle/retention.ts` and is applied by the page, keeping
 * the DAL free of any dependency on the lifecycle service.
 *
 * @param tenantId - Tenant UUID (scopes the query).
 * @returns Archived holders, ordered by archive time (most recent first).
 */
export async function listArchivedHolders(
  tenantId: string,
): Promise<ArchivedHolderListItem[]> {
  const rows = await db
    .select({
      id: holders.id,
      code: holders.code,
      holderTypeName: holderTypes.name,
      archivedAt: holders.archivedAt,
      archivedByName: user.name,
      archivedViaTypeId: holders.archivedViaTypeId,
    })
    .from(holders)
    .leftJoin(holderTypes, eq(holders.holderTypeId, holderTypes.id))
    .leftJoin(user, eq(holders.archivedBy, user.id))
    .where(and(eq(holders.tenantId, tenantId), onlyArchived(holders.status)))
    .orderBy(desc(holders.archivedAt));

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    holderTypeName: r.holderTypeName ?? "",
    // Non-null for archived rows, guaranteed by holders_archive_metadata_ck.
    archivedAt: r.archivedAt as Date,
    archivedByName: r.archivedByName ?? null,
    archivedViaType: r.archivedViaTypeId !== null,
  }));
}

/**
 * Get a holder by its internal UUID within a tenant.
 *
 * For internal use and cross-entity relationships.
 *
 * @param id       - Holder internal UUID.
 * @param tenantId - Tenant UUID.
 * @returns The holder with all enriched field values.
 * @throws {NotFoundError} If no holder matches within the tenant.
 */
export async function getHolderById(
  id: string,
  tenantId: string,
): Promise<HolderWithFields> {
  const [holder] = await db
    .select()
    .from(holders)
    .where(and(eq(holders.id, id), eq(holders.tenantId, tenantId)))
    .limit(1);

  if (!holder) {
    throw new NotFoundError("Holder", id);
  }

  return withFieldValues(holder, tenantId);
}

/**
 * Read again a holder the caller already holds, after something changed it.
 *
 * Same result as `getHolderById` in one round trip instead of two: the holder
 * type is already known (it never changes), so row and values are read together.
 *
 * @param known    - Holder previously loaded for this tenant.
 * @param tenantId - Tenant UUID.
 * @throws {NotFoundError} If the holder no longer exists within the tenant.
 */
export async function refreshHolder(
  known: Pick<Holder, "id" | "holderTypeId">,
  tenantId: string,
): Promise<HolderWithFields> {
  const [[holder], fields] = await Promise.all([
    db
      .select()
      .from(holders)
      .where(and(eq(holders.id, known.id), eq(holders.tenantId, tenantId)))
      .limit(1),
    enrichFieldValues(
      known.id,
      getFieldDefinitionsByHolderType(known.holderTypeId, tenantId),
    ),
  ]);

  if (!holder) {
    throw new NotFoundError("Holder", known.id);
  }

  return { ...holder, fields };
}

/**
 * Update a holder's field values, looked up by code + tenant.
 *
 * Uses upsert logic: updates existing field values, inserts new ones
 * (e.g. for fields added after holder creation).
 *
 * ## Auditing
 *
 * A save that actually changed something writes a `log_type = 'card_edit'` row
 * pointing at the new snapshot. Before this existed, a manual edit left no
 * trace at all: there was no record of who changed a holder field, or when.
 *
 * ⚠️ The gate is the CONTENT HASH, not "an UPDATE ran". `useHolderForm` seeds its
 * state from the rendered fields and submits that map WHOLESALE, so an ordinary
 * save re-writes every value including the untouched ones — every one of those
 * upserts reports a row affected. Gating on that would fill the history with
 * empty edit rows. A save that changed no value is a non-event and writes
 * nothing.
 *
 * ## Atomicity
 *
 * The snapshot and its audit row are two statements (neon-http has no
 * interactive transactions), so a failure between them leaves the snapshot
 * without its `card_edit` row. Same failure mode `executeAction` already
 * carries, and the same trade-off.
 *
 * @param code       - Client-facing holder code.
 * @param tenantId   - Tenant UUID.
 * @param values     - Field values keyed by field definition ID.
 * @param executedBy - Auth user ID of the editor, for the audit row. Always
 *                     from the session; null only for non-interactive callers
 *                     (scripts, tests), which then log an actorless edit.
 * @returns The updated holder with enriched field values.
 * @throws {NotFoundError} If no holder matches.
 * @throws {ValidationError} On field validation failures.
 */
export async function updateHolder(
  code: string,
  tenantId: string,
  values: FieldValueMap,
  executedBy?: string | null,
): Promise<HolderWithFields> {
  const [holder] = await db
    .select()
    .from(holders)
    .where(and(eq(holders.tenantId, tenantId), eq(holders.code, code)))
    .limit(1);

  if (!holder) {
    throw new NotFoundError("Holder", `code="${code}" tenant=${tenantId}`);
  }

  const defs = await getFieldDefinitionsByHolderType(holder.holderTypeId, tenantId);
  validateFieldValues(values, defs);

  // Upsert each field value.
  const defsMap = new Map(defs.map((d) => [d.id, d]));
  for (const [fdId, value] of Object.entries(values)) {
    const def = defsMap.get(fdId);
    if (!def) continue;

    const typed = mapValueToColumn(def.fieldType, value);
    await db
      .insert(fieldValues)
      .values({
        holderId: holder.id,
        fieldDefinitionId: fdId,
        ...typed,
      })
      .onConflictDoUpdate({
        target: [fieldValues.holderId, fieldValues.fieldDefinitionId],
        set: { ...typed, updatedAt: new Date() },
      });
  }

  // Update holder's updatedAt timestamp.
  await db
    .update(holders)
    .set({ updatedAt: new Date() })
    .where(eq(holders.id, holder.id));

  // Freeze the post-edit state. `created` is true only if the content actually
  // differs from the snapshot in force — see the gate note in the docblock.
  const snapshot = await captureHolderSnapshot(tenantId, holder.id);

  if (snapshot.created) {
    await db.insert(actionLogs).values({
      tenantId,
      holderId: holder.id,
      // No action definition: an edit is not an action execution.
      actionDefinitionId: null,
      logType: "card_edit",
      executedBy: executedBy ?? null,
      holderSnapshotId: snapshot.snapshotId,
      // Always true here — the row exists precisely because the state changed.
      snapshotCreated: true,
    });
  }

  // Return refreshed data.
  const fields = await enrichFieldValues(holder.id, defs);
  return {
    ...holder,
    updatedAt: new Date(),
    currentSnapshotId: snapshot.snapshotId,
    fields,
  };
}

/**
 * Change a holder's client-facing code, and with it the identifier of the
 * credential that carried the old code, so the door follows the rename. Other
 * credentials of the holder are left alone, and so is that one when it is
 * blocked: it belongs to a card already replaced or reported lost, and moving it
 * would both block the new code and forget what the old card says.
 *
 * The code is part of the snapshot payload, so a rename versions the holder: it
 * captures a snapshot and logs a `card_edit` row exactly as `updateHolder` does.
 * Without this a rename would fold silently into whatever event happened to
 * version the holder next, which would attribute the rename to that event.
 *
 * Same content-hash gate as `updateHolder`: no snapshot, no log row. Saving the
 * code a holder already holds therefore records nothing.
 *
 * @param id         - Holder internal UUID.
 * @param tenantId   - Tenant UUID.
 * @param newCode    - The new code to assign.
 * @param executedBy - Auth user id of the editor, for the `card_edit` row.
 * @returns The updated holder row.
 * @throws {NotFoundError} If the holder doesn't exist.
 * @throws {DuplicateCodeError} If newCode already exists in this tenant.
 */
export async function updateHolderCode(
  id: string,
  tenantId: string,
  newCode: string,
  executedBy?: string | null,
): Promise<Holder> {
  const [current] = await db
    .select({ code: holders.code })
    .from(holders)
    .where(and(eq(holders.id, id), eq(holders.tenantId, tenantId)))
    .limit(1);

  if (!current) {
    throw new NotFoundError("Holder", id);
  }

  // Check new code is available. Saving the code it already has is not a clash.
  if (current.code !== newCode && (await isCodeTaken(newCode, tenantId))) {
    throw new DuplicateCodeError(newCode, tenantId);
  }

  // One statement, so the number and the card can never disagree half-way.
  const renamedCredential = db.$with("renamed_credential").as(
    db
      .update(credentials)
      .set({ identifier: newCode, updatedAt: new Date() })
      .where(
        and(
          eq(credentials.holderId, id),
          eq(credentials.tenantId, tenantId),
          eq(credentials.identifier, current.code),
          eq(credentials.status, "active"),
        ),
      )
      .returning({ id: credentials.id }),
  );

  const [updated] = await db
    .with(renamedCredential)
    .update(holders)
    .set({ code: newCode, updatedAt: new Date() })
    .where(and(eq(holders.id, id), eq(holders.tenantId, tenantId)))
    .returning();

  if (!updated) {
    throw new NotFoundError("Holder", id);
  }

  // Freeze the post-rename state and audit it. Two statements rather than one:
  // the Neon HTTP driver has no interactive transactions, so a failure between
  // them leaves the snapshot without its log row — the same accepted window
  // `updateHolder` and `executeAction` carry.
  const snapshot = await captureHolderSnapshot(tenantId, updated.id);

  if (snapshot.created) {
    await db.insert(actionLogs).values({
      tenantId,
      holderId: updated.id,
      // No action definition: a rename is not an action execution.
      actionDefinitionId: null,
      logType: "card_edit",
      executedBy: executedBy ?? null,
      holderSnapshotId: snapshot.snapshotId,
      // Always true here — the row exists precisely because the code changed.
      snapshotCreated: true,
    });
  }

  return { ...updated, currentSnapshotId: snapshot.snapshotId };
}

/**
 * List holders of a holder type with pagination, for management views.
 *
 * Returns holders with their enriched field values, ordered by code.
 * Excludes archived (trashed) holders; `inactive` and `expired` holders stay
 * visible — they are switched off, not deleted.
 *
 * @param holderTypeId - Holder type UUID.
 * @param tenantId   - Tenant UUID.
 * @param options    - Pagination options (limit, offset).
 * @returns Paginated result with enriched holders.
 */
export async function listHolders(
  holderTypeId: string,
  tenantId: string,
  options: PaginationOptions = {},
): Promise<PaginatedResult<HolderWithFields>> {
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;

  const where = and(
    eq(holders.holderTypeId, holderTypeId),
    eq(holders.tenantId, tenantId),
    notArchived(holders.status),
  );

  // Count total.
  const [{ total }] = await db
    .select({ total: count() })
    .from(holders)
    .where(where);

  // Fetch page.
  const rows = await db
    .select()
    .from(holders)
    .where(where)
    .orderBy(asc(holders.code))
    .limit(limit)
    .offset(offset);

  // Enrich each holder.
  const defs = await getFieldDefinitionsByHolderType(holderTypeId, tenantId);
  const data = await Promise.all(
    rows.map(async (holder) => {
      const fields = await enrichFieldValues(holder.id, defs);
      return { ...holder, fields };
    }),
  );

  return { data, total, limit, offset };
}

/**
 * Search holders by dynamic field values and/or partial code match.
 *
 * Builds a dynamic query with EXISTS subqueries for each field filter.
 * Supports searching across multiple holder types simultaneously.
 *
 * Excludes archived (trashed) holders; `inactive` and `expired` holders stay
 * searchable. Filtering by lifecycle status is a later phase.
 *
 * @param holderTypeIds - One or more holder type UUIDs.
 * @param tenantId    - Tenant UUID.
 * @param input       - Search filters and optional code substring.
 * @param options     - Pagination options.
 * @returns Paginated result with enriched holders.
 */
export async function searchHolders(
  holderTypeIds: string[],
  tenantId: string,
  input: SearchHoldersInput,
  options: PaginationOptions = {},
): Promise<PaginatedResult<HolderWithFields>> {
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;

  if (holderTypeIds.length === 0) {
    return { data: [], total: 0, limit, offset };
  }

  // Build base conditions.
  const holderTypeCondition = holderTypeIds.length === 1
    ? eq(holders.holderTypeId, holderTypeIds[0])
    : inArray(holders.holderTypeId, holderTypeIds);

  const conditions = [
    holderTypeCondition,
    eq(holders.tenantId, tenantId),
    notArchived(holders.status),
  ];

  // Lifecycle status filter. `archived` is never selectable here — `notArchived`
  // above always applies. `inactive` groups `inactive` + `expired`, which behave
  // identically. `all` (or undefined) adds no extra status condition.
  if (input.status === "active") {
    conditions.push(eq(holders.status, "active"));
  } else if (input.status === "inactive") {
    conditions.push(inArray(holders.status, ["inactive", "expired"]));
  }

  // Partial match on the holder's number or on any of its credentials, blocked
  // ones included: whoever finds a lost card needs to know whose it was.
  if (input.codeContains) {
    const pattern = `%${input.codeContains}%`;
    conditions.push(
      or(
        like(holders.code, pattern),
        exists(
          db
            .select({ one: sql`1` })
            .from(credentials)
            .where(
              and(
                eq(credentials.holderId, holders.id),
                eq(credentials.tenantId, tenantId),
                like(credentials.identifier, pattern),
              ),
            ),
        ),
      )!,
    );
  }

  // Dynamic field value filters via EXISTS subqueries.
  if (input.filters?.length) {
    for (const filter of input.filters) {
      const subCondition = buildFieldFilterCondition(filter);
      if (subCondition) {
        conditions.push(subCondition);
      }
    }
  }

  const where = and(...conditions);

  // Count.
  const [{ total }] = await db
    .select({ total: count() })
    .from(holders)
    .where(where);

  // Fetch page.
  const rows = await db
    .select()
    .from(holders)
    .where(where)
    .orderBy(asc(holders.code))
    .limit(limit)
    .offset(offset);

  // Enrich: fetch defs per holder type (parallel), then enrich each holder.
  const uniqueHolderTypeIds = [...new Set(rows.map((c) => c.holderTypeId))];
  const defsMap = new Map<string, FieldDefinition[]>();
  await Promise.all(
    uniqueHolderTypeIds.map(async (ctId) => {
      const defs = await getFieldDefinitionsByHolderType(ctId, tenantId);
      defsMap.set(ctId, defs);
    }),
  );

  const data = await Promise.all(
    rows.map(async (holder) => {
      const defs = defsMap.get(holder.holderTypeId) ?? [];
      const fields = await enrichFieldValues(holder.id, defs);
      return { ...holder, fields };
    }),
  );

  return { data, total, limit, offset };
}

/** Escape % and _ in ILIKE patterns. */
function escapeLike(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * Build an EXISTS subquery condition for a single field value filter.
 * Supports all FieldFilterOperator values: text, number, boolean, date.
 *
 * When fieldDefinitionIds contains multiple IDs (multi-holder-type filtering),
 * the subquery matches ANY of those IDs using an IN clause.
 */
function buildFieldFilterCondition(filter: SearchFilter) {
  const { fieldDefinitionIds, operator, value } = filter;
  if (!fieldDefinitionIds.length) return undefined;

  // Build the field_definition_id match clause (single or multiple IDs)
  const idMatch = fieldDefinitionIds.length === 1
    ? sql`fv.field_definition_id = ${fieldDefinitionIds[0]}::uuid`
    : sql`fv.field_definition_id IN (${sql.join(
        fieldDefinitionIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`;

  switch (operator) {
    // ── Text ──────────────────────────────────────────────────────────────────
    case "contains": {
      const v = "%" + escapeLike(String(value ?? "")) + "%";
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND ${fieldValueTextIlike(v)})`;
    }
    case "starts_with": {
      const v = escapeLike(String(value ?? "")) + "%";
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND ${fieldValueTextIlike(v)})`;
    }
    case "equals_text":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND ${fieldValueTextEquals(String(value ?? ""))})`;

    // ── Numeric ───────────────────────────────────────────────────────────────
    case "eq":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_number = ${Number(value)})`;
    case "gt":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_number > ${Number(value)})`;
    case "lt":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_number < ${Number(value)})`;
    case "gte":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_number >= ${Number(value)})`;
    case "lte":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_number <= ${Number(value)})`;
    case "between": {
      const r = value as { min?: unknown; max?: unknown } | null ?? {};
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_number >= ${Number(r.min ?? 0)} AND fv.value_number <= ${Number(r.max ?? 0)})`;
    }

    // ── Boolean ───────────────────────────────────────────────────────────────
    case "is_true":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_boolean = true)`;
    case "is_false":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_boolean = false)`;

    // ── Date ──────────────────────────────────────────────────────────────────
    case "date_eq":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_date::date = ${String(value ?? "")}::date)`;
    case "date_before":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_date < ${String(value ?? "")}::date)`;
    case "date_after":
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_date > ${String(value ?? "")}::date)`;
    case "date_between": {
      const r = value as { min?: string; max?: string } | null ?? {};
      return sql`EXISTS (SELECT 1 FROM field_values fv WHERE fv.holder_id = ${holders.id} AND ${idMatch} AND fv.value_date >= ${String(r.min ?? "")}::date AND fv.value_date <= ${String(r.max ?? "")}::date)`;
    }

    default:
      return undefined;
  }
}
