/**
 * Access Control Schema
 *
 * Multi-tenant access control system with dynamic holder types.
 * Each tenant defines holder types (templates) with configurable field definitions.
 * Holders (people, dwellings or vouchers) hold typed field values per definition.
 * Actions (e.g. guest entry/exit) are logged per holder.
 *
 * Design decisions:
 * - Five tables still name their reference columns `card_id`, `card_type_id` and
 *   `card_snapshot_id` in the database, mapped here to `holderId`,
 *   `holderTypeId` and `holderSnapshotId`: field_definitions, field_values,
 *   action_definitions, scan_validations and action_logs. Raw SQL must use the
 *   database name. See ADR 2027-01-01-card-to-holder-rename.md.
 * - field_values uses separate typed columns (value_text, value_number, etc.)
 *   to preserve type integrity at the database level.
 * - field_definitions are soft-deleted (is_active = false), never hard-deleted,
 *   to maintain referential integrity with existing field_values.
 *   WARNING: this invariant is now enforced by the DAL ONLY. The FKs pointing at
 *   field_definitions / action_definitions were RESTRICT until 2026-07-17; they
 *   are CASCADE now so that the archive purge job can physically delete a whole
 *   holder type in one statement. A hard delete of a field_definition therefore no
 *   longer errors — it silently takes its field_values with it. Never hard-delete
 *   one outside the purge path. See ADR 2026-07-17-card-lifecycle-archiving.md.
 * - Photos are stored as object keys (not URLs) in value_text. Keys are
 *   resolved to short-lived signed URLs at render time. See ADR
 *   2026-04-27-photo-storage-r2-minio.md.
 * - field_type cannot be changed once field_values exist for that definition.
 */

import {
  pgTable,
  pgEnum,
  type AnyPgColumn,
  text,
  timestamp,
  boolean,
  integer,
  doublePrecision,
  numeric,
  jsonb,
  uuid,
  smallint,
  index,
  unique,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";

// ─── Constants ───────────────────────────────────────────────────────────────

/**
 * Default trash retention, in days, applied to every new tenant.
 * Masters override it per tenant via `tenants.archive_retention_days`.
 */
export const DEFAULT_ARCHIVE_RETENTION_DAYS = 30;

/** Accepted range for `tenants.archive_retention_days`. */
export const MIN_ARCHIVE_RETENTION_DAYS = 1;
export const MAX_ARCHIVE_RETENTION_DAYS = 365;

// ─── Enums ───────────────────────────────────────────────────────────────────

/** Available field types for dynamic holder definitions */
export const fieldTypeEnum = pgEnum("field_type", [
  "text",
  "number",
  "boolean",
  "date",
  "photo",
  "select",
]);

/**
 * Types of actions that can be performed on a holder.
 * Each type operates on a specific target field:
 *   - increment / decrement → numeric fields
 *   - check / uncheck       → boolean fields
 *   - toggle                → boolean fields (flips the current value)
 *
 * `toggle` is a general-purpose action type available to any boolean field on
 * any holder type. It computes `!(current ?? false)`, so a holder with no
 * field_values row yet yields `true` on its first execution. Presence control
 * is its first consumer (see ADR 2026-08-24-presence-control.md) but it is not
 * presence-specific.
 */
export const actionTypeEnum = pgEnum("action_type", [
  "increment",
  "decrement",
  "check",
  "uncheck",
  "toggle",
]);

/**
 * Lifecycle status shared by holders and holder types.
 *
 * - active:   operational.
 * - inactive: switched off operationally. Stays forever, never purged.
 * - archived: in the trash. Countdown starts at archived_at; once the tenant's
 *             archive_retention_days elapses the row is physically deleted.
 *             Excluded from normal management lists and searches.
 * - expired:  holders only — holder_types carries a CHECK forbidding this value.
 *             Reserved for a future automatic expiry mechanism; nothing sets it
 *             today. Every rule in the lifecycle service treats it exactly like
 *             `inactive`.
 *
 * Replaces the former `card_status` enum (which also had an unused `suspended`)
 * and the former `holder_types.is_active` boolean. See ADR
 * 2026-07-17-card-lifecycle-archiving.md.
 */
export const lifecycleStatusEnum = pgEnum("lifecycle_status", [
  "active",
  "inactive",
  "archived",
  "expired",
]);

/**
 * Role a user holds within a tenant.
 * Roles are strictly hierarchical: master > admin > operator.
 * - operator: read-only + execute actions.
 * - admin: operator + create/edit/delete holders.
 * - master: admin + tenant configuration (holder types, fields, action defs, members).
 */
export const tenantRoleEnum = pgEnum("tenant_role", [
  "operator",
  "admin",
  "master",
]);

/**
 * Scan mode configures how operators scan holder codes.
 * - camera: device camera (QR/barcode via html5-qrcode).
 * - external_reader: USB/Bluetooth barcode reader (acts as keyboard).
 * - both: allow either method.
 */
export const scanModeEnum = pgEnum("scan_mode", [
  "camera",
  "external_reader",
  "both",
]);

/**
 * Type of entry in the action_logs table.
 * - scan:      A holder was scanned (no field mutation). Logged for activity feed.
 * - action:    An action was executed on a holder (field mutation occurred).
 * - lifecycle: A holder changed lifecycle status (activate / deactivate / archive
 *              / restore). actionDefinitionId is null; metadata carries
 *              from/to statuses. Holder types are NOT audited — they only bump
 *              updated_at.
 * - card_edit: An administrator saved the holder edit form AND it changed at
 *              least one field value. actionDefinitionId is null; the change
 *              itself is recorded by the `holder_snapshot_id` this row points at,
 *              not by metadata. A save that altered nothing writes no row —
 *              see `updateHolder` in src/lib/dal/holders.ts.
 *
 * - credential: An administrator added, blocked, reactivated or replaced one of
 *              the holder's credentials. actionDefinitionId is null; metadata
 *              says which change it was (`src/lib/credentials/audit.ts`).
 *
 * `lifecycle` and `credential` entries are deliberately NOT surfaced by the
 * activity feed.
 * `card_edit` entries are surfaced NOWHERE yet: the feed excludes them
 * permanently (an administrative edit is not a door event) and /history
 * excludes them until the read-path change lands. See ADR
 * 2026-08-28-card-snapshots-write-path.md.
 */
export const logTypeEnum = pgEnum("log_type", [
  "scan",
  "action",
  "lifecycle",
  "card_edit",
  "credential",
]);

/**
 * What a credential physically is. Only `physical_card` is offered today; the
 * others are reserved so the door lookup never has to change to support them.
 */
export const credentialTypeEnum = pgEnum("credential_type", [
  "physical_card",
  "mobile_pass",
  "nfc",
]);

/** Whether a credential opens (`active`) or is refused at the door (`blocked`). */
export const credentialStatusEnum = pgEnum("credential_status", [
  "active",
  "blocked",
]);

/** Kind of visual design template: badge-sized card or passbook-style pass. */
export const designKindEnum = pgEnum("design_kind", ["card", "passbook"]);

/** Unit of measurement for design canvas dimensions. */
export const dimensionUnitEnum = pgEnum("dimension_unit", ["mm", "px"]);

// ─── Tenants ─────────────────────────────────────────────────────────────────

/** Organization or client that owns holder types and holders */
export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** Preferred holder scanning method for all operators of this tenant. */
  scanMode: scanModeEnum("scan_mode").notNull().default("both"),
  /**
   * Object key (not URL) of the tenant logo in the photo storage bucket.
   * Resolved into a signed URL at render time. See ADR
   * 2026-04-27-photo-storage-r2-minio.md.
   */
  logoObjectKey: text("logo_object_key"),
  /**
   * Tenant action-strategy key. Selects which TenantActionStrategy handles
   * action execution for this tenant (see `src/lib/action-strategies`).
   *
   * "standard" (the default) preserves the built-in
   * increment/decrement/check/uncheck behavior byte-for-byte. Any other value
   * routes this tenant's action execution to a custom strategy WITHOUT affecting
   * any other tenant. Developer-configured via migration/seed — it is not
   * exposed in the tenant settings UI.
   */
  scanStrategy: text("scan_strategy").notNull().default("standard"),
  /**
   * How many days an archived holder / holder type stays in the trash before it is
   * physically deleted by the purge job. Master-editable per tenant; there is no
   * platform-wide global (this app has no super-admin — `master` is a per-tenant
   * role, so a cross-tenant setting would have no coherent owner).
   *
   * Validated to 1..365 at the Server Action boundary.
   */
  archiveRetentionDays: integer("archive_retention_days")
    .notNull()
    .default(DEFAULT_ARCHIVE_RETENTION_DAYS),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─── Holder Types ──────────────────────────────────────────────────────────────

/**
 * Template defining a type of holder (e.g. "Employee Badge", "Visitor Pass")
 *
 * Lifecycle: `status` replaced the former `is_active` boolean (true -> 'active',
 * false -> 'inactive'). Archiving a holder type cascades to all its holders — see
 * `src/lib/server/lifecycle/holder-types.ts`.
 *
 * Holder types are never `expired` (that state belongs to holders only), which the
 * CHECK below enforces at the database level since the enum is shared.
 */
export const holderTypes = pgTable(
  "holder_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    status: lifecycleStatusEnum("status").notNull().default("active"),
    /** When this holder type entered the trash. Null unless status = 'archived'. */
    archivedAt: timestamp("archived_at"),
    /** Who archived it. Null unless status = 'archived'. */
    archivedBy: text("archived_by").references(() => user.id, {
      onDelete: "set null",
    }),
    /** Status to return to on restore. Null unless status = 'archived'. */
    statusBeforeArchive: lifecycleStatusEnum("status_before_archive"),
    /**
     * The boolean field designated to hold "is inside the facility" for this
     * holder type. NULL means this holder type does not participate in presence
     * control — that is the default and the majority case.
     *
     * The referenced field (and the toggle action that flips it) are
     * server-provisioned system rows, created and retired exclusively by
     * `src/lib/server/presence/provisioning.ts`. Never set this by hand.
     *
     * ON DELETE SET NULL rather than CASCADE or RESTRICT: the purge job deletes
     * a holder type's whole subtree in one statement, and this FK must not be
     * able to block it. Note the deliberate circularity with
     * `field_definitions.holder_type_id` — the rows are created in order (field
     * first, then this pointer via a follow-up UPDATE), so neither FK is ever
     * unsatisfied. See ADR 2026-08-24-presence-control.md.
     */
    presenceFieldDefinitionId: uuid("presence_field_definition_id").references(
      (): AnyPgColumn => fieldDefinitions.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("holder_types_tenant_id_idx").on(table.tenantId),
    index("holder_types_tenant_status_idx").on(table.tenantId, table.status),
    /** Supports the purge job's scan for expired trash. */
    index("holder_types_archived_at_idx")
      .on(table.archivedAt)
      .where(sql`${table.archivedAt} IS NOT NULL`),
    /** `expired` is a holder-only state. */
    check("holder_types_no_expired_ck", sql`${table.status} <> 'expired'`),
    /** Trash metadata is present exactly when archived, and never points at 'archived'. */
    check(
      "holder_types_archive_metadata_ck",
      sql`(${table.status} = 'archived') = (${table.archivedAt} IS NOT NULL)
          AND (${table.status} = 'archived') = (${table.statusBeforeArchive} IS NOT NULL)
          AND (${table.statusBeforeArchive} IS NULL OR ${table.statusBeforeArchive} <> 'archived')`,
    ),
  ],
);

// ─── Field Definitions ───────────────────────────────────────────────────────

/**
 * Configurable field schema for a holder type.
 * Defines what data each holder of this type collects.
 *
 * Soft-deleted via is_active flag — never hard-deleted to preserve
 * referential integrity with existing field_values.
 */
export const fieldDefinitions = pgTable(
  "field_definitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    holderTypeId: uuid("card_type_id")
      .notNull()
      .references(() => holderTypes.id, { onDelete: "cascade" }),
    /** Internal identifier (snake_case recommended) */
    name: text("name").notNull(),
    /** User-facing display label */
    label: text("label").notNull(),
    fieldType: fieldTypeEnum("field_type").notNull(),
    isRequired: boolean("is_required").notNull().default(false),
    /** Display order within the holder type form */
    position: integer("position").notNull().default(0),
    /** Default value as text (parsed according to field_type at runtime) */
    defaultValue: text("default_value"),
    /**
     * Validation constraints as JSON.
     * Examples:
     *   text:   { minLength: 2, maxLength: 100, pattern: "^[A-Z]" }
     *   number: { min: 0, max: 999 }
     *   select: { options: ["A", "B", "C"] }
     */
    validationRules: jsonb("validation_rules"),
    /**
     * Server-provisioned row: created and retired by feature code, never by a
     * user. System rows are excluded from every user-facing configuration
     * surface (wizard, holder form, summary/grid pickers, filter builders, design
     * bindings) and cannot be edited or deleted from the UI. Retiring one sets
     * `is_active = false` like any other soft delete — it is never hard-deleted.
     *
     * A general mechanism, not presence-specific. See constraint #27 in
     * `docs/context/foundation/04-constraints.md`.
     */
    isSystem: boolean("is_system").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("field_definitions_holder_type_id_idx").on(table.holderTypeId),
    index("field_definitions_holder_type_position_idx").on(
      table.holderTypeId,
      table.position,
    ),
  ],
);

// ─── Holders ───────────────────────────────────────────────────────────────────

/**
 * Name of the `(tenant_id, code)` unique constraint.
 *
 * Exported because code allocation identifies a taken holder code by matching the
 * violated constraint by name (see `src/lib/dal/holders.ts`), so the name must not
 * be able to drift from the schema that creates it.
 */
export const HOLDERS_TENANT_CODE_UNIQUE = "cards_tenant_code_unique";

/**
 * A holder («titular» in the UI): the person, dwelling or voucher that is
 * registered in a tenant, based on a holder type. Called "card" until 2027-01-01.
 *
 * `code` is a tenant-scoped identifier that clients use to look up their holders
 * (e.g. badge number, employee code). It is unique within a tenant but may
 * repeat across tenants. Most queries will filter by (tenant_id, code).
 */
export const holders = pgTable(
  "holders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Client-facing holder code, unique per tenant */
    code: text("code").notNull(),
    holderTypeId: uuid("holder_type_id")
      .notNull()
      .references(() => holderTypes.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    status: lifecycleStatusEnum("status").notNull().default("active"),
    /** When this holder entered the trash. Null unless status = 'archived'. */
    archivedAt: timestamp("archived_at"),
    /** Who archived it. Null unless status = 'archived'. */
    archivedBy: text("archived_by").references(() => user.id, {
      onDelete: "set null",
    }),
    /** Status to return to on restore. Null unless status = 'archived'. */
    statusBeforeArchive: lifecycleStatusEnum("status_before_archive"),
    /**
     * Set only when this holder was archived as a side effect of archiving its
     * holder type. Restoring that holder type restores exactly the holders carrying
     * its id here, leaving individually-archived holders in the trash.
     *
     * ON DELETE SET NULL rather than CASCADE: purging the holder type must not
     * drag along holders that outlived it via restore.
     */
    archivedViaTypeId: uuid("archived_via_type_id").references(
      () => holderTypes.id,
      { onDelete: "set null" },
    ),
    /**
     * The immutable snapshot holding this holder's field state as it stands now.
     *
     * Null until the holder's first snapshot is taken. A pre-existing holder
     * bootstraps lazily on its first scan or edit — `ensureHolderSnapshot`
     * treats a null hash as "different from anything", so no backfill job is
     * needed. See src/lib/snapshots/.
     *
     * ON DELETE SET NULL rather than CASCADE: a snapshot disappearing must
     * never take the holder with it.
     */
    currentSnapshotId: uuid("current_snapshot_id").references(
      (): AnyPgColumn => holderSnapshots.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    /** Primary lookup path — unique code per tenant */
    unique(HOLDERS_TENANT_CODE_UNIQUE).on(table.tenantId, table.code),
    /**
     * Redundant with the primary key on purpose: it is the target of the
     * composite foreign key in `credentials`, which is what makes a credential
     * pointing at another tenant's holder impossible to store.
     */
    unique("holders_id_tenant_unique").on(table.id, table.tenantId),
    /** Covers most queries: search by tenant + code */
    index("holders_tenant_code_idx").on(table.tenantId, table.code),
    index("holders_tenant_id_idx").on(table.tenantId),
    index("holders_holder_type_id_idx").on(table.holderTypeId),
    index("holders_tenant_status_idx").on(table.tenantId, table.status),
    /** Supports the purge job's scan for expired trash. */
    index("holders_archived_at_idx")
      .on(table.archivedAt)
      .where(sql`${table.archivedAt} IS NOT NULL`),
    /** Supports restoring a holder type's cascade. */
    index("holders_archived_via_type_id_idx")
      .on(table.archivedViaTypeId)
      .where(sql`${table.archivedViaTypeId} IS NOT NULL`),
    /** Trash metadata is present exactly when archived, and never points at 'archived'. */
    check(
      "holders_archive_metadata_ck",
      sql`(${table.status} = 'archived') = (${table.archivedAt} IS NOT NULL)
          AND (${table.status} = 'archived') = (${table.statusBeforeArchive} IS NOT NULL)
          AND (${table.statusBeforeArchive} IS NULL OR ${table.statusBeforeArchive} <> 'archived')`,
    ),
  ],
);

// ─── Credentials ───────────────────────────────────────────────────────────────

/**
 * Name of the `(tenant_id, identifier)` unique constraint. Exported for the same
 * reason as `HOLDERS_TENANT_CODE_UNIQUE`: code allocation recognises a taken
 * code by the constraint it violates.
 */
export const CREDENTIALS_TENANT_IDENTIFIER_UNIQUE =
  "credentials_tenant_identifier_unique";

/**
 * A credential: what a holder presents at the door.
 *
 * A holder has one or more. `identifier` is exactly the text a reader sends, and
 * it is unique per tenant REGARDLESS of `type`: a USB reader only types text, it
 * does not say what it read, so two credentials sharing one would be ambiguous.
 *
 * `holders.code` is a different thing: the holder's stable public number, used in
 * URLs and history. An operational scan looks here and never at `holders.code`;
 * otherwise a lost card would keep opening after being replaced.
 */
export const credentials = pgTable(
  "credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    holderId: uuid("holder_id").notNull(),
    type: credentialTypeEnum("type").notNull().default("physical_card"),
    /** The exact text the reader sends. Never trimmed or reformatted. */
    identifier: text("identifier").notNull(),
    status: credentialStatusEnum("status").notNull().default("active"),
    /** When it was blocked. Null unless status = 'blocked'. */
    blockedAt: timestamp("blocked_at"),
    /** Who blocked it. Null unless blocked, or when that user no longer exists. */
    blockedBy: text("blocked_by").references(() => user.id, {
      onDelete: "set null",
    }),
    /** Free-text reason given when blocking (e.g. lost). */
    blockReason: text("block_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    /** The door lookup path, and the arbiter of duplicate identifiers. */
    unique(CREDENTIALS_TENANT_IDENTIFIER_UNIQUE).on(
      table.tenantId,
      table.identifier,
    ),
    index("credentials_holder_id_idx").on(table.holderId),
    /**
     * Composite on purpose: the credential's tenant must be its holder's tenant.
     * Deleting a holder (only the purge does) takes its credentials with it.
     */
    foreignKey({
      name: "credentials_holder_tenant_fk",
      columns: [table.holderId, table.tenantId],
      foreignColumns: [holders.id, holders.tenantId],
    }).onDelete("cascade"),
    /** Blocking metadata exists only while blocked, and always records when. */
    check(
      "credentials_block_metadata_ck",
      sql`(${table.status} = 'blocked') = (${table.blockedAt} IS NOT NULL)
          AND (${table.status} = 'blocked' OR (${table.blockedBy} IS NULL AND ${table.blockReason} IS NULL))`,
    ),
  ],
);

// ─── Field Values ────────────────────────────────────────────────────────────

/**
 * Typed dynamic field values for a holder.
 *
 * Only one typed column should be populated per row, matching the
 * field_type of the associated field_definition:
 *   - text / photo / select → value_text
 *   - number               → value_number
 *   - boolean              → value_boolean
 *   - date                 → value_date
 *   - complex data         → value_json
 *
 * The unique constraint on (holder_id, field_definition_id) ensures
 * each holder has at most one value per field definition.
 */
export const fieldValues = pgTable(
  "field_values",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    holderId: uuid("card_id")
      .notNull()
      .references(() => holders.id, { onDelete: "cascade" }),
    fieldDefinitionId: uuid("field_definition_id")
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: "cascade" }),
    valueText: text("value_text"),
    valueNumber: doublePrecision("value_number"),
    valueBoolean: boolean("value_boolean"),
    valueDate: timestamp("value_date"),
    valueJson: jsonb("value_json"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    /**
     * Maintained by the `field_values_touch` BEFORE UPDATE trigger (migration
     * 0021), NOT by application code. Every write path already set it by hand;
     * the trigger makes that an invariant no future write path can forget, and
     * moves the clock from the app to the database.
     *
     * This is what supplies "inside since" on the presence page — the toggle
     * always changes the value, so the bump is meaningful there. Accepted
     * imprecision: an UPDATE writing an unchanged value still bumps it.
     */
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("field_values_holder_field_unique").on(
      table.holderId,
      table.fieldDefinitionId,
    ),
    index("field_values_holder_id_idx").on(table.holderId),
    index("field_values_field_definition_id_idx").on(table.fieldDefinitionId),
    /**
     * Partial index carrying only the rows of people currently inside — which
     * is exactly the working set of `getPresenceOccupants`. It stays small
     * regardless of how many holders exist, because it drops every row the
     * moment its boolean goes false.
     */
    index("field_values_presence_idx")
      .on(table.fieldDefinitionId)
      .where(sql`${table.valueBoolean} = true`),
  ],
);

// ─── Holder Snapshots ──────────────────────────────────────────────────────────

/**
 * An immutable, frozen copy of one holder's complete field state.
 *
 * `action_logs` rows point at the snapshot that was in force when they were
 * written, which is what makes the audit log stop mutating retroactively: a
 * scan logged in March keeps showing March's values, labels, holder type name and
 * code, no matter what has been edited since.
 *
 * ## Deduplicated by content, not one per log row
 *
 * `ensureHolderSnapshot` inserts only when the holder's `content_hash` differs from
 * the one currently in force; otherwise the log row simply points at the
 * existing snapshot. A holder scanned 500 times and edited twice therefore holds
 * 3 snapshots, not 502. `action_logs.snapshot_created` records which of the two
 * happened for a given row.
 *
 * ## Chained, not deduplicated across history
 *
 * The comparison is against `holders.current_snapshot_id` ONLY, never the whole
 * history. A holder returning to a state it held before gets a NEW snapshot
 * rather than a pointer back to the old one, because `previous_snapshot_id` has
 * to describe what actually preceded this state — reusing an older row would
 * fork the chain the diff walks.
 *
 * ## Retention
 *
 * `holder_id` is NOT NULL + CASCADE deliberately, consistent with ADR
 * 2026-07-17-card-lifecycle-archiving.md: purging a holder leaves no trace, and
 * the frozen personal data in `payload` must go with it. Do not relax this —
 * it is what keeps snapshots inside the existing GDPR posture.
 *
 * See ADR 2026-08-28-card-snapshots-write-path.md.
 */
export const holderSnapshots = pgTable(
  "holder_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Denormalized for tenant-scoped reads, mirroring `action_logs`. */
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    holderId: uuid("holder_id")
      .notNull()
      .references(() => holders.id, { onDelete: "cascade" }),
    /**
     * The snapshot this one superseded, forming a per-holder chain the A2 diff
     * walks backwards. Null on a holder's very first snapshot.
     *
     * SET NULL rather than CASCADE: losing a link must break the chain, never
     * delete the rest of it.
     */
    previousSnapshotId: uuid("previous_snapshot_id").references(
      (): AnyPgColumn => holderSnapshots.id,
      { onDelete: "set null" },
    ),
    /**
     * The frozen state, shaped by `HolderSnapshotPayload` (src/lib/snapshots/).
     * Versioned by its own `v` key — read it through that module, never by
     * walking the jsonb inline.
     */
    payload: jsonb("payload").notNull(),
    /**
     * sha256 hex of the canonical JSON serialization of `payload`. Computed in
     * Node (src/lib/snapshots/payload.ts), never by pgcrypto — no new database
     * extension. The payload's key order and its ascending sort by
     * `fieldDefinitionId` are part of the hash contract.
     */
    contentHash: text("content_hash").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    /** Walking one holder's snapshots newest-first. */
    index("holder_snapshots_holder_created_idx").on(
      table.holderId,
      table.createdAt.desc(),
    ),
  ],
);

// ─── Action Definitions ──────────────────────────────────────────────────────

/**
 * Configurable action definitions for a holder type.
 * Each action targets a specific field and modifies its value on execution.
 *
 * - increment / decrement: operate on numeric fields (config: { amount: number })
 * - check / uncheck:       operate on boolean fields (config: null)
 *
 * action_logs records the before/after values whenever an action is executed.
 *
 * isAutoExecute: when true, this action is automatically executed on every
 * operational holder scan (via executeScanWithAutoActions). Useful for entry/exit
 * logging patterns where scanning implies an action (e.g. "mark attended").
 */
export const actionDefinitions = pgTable(
  "action_definitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    holderTypeId: uuid("card_type_id")
      .notNull()
      .references(() => holderTypes.id, { onDelete: "cascade" }),
    /** Button label shown to operators (e.g. "Registrar visita", "Entrada") */
    name: text("name").notNull(),
    /** Operation type — determines the field type compatibility */
    actionType: actionTypeEnum("action_type").notNull(),
    /** The field this action reads/writes. Must match actionType field type compatibility. */
    targetFieldDefinitionId: uuid("target_field_definition_id")
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: "cascade" }),
    /**
     * Action parameters.
     * increment/decrement: { amount: number } (default amount = 1)
     * check/uncheck:       null
     */
    config: jsonb("config"),
    /** lucide-react icon name for the action button (e.g. "plus", "log-in") */
    icon: text("icon"),
    /**
     * Button color key: "green" | "red" | "blue" | "orange" | "purple" | "gray"
     * Default by type: increment=blue, decrement=orange, check=green, uncheck=red
     */
    color: text("color"),
    /** Display order among action buttons for this holder type */
    position: integer("position").notNull().default(0),
    /**
     * When true, this action is triggered automatically on every operational scan.
     * Only one auto-execute action per holder type is recommended to avoid conflicts.
     */
    isAutoExecute: boolean("is_auto_execute").notNull().default(false),
    /**
     * Whether this action renders as a control on the operator surfaces
     * (`HolderActions` on the holder detail, `ActiveHolderZone` on the dashboard).
     *
     * Deliberately INDEPENDENT of `is_auto_execute`, which now means only
     * "runs on operational scan". All four combinations are meaningful:
     *   auto + visible    → fires on scan AND can be corrected by hand (presence)
     *   auto + hidden     → fires on scan only (the historical auto-action)
     *   manual + visible  → the historical plain action
     *   manual + hidden   → reachable through the external API only
     *
     * Backfilled to `NOT is_auto_execute` in migration 0021, which reproduces
     * the previous behaviour byte-for-byte. See ADR
     * 2026-08-24-presence-control.md.
     */
    isOperatorVisible: boolean("is_operator_visible").notNull().default(true),
    /**
     * Server-provisioned row: created and retired by feature code, never by a
     * user. System rows are excluded from every user-facing configuration
     * surface (wizard, holder form, summary/grid pickers, filter builders, design
     * bindings) and cannot be edited or deleted from the UI. Retiring one sets
     * `is_active = false` like any other soft delete — it is never hard-deleted.
     *
     * A general mechanism, not presence-specific. See constraint #27 in
     * `docs/context/foundation/04-constraints.md`.
     */
    isSystem: boolean("is_system").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("action_definitions_holder_type_id_idx").on(table.holderTypeId),
    index("action_definitions_holder_type_active_idx").on(
      table.holderTypeId,
      table.isActive,
    ),
  ],
);

// ─── Scan Validations ────────────────────────────────────────────────────────

/**
 * Rules evaluated automatically when a holder is scanned.
 * They are informational only — they do NOT block action execution.
 *
 * Each rule evaluates the current value of a specific field and produces
 * an alert (error or warning) if the evaluation fails.
 *
 * Supported rules by field type:
 *   boolean: boolean_is_true | boolean_is_false
 *   number:  number_eq | number_gt | number_lt | number_gte | number_lte | number_between
 *   date:    date_before | date_after | date_equals
 *
 * date_before / date_after are inclusive of the reference day despite reading
 * as strict — see src/lib/validation/scan-rules.ts.
 */
export const scanValidations = pgTable(
  "scan_validations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    holderTypeId: uuid("card_type_id")
      .notNull()
      .references(() => holderTypes.id, { onDelete: "cascade" }),
    /** The field whose current value is evaluated by this rule */
    fieldDefinitionId: uuid("field_definition_id")
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: "cascade" }),
    /**
     * Rule identifier matching a key in SCAN_RULE_EVALUATORS.
     * Examples: "boolean_is_true", "number_gt", "date_after"
     * The full catalogue lives in src/lib/validation/scan-rules.ts.
     */
    rule: text("rule").notNull(),
    /**
     * Rule parameter value (JSONB).
     * null for boolean rules.
     * { target: number } for number_eq/gt/lt/gte/lte.
     * { min: number, max: number } for number_between.
     * { target: string } or { relative: "today" } for date rules.
     */
    value: jsonb("value"),
    /** Message shown to the operator when this validation fails */
    errorMessage: text("error_message").notNull(),
    /** "error" (red, serious problem) | "warning" (yellow, informational) */
    severity: text("severity").notNull().default("error"),
    /** Evaluation order; lower runs first */
    position: integer("position").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("scan_validations_holder_type_id_idx").on(table.holderTypeId),
    index("scan_validations_holder_type_active_idx").on(
      table.holderTypeId,
      table.isActive,
    ),
  ],
);

// ─── Action Logs ─────────────────────────────────────────────────────────────

/**
 * Immutable audit log of actions performed on holders and operational holder scans.
 *
 * Two entry types distinguished by log_type:
 *   - "scan":   An operational holder scan (no field mutation). actionDefinitionId is null.
 *   - "action": An action was executed (field mutation). actionDefinitionId references the definition.
 *
 * tenant_id is denormalized here for efficient tenant-scoped feed queries
 * without requiring a JOIN through holders.
 */
export const actionLogs = pgTable(
  "action_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The tenant this log entry belongs to (denormalized for query efficiency). */
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    holderId: uuid("card_id")
      .notNull()
      .references(() => holders.id, { onDelete: "cascade" }),
    /**
     * References the action definition that was executed.
     * Null for log_type = "scan" (no action was executed, only a scan).
     */
    actionDefinitionId: uuid("action_definition_id").references(
      () => actionDefinitions.id,
      { onDelete: "cascade" },
    ),
    /** Distinguishes scan-only entries from action execution entries. */
    logType: logTypeEnum("log_type").notNull().default("action"),
    /**
     * The holder state this row observed, frozen at write time.
     *
     * NULL means "written before holder snapshots existed" — there is no
     * backfill, and read paths fall back to joining current values for those
     * rows, the same way `metadata.scanLogId` is absent on pre-2026-08-25 rows.
     *
     * ON DELETE SET NULL, never CASCADE: an audit row must not be destroyed by
     * a snapshot disappearing.
     */
    holderSnapshotId: uuid("card_snapshot_id").references(
      () => holderSnapshots.id,
      { onDelete: "set null" },
    ),
    /**
     * True when THIS row's write is what produced the snapshot it points at —
     * i.e. it changed something. False when it merely observed the state
     * already in force.
     *
     * Stored rather than derived, because the derivation
     * ("is this the oldest row pointing at this snapshot?") is a window
     * function over the whole table and is wrong the moment two rows are
     * written in the same millisecond.
     */
    snapshotCreated: boolean("snapshot_created").notNull().default(false),
    /**
     * The credential presented, on `scan` rows; the one changed (or created),
     * on `credential` rows. NULL on every other log type and on scans older
     * than credentials (there is no backfill). The
     * actions a scan causes reach it through `metadata.scanLogId`.
     *
     * ON DELETE SET NULL: an audit row outlives the credential.
     */
    credentialId: uuid("credential_id").references(() => credentials.id, {
      onDelete: "set null",
    }),
    executedAt: timestamp("executed_at").notNull().defaultNow(),
    /** User who performed the action (references auth user table) */
    executedBy: text("executed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    /** Additional context captured at execution time */
    metadata: jsonb("metadata"),
  },
  (table) => [
    index("action_logs_tenant_id_idx").on(table.tenantId),
    index("action_logs_holder_id_idx").on(table.holderId),
    index("action_logs_action_definition_id_idx").on(table.actionDefinitionId),
    index("action_logs_executed_at_idx").on(table.executedAt),
    /** Supports "scans of this credential" and the FK's ON DELETE SET NULL. */
    index("action_logs_credential_id_idx")
      .on(table.credentialId)
      .where(sql`${table.credentialId} IS NOT NULL`),
    index("action_logs_tenant_log_type_idx").on(table.tenantId, table.logType),
    index("action_logs_tenant_executed_at_idx").on(
      table.tenantId,
      table.executedAt,
    ),
  ],
);

// ─── Tenant Members ───────────────────────────────────────────────────────────

/**
 * Association between a user and a tenant with an assigned role.
 *
 * A user can belong to multiple tenants (one row per membership).
 * The unique constraint on (tenant_id, user_id) ensures a user cannot have
 * two simultaneous memberships in the same tenant.
 *
 * Business rules enforced at the application layer:
 * - At least one active master must always exist per tenant.
 * - A master cannot remove their own master role if they are the last one.
 */
export const tenantMembers = pgTable(
  "tenant_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** References the Better Auth user table. */
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: tenantRoleEnum("role").notNull().default("operator"),
    isActive: boolean("is_active").notNull().default(true),
    /** Soft-remove timestamp. When set, the member is hidden from all lists and treated as non-member. */
    removedAt: timestamp("removed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    /** A user can only have one membership per tenant. */
    unique("tenant_members_tenant_user_unique").on(table.tenantId, table.userId),
    index("tenant_members_tenant_id_idx").on(table.tenantId),
    index("tenant_members_user_id_idx").on(table.userId),
  ],
);

// ─── Member Invitations ───────────────────────────────────────────────────────

/**
 * Pending email invitations for users who do not yet have an account.
 *
 * A token is generated per invitation and emailed as a link. The invitee
 * follows the link to create their account and automatically join the tenant.
 *
 * Status semantics:
 *   pending   → acceptedAt IS NULL AND revokedAt IS NULL AND expiresAt > now()
 *   accepted  → acceptedAt IS NOT NULL
 *   revoked   → revokedAt IS NOT NULL
 *   expired   → expiresAt <= now() AND acceptedAt IS NULL AND revokedAt IS NULL
 */
export const memberInvitations = pgTable(
  "member_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: tenantRoleEnum("role").notNull(),
    /** Cryptographically random token used in the accept URL. */
    token: text("token").notNull(),
    invitedByUserId: text("invited_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Invitation link expires after 7 days. */
    expiresAt: timestamp("expires_at").notNull(),
    /** Set when the invitee completes account creation / membership join. */
    acceptedAt: timestamp("accepted_at"),
    /** Set when an admin revokes the invitation before it is accepted. */
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("member_invitations_tenant_id_idx").on(t.tenantId),
    index("member_invitations_email_idx").on(t.email),
    unique("member_invitations_token_unique").on(t.token),
  ],
);

// ─── Dashboard Settings ───────────────────────────────────────────────────────

/**
 * Per-tenant dashboard configuration.
 * One row per tenant (upserted on save).
 * Controls what is displayed on the operational dashboard:
 *   - feedLimit:          number of recent activity entries shown.
 *   - showScanEntries:    include scan-only log entries in the feed.
 *   - showActionEntries:  include action execution entries in the feed.
 */
export const dashboardSettings = pgTable("dashboard_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .unique()
    .references(() => tenants.id, { onDelete: "cascade" }),
  /** Maximum number of entries shown in the activity feed. */
  feedLimit: integer("feed_limit").notNull().default(20),
  /** Whether scan-only entries appear in the feed. */
  showScanEntries: boolean("show_scan_entries").notNull().default(true),
  /** Whether action entries appear in the feed. */
  showActionEntries: boolean("show_action_entries").notNull().default(true),
  /**
   * When true, operators may execute actions on holders that have error-level
   * validation failures, after confirming via a modal. Each override is
   * recorded in the action_log metadata as operator_override: true.
   */
  allowOverrideOnError: boolean("allow_override_on_error").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─── Holder Type Summary Fields ──────────────────────────────────────────────────

/**
 * Configures which field values are shown in the dashboard activity feed
 * summary for holders of each type.
 *
 * Masters can choose up to N fields (typically 2-3) from a holder type's
 * active field definitions. Those values will be surfaced inline on
 * each activity feed entry so operators can identify the holder at a glance.
 *
 * The (holder_type_id, field_definition_id) pair is unique to prevent duplicates.
 */
export const holderTypeSummaryFields = pgTable(
  "holder_type_summary_fields",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    holderTypeId: uuid("holder_type_id")
      .notNull()
      .references(() => holderTypes.id, { onDelete: "cascade" }),
    fieldDefinitionId: uuid("field_definition_id")
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: "cascade" }),
    /** Display order within the summary row. */
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("holder_type_summary_fields_unique").on(
      table.holderTypeId,
      table.fieldDefinitionId,
    ),
    index("holder_type_summary_fields_tenant_id_idx").on(table.tenantId),
    index("holder_type_summary_fields_holder_type_id_idx").on(table.holderTypeId),
  ],
);

// ─── Holder Type Active Zone Fields ─────────────────────────────────────────────

/**
 * Per-holder-type layout of the "last scanned holder" panel (ActiveHolderZone) on the
 * operator dashboard.
 *
 * Deliberately SEPARATE from holder_type_summary_fields, which configures the
 * activity feed. The two surfaces have different density budgets: a feed row is
 * a compact inline strip of up to 3 values, while the panel is a spatial 3×3
 * grid of up to 9. Sharing one table would have coupled them, so that widening
 * the panel silently inflated every feed row. See ADR
 * 2026-08-04-active-card-summary-grid.md.
 *
 * Grid model — 3 columns × 3 rows, cells indexed 0..8:
 *   row = floor(position / 3)   col = position % 3
 *
 *   ┌───┬───┬───┐
 *   │ 0 │ 1 │ 2 │
 *   ├───┼───┼───┤
 *   │ 3 │ 4 │ 5 │
 *   ├───┼───┼───┤
 *   │ 6 │ 7 │ 8 │
 *   └───┴───┴───┘
 *
 * A `photo` field may set row_span = 2 to occupy its own cell AND the cell
 * directly below it (position + 3, same column), consuming 2 of the 9
 * positions. Only valid for photo fields at position <= 5 whose lower cell is
 * free — enforced in the Server Action, which is the only writer that knows the
 * field's type. The CHECK constraints below cover the value ranges only.
 *
 * Absence of rows for a holder type is meaningful: the panel then falls back to
 * its pre-configuration behaviour (first fields that hold a value). See
 * ActiveHolderZone.
 */
export const holderTypeActiveZoneFields = pgTable(
  "holder_type_active_zone_fields",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    holderTypeId: uuid("holder_type_id")
      .notNull()
      .references(() => holderTypes.id, { onDelete: "cascade" }),
    fieldDefinitionId: uuid("field_definition_id")
      .notNull()
      .references(() => fieldDefinitions.id, { onDelete: "cascade" }),
    /** Cell index in the 3×3 grid, 0..8. Sparse — cells may be left empty. */
    position: integer("position").notNull(),
    /** 1 = one cell. 2 = photo spanning this cell and the one below it. */
    rowSpan: smallint("row_span").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    // A field appears at most once in the grid.
    unique("holder_type_active_zone_fields_unique").on(
      table.holderTypeId,
      table.fieldDefinitionId,
    ),
    // Two fields can never claim the same cell. Note this does NOT cover the
    // lower half of a row_span=2 photo — that overlap is checked server-side.
    unique("holder_type_active_zone_fields_position_unique").on(
      table.holderTypeId,
      table.position,
    ),
    check(
      "holder_type_active_zone_fields_position_range",
      sql`${table.position} >= 0 AND ${table.position} <= 8`,
    ),
    check(
      "holder_type_active_zone_fields_row_span_range",
      sql`${table.rowSpan} IN (1, 2)`,
    ),
    index("holder_type_active_zone_fields_tenant_id_idx").on(table.tenantId),
    index("holder_type_active_zone_fields_holder_type_id_idx").on(table.holderTypeId),
  ],
);

// ─── Holder Designs ─────────────────────────────────────────────────────────────

/**
 * Visual design templates that can be linked to one or more holder types.
 *
 * Two kinds:
 *   - card:     Badge-sized (default CR80: 85.6 × 54 mm). Dimensions in mm.
 *   - passbook: Pass-sized (default 340 × 440 px). Dimensions in px.
 *
 * Soft-deleted via is_active. The layout JSON follows CardDesignLayout from
 * src/lib/card-designs/types.ts (version 1 schema).
 */
export const cardDesigns = pgTable(
  "card_designs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    kind: designKindEnum("kind").notNull(),
    /** Canvas width in the unit specified by the `unit` column. */
    widthUnits: doublePrecision("width_units").notNull(),
    /** Canvas height in the unit specified by the `unit` column. */
    heightUnits: doublePrecision("height_units").notNull(),
    unit: dimensionUnitEnum("unit").notNull(),
    /** Full layout as CardDesignLayout JSON (version 1 schema). */
    layout: jsonb("layout").notNull().default({}),
    /**
     * Physical size of the DOWNLOADED card image, in centimetres.
     * NULL => legacy export size (the renderer's uniform scale). Export-only:
     * these never affect the editor canvas, the layout, or the on-screen
     * preview. Rasterised at a fixed 300 DPI — see
     * src/lib/card-designs/export-size.ts.
     */
    outputWidthCm: numeric("output_width_cm", { precision: 6, scale: 2 }),
    outputHeightCm: numeric("output_height_cm", { precision: 6, scale: 2 }),
    /** Whether the two cm fields are locked to the design's aspect ratio in the editor UI. */
    outputLockAspect: boolean("output_lock_aspect").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("card_designs_tenant_id_idx").on(table.tenantId),
    index("card_designs_tenant_kind_idx").on(table.tenantId, table.kind),
  ],
);

/**
 * Join table: which holder type has which design linked, per kind.
 *
 * Business rule: a holder type can have at most ONE active design per kind.
 * Enforced by UNIQUE(holder_type_id, kind).
 *
 * Hard-delete semantics on unlink: rows are removed when the design is
 * unlinked from a holder type (see ADR 2026-04-26-card-design-konva.md).
 * The design itself is soft-deleted via card_designs.is_active.
 *
 * tenant_id is denormalized for efficient tenant-scoped queries without JOINs.
 */
export const holderTypeDesigns = pgTable(
  "holder_type_designs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Denormalized tenant ID for efficient scoped queries. */
    tenantId: uuid("tenant_id").notNull(),
    holderTypeId: uuid("holder_type_id")
      .notNull()
      .references(() => holderTypes.id, { onDelete: "cascade" }),
    cardDesignId: uuid("card_design_id")
      .notNull()
      .references(() => cardDesigns.id, { onDelete: "cascade" }),
    /** Mirrors card_designs.kind — stored here for query speed and integrity. */
    kind: designKindEnum("kind").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    /** One design per kind per holder type. */
    unique("holder_type_designs_type_kind_unique").on(
      table.holderTypeId,
      table.kind,
    ),
    index("holder_type_designs_holder_type_id_idx").on(table.holderTypeId),
    index("holder_type_designs_card_design_id_idx").on(table.cardDesignId),
    index("holder_type_designs_tenant_id_idx").on(table.tenantId),
  ],
);

// ─── Departure Feedback ───────────────────────────────────────────────────────

/**
 * Optional feedback collected from users who delete their account.
 * No userId FK — the user is already deleted when this row is inserted.
 * No auth required to insert (goodbye page is unauthenticated).
 */
export const departureFeedback = pgTable("departure_feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name"),
  email: text("email"),
  tenantName: text("tenant_name"),
  reason: text("reason"),
  comment: text("comment"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
