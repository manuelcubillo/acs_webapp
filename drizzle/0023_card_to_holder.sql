-- Rename the registry entity from "card" to "holder" (delivery 1 of 4).
--
-- The row that used to be called a card becomes the HOLDER: the person,
-- dwelling or voucher that owns the field values and the history. This is the
-- groundwork for holders with one or more credentials, which arrives later.
--
-- Only NAMES change here. No row is rewritten, no column is added or removed
-- and no constraint changes meaning, so the file is fast at any table size.
--
-- ── Compatibility views ─────────────────────────────────────────────────────
-- The application version that knows nothing about holders keeps running between
-- this migration and its deployment, and is the version a rollback returns to.
-- Section 5 therefore leaves an updatable view under each old table name. Each
-- is a plain projection of one table, so Postgres routes INSERT / UPDATE /
-- DELETE through it unaided. They are dropped in the clean-up delivery.
--
-- ── What deliberately keeps its old name ────────────────────────────────────
--  * `card_id`, `card_type_id` and `card_snapshot_id` on the five tables whose
--    own name does not change (action_logs, field_values, field_definitions,
--    action_definitions, scan_validations). A view cannot stand in for a table
--    that keeps its name, so renaming them would break the previous version.
--    Drizzle maps them to `holderId` / `holderTypeId` / `holderSnapshotId`.
--  * The constraint `cards_tenant_code_unique`: both versions recognise a code
--    collision by that name.
--  * `card_designs` and `card_design_id`: a design describes a physical card.
--
-- See ADR docs/context/decisions/2027-01-01-card-to-holder-rename.md.

-- Give up quickly, and change nothing, rather than queue every request behind a
-- lock that a long-running statement holds.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- ── 1. Tables ─────────────────────────────────────────────────────────────────
ALTER TABLE "card_type_active_zone_fields" RENAME TO "holder_type_active_zone_fields";--> statement-breakpoint
ALTER TABLE "card_type_summary_fields" RENAME TO "holder_type_summary_fields";--> statement-breakpoint
ALTER TABLE "card_type_designs" RENAME TO "holder_type_designs";--> statement-breakpoint
ALTER TABLE "card_types" RENAME TO "holder_types";--> statement-breakpoint
ALTER TABLE "card_snapshots" RENAME TO "holder_snapshots";--> statement-breakpoint
ALTER TABLE "cards" RENAME TO "holders";--> statement-breakpoint
-- ── 2. Columns ────────────────────────────────────────────────────────────────
ALTER TABLE "holder_snapshots" RENAME COLUMN "card_id" TO "holder_id";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME COLUMN "card_type_id" TO "holder_type_id";--> statement-breakpoint
ALTER TABLE "holder_type_designs" RENAME COLUMN "card_type_id" TO "holder_type_id";--> statement-breakpoint
ALTER TABLE "holder_type_summary_fields" RENAME COLUMN "card_type_id" TO "holder_type_id";--> statement-breakpoint
ALTER TABLE "holders" RENAME COLUMN "card_type_id" TO "holder_type_id";--> statement-breakpoint
-- ── 3. Constraints ────────────────────────────────────────────────────────────
ALTER TABLE "action_definitions" RENAME CONSTRAINT "action_definitions_card_type_id_card_types_id_fk" TO "action_definitions_card_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_card_id_cards_id_fk" TO "action_logs_card_id_holders_id_fk";--> statement-breakpoint
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_card_snapshot_id_card_snapshots_id_fk" TO "action_logs_card_snapshot_id_holder_snapshots_id_fk";--> statement-breakpoint
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "card_snapshots_card_id_cards_id_fk" TO "holder_snapshots_holder_id_holders_id_fk";--> statement-breakpoint
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "card_snapshots_previous_snapshot_id_card_snapshots_id_fk" TO "holder_snapshots_previous_snapshot_id_holder_snapshots_id_fk";--> statement-breakpoint
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "card_snapshots_tenant_id_tenants_id_fk" TO "holder_snapshots_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "card_snapshots_pkey" TO "holder_snapshots_pkey";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_position_range" TO "holder_type_active_zone_fields_position_range";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_row_span_range" TO "holder_type_active_zone_fields_row_span_range";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_card_type_id_card_types_id_fk" TO "holder_type_active_zone_fields_holder_type_id_holder_types_id_f";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_field_definition_id_field_definiti" TO "holder_type_active_zone_fields_field_definition_id_field_defini";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_tenant_id_tenants_id_fk" TO "holder_type_active_zone_fields_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_pkey" TO "holder_type_active_zone_fields_pkey";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_position_unique" TO "holder_type_active_zone_fields_position_unique";--> statement-breakpoint
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "card_type_active_zone_fields_unique" TO "holder_type_active_zone_fields_unique";--> statement-breakpoint
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "card_type_designs_card_design_id_card_designs_id_fk" TO "holder_type_designs_card_design_id_card_designs_id_fk";--> statement-breakpoint
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "card_type_designs_card_type_id_card_types_id_fk" TO "holder_type_designs_holder_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "card_type_designs_pkey" TO "holder_type_designs_pkey";--> statement-breakpoint
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "card_type_designs_type_kind_unique" TO "holder_type_designs_type_kind_unique";--> statement-breakpoint
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "card_type_summary_fields_card_type_id_card_types_id_fk" TO "holder_type_summary_fields_holder_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "card_type_summary_fields_field_definition_id_field_definitions_" TO "holder_type_summary_fields_field_definition_id_field_definition";--> statement-breakpoint
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "card_type_summary_fields_tenant_id_tenants_id_fk" TO "holder_type_summary_fields_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "card_type_summary_fields_pkey" TO "holder_type_summary_fields_pkey";--> statement-breakpoint
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "card_type_summary_fields_unique" TO "holder_type_summary_fields_unique";--> statement-breakpoint
ALTER TABLE "holder_types" RENAME CONSTRAINT "card_types_archive_metadata_ck" TO "holder_types_archive_metadata_ck";--> statement-breakpoint
ALTER TABLE "holder_types" RENAME CONSTRAINT "card_types_no_expired_ck" TO "holder_types_no_expired_ck";--> statement-breakpoint
ALTER TABLE "holder_types" RENAME CONSTRAINT "card_types_archived_by_user_id_fk" TO "holder_types_archived_by_user_id_fk";--> statement-breakpoint
ALTER TABLE "holder_types" RENAME CONSTRAINT "card_types_presence_field_definition_id_field_definitions_id_fk" TO "holder_types_presence_field_definition_id_field_definitions_id_";--> statement-breakpoint
ALTER TABLE "holder_types" RENAME CONSTRAINT "card_types_tenant_id_tenants_id_fk" TO "holder_types_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "holder_types" RENAME CONSTRAINT "card_types_pkey" TO "holder_types_pkey";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_archive_metadata_ck" TO "holders_archive_metadata_ck";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_archived_by_user_id_fk" TO "holders_archived_by_user_id_fk";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_archived_via_type_id_card_types_id_fk" TO "holders_archived_via_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_card_type_id_card_types_id_fk" TO "holders_holder_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_current_snapshot_id_card_snapshots_id_fk" TO "holders_current_snapshot_id_holder_snapshots_id_fk";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_tenant_id_tenants_id_fk" TO "holders_tenant_id_tenants_id_fk";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_pkey" TO "holders_pkey";--> statement-breakpoint
ALTER TABLE "field_definitions" RENAME CONSTRAINT "field_definitions_card_type_id_card_types_id_fk" TO "field_definitions_card_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "field_values" RENAME CONSTRAINT "field_values_card_id_cards_id_fk" TO "field_values_card_id_holders_id_fk";--> statement-breakpoint
ALTER TABLE "field_values" RENAME CONSTRAINT "field_values_card_field_unique" TO "field_values_holder_field_unique";--> statement-breakpoint
ALTER TABLE "scan_validations" RENAME CONSTRAINT "scan_validations_card_type_id_card_types_id_fk" TO "scan_validations_card_type_id_holder_types_id_fk";--> statement-breakpoint
-- ── 4. Indexes ────────────────────────────────────────────────────────────────
ALTER INDEX "action_definitions_card_type_active_idx" RENAME TO "action_definitions_holder_type_active_idx";--> statement-breakpoint
ALTER INDEX "action_definitions_card_type_id_idx" RENAME TO "action_definitions_holder_type_id_idx";--> statement-breakpoint
ALTER INDEX "action_logs_card_id_idx" RENAME TO "action_logs_holder_id_idx";--> statement-breakpoint
ALTER INDEX "card_snapshots_card_created_idx" RENAME TO "holder_snapshots_holder_created_idx";--> statement-breakpoint
ALTER INDEX "card_type_active_zone_fields_card_type_id_idx" RENAME TO "holder_type_active_zone_fields_holder_type_id_idx";--> statement-breakpoint
ALTER INDEX "card_type_active_zone_fields_tenant_id_idx" RENAME TO "holder_type_active_zone_fields_tenant_id_idx";--> statement-breakpoint
ALTER INDEX "card_type_designs_card_design_id_idx" RENAME TO "holder_type_designs_card_design_id_idx";--> statement-breakpoint
ALTER INDEX "card_type_designs_card_type_id_idx" RENAME TO "holder_type_designs_holder_type_id_idx";--> statement-breakpoint
ALTER INDEX "card_type_designs_tenant_id_idx" RENAME TO "holder_type_designs_tenant_id_idx";--> statement-breakpoint
ALTER INDEX "card_type_summary_fields_card_type_id_idx" RENAME TO "holder_type_summary_fields_holder_type_id_idx";--> statement-breakpoint
ALTER INDEX "card_type_summary_fields_tenant_id_idx" RENAME TO "holder_type_summary_fields_tenant_id_idx";--> statement-breakpoint
ALTER INDEX "card_types_archived_at_idx" RENAME TO "holder_types_archived_at_idx";--> statement-breakpoint
ALTER INDEX "card_types_tenant_id_idx" RENAME TO "holder_types_tenant_id_idx";--> statement-breakpoint
ALTER INDEX "card_types_tenant_status_idx" RENAME TO "holder_types_tenant_status_idx";--> statement-breakpoint
ALTER INDEX "cards_archived_at_idx" RENAME TO "holders_archived_at_idx";--> statement-breakpoint
ALTER INDEX "cards_archived_via_type_id_idx" RENAME TO "holders_archived_via_type_id_idx";--> statement-breakpoint
ALTER INDEX "cards_card_type_id_idx" RENAME TO "holders_holder_type_id_idx";--> statement-breakpoint
ALTER INDEX "cards_tenant_code_idx" RENAME TO "holders_tenant_code_idx";--> statement-breakpoint
ALTER INDEX "cards_tenant_id_idx" RENAME TO "holders_tenant_id_idx";--> statement-breakpoint
ALTER INDEX "cards_tenant_status_idx" RENAME TO "holders_tenant_status_idx";--> statement-breakpoint
ALTER INDEX "field_definitions_card_type_id_idx" RENAME TO "field_definitions_holder_type_id_idx";--> statement-breakpoint
ALTER INDEX "field_definitions_card_type_position_idx" RENAME TO "field_definitions_holder_type_position_idx";--> statement-breakpoint
ALTER INDEX "field_values_card_id_idx" RENAME TO "field_values_holder_id_idx";--> statement-breakpoint
ALTER INDEX "scan_validations_card_type_active_idx" RENAME TO "scan_validations_holder_type_active_idx";--> statement-breakpoint
ALTER INDEX "scan_validations_card_type_id_idx" RENAME TO "scan_validations_holder_type_id_idx";--> statement-breakpoint
-- ── 5. Compatibility views ────────────────────────────────────────────────────
CREATE VIEW "card_type_active_zone_fields" AS SELECT
	"id",
	"tenant_id",
	"holder_type_id" AS "card_type_id",
	"field_definition_id",
	"position",
	"row_span",
	"created_at"
FROM "holder_type_active_zone_fields";
--> statement-breakpoint
CREATE VIEW "card_type_summary_fields" AS SELECT
	"id",
	"tenant_id",
	"holder_type_id" AS "card_type_id",
	"field_definition_id",
	"position",
	"created_at"
FROM "holder_type_summary_fields";
--> statement-breakpoint
CREATE VIEW "card_type_designs" AS SELECT
	"id",
	"tenant_id",
	"holder_type_id" AS "card_type_id",
	"card_design_id",
	"kind",
	"created_at"
FROM "holder_type_designs";
--> statement-breakpoint
CREATE VIEW "card_types" AS SELECT
	"id",
	"tenant_id",
	"name",
	"description",
	"created_at",
	"updated_at",
	"status",
	"archived_at",
	"archived_by",
	"status_before_archive",
	"presence_field_definition_id"
FROM "holder_types";
--> statement-breakpoint
CREATE VIEW "card_snapshots" AS SELECT
	"id",
	"tenant_id",
	"holder_id" AS "card_id",
	"previous_snapshot_id",
	"payload",
	"content_hash",
	"created_at"
FROM "holder_snapshots";
--> statement-breakpoint
CREATE VIEW "cards" AS SELECT
	"id",
	"holder_type_id" AS "card_type_id",
	"tenant_id",
	"status",
	"created_at",
	"updated_at",
	"code",
	"archived_at",
	"archived_by",
	"status_before_archive",
	"archived_via_type_id",
	"current_snapshot_id"
FROM "holders";
