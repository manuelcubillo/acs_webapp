-- ROLLBACK for 0023_card_to_holder.sql
--
-- ⚠️ MANUAL ONLY. drizzle-kit neither generates nor runs down migrations.
-- Apply with:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f drizzle/down/0023_card_to_holder.down.sql
-- Then delete the 0023 entry from drizzle/meta/_journal.json and its row from
-- drizzle.__drizzle_migrations so the migrator does not consider it applied.
--
-- LOSSLESS: 0023 only renames. But you rarely need this file: the previous
-- application version runs on the renamed schema through the compatibility
-- views, so rolling the APPLICATION back is enough. Running this while the
-- holder-based version is deployed breaks that version.

DROP VIEW "card_type_active_zone_fields";
DROP VIEW "card_type_summary_fields";
DROP VIEW "card_type_designs";
DROP VIEW "card_types";
DROP VIEW "card_snapshots";
DROP VIEW "cards";

ALTER TABLE "holder_snapshots" RENAME COLUMN "holder_id" TO "card_id";
ALTER TABLE "holder_type_active_zone_fields" RENAME COLUMN "holder_type_id" TO "card_type_id";
ALTER TABLE "holder_type_designs" RENAME COLUMN "holder_type_id" TO "card_type_id";
ALTER TABLE "holder_type_summary_fields" RENAME COLUMN "holder_type_id" TO "card_type_id";
ALTER TABLE "holders" RENAME COLUMN "holder_type_id" TO "card_type_id";
ALTER TABLE "action_definitions" RENAME CONSTRAINT "action_definitions_card_type_id_holder_types_id_fk" TO "action_definitions_card_type_id_card_types_id_fk";
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_card_id_holders_id_fk" TO "action_logs_card_id_cards_id_fk";
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_card_snapshot_id_holder_snapshots_id_fk" TO "action_logs_card_snapshot_id_card_snapshots_id_fk";
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "holder_snapshots_holder_id_holders_id_fk" TO "card_snapshots_card_id_cards_id_fk";
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "holder_snapshots_previous_snapshot_id_holder_snapshots_id_fk" TO "card_snapshots_previous_snapshot_id_card_snapshots_id_fk";
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "holder_snapshots_tenant_id_tenants_id_fk" TO "card_snapshots_tenant_id_tenants_id_fk";
ALTER TABLE "holder_snapshots" RENAME CONSTRAINT "holder_snapshots_pkey" TO "card_snapshots_pkey";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_position_range" TO "card_type_active_zone_fields_position_range";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_row_span_range" TO "card_type_active_zone_fields_row_span_range";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_holder_type_id_holder_types_id_f" TO "card_type_active_zone_fields_card_type_id_card_types_id_fk";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_field_definition_id_field_defini" TO "card_type_active_zone_fields_field_definition_id_field_definiti";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_tenant_id_tenants_id_fk" TO "card_type_active_zone_fields_tenant_id_tenants_id_fk";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_pkey" TO "card_type_active_zone_fields_pkey";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_position_unique" TO "card_type_active_zone_fields_position_unique";
ALTER TABLE "holder_type_active_zone_fields" RENAME CONSTRAINT "holder_type_active_zone_fields_unique" TO "card_type_active_zone_fields_unique";
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "holder_type_designs_card_design_id_card_designs_id_fk" TO "card_type_designs_card_design_id_card_designs_id_fk";
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "holder_type_designs_holder_type_id_holder_types_id_fk" TO "card_type_designs_card_type_id_card_types_id_fk";
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "holder_type_designs_pkey" TO "card_type_designs_pkey";
ALTER TABLE "holder_type_designs" RENAME CONSTRAINT "holder_type_designs_type_kind_unique" TO "card_type_designs_type_kind_unique";
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "holder_type_summary_fields_holder_type_id_holder_types_id_fk" TO "card_type_summary_fields_card_type_id_card_types_id_fk";
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "holder_type_summary_fields_field_definition_id_field_definition" TO "card_type_summary_fields_field_definition_id_field_definitions_";
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "holder_type_summary_fields_tenant_id_tenants_id_fk" TO "card_type_summary_fields_tenant_id_tenants_id_fk";
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "holder_type_summary_fields_pkey" TO "card_type_summary_fields_pkey";
ALTER TABLE "holder_type_summary_fields" RENAME CONSTRAINT "holder_type_summary_fields_unique" TO "card_type_summary_fields_unique";
ALTER TABLE "holder_types" RENAME CONSTRAINT "holder_types_archive_metadata_ck" TO "card_types_archive_metadata_ck";
ALTER TABLE "holder_types" RENAME CONSTRAINT "holder_types_no_expired_ck" TO "card_types_no_expired_ck";
ALTER TABLE "holder_types" RENAME CONSTRAINT "holder_types_archived_by_user_id_fk" TO "card_types_archived_by_user_id_fk";
ALTER TABLE "holder_types" RENAME CONSTRAINT "holder_types_presence_field_definition_id_field_definitions_id_" TO "card_types_presence_field_definition_id_field_definitions_id_fk";
ALTER TABLE "holder_types" RENAME CONSTRAINT "holder_types_tenant_id_tenants_id_fk" TO "card_types_tenant_id_tenants_id_fk";
ALTER TABLE "holder_types" RENAME CONSTRAINT "holder_types_pkey" TO "card_types_pkey";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_archive_metadata_ck" TO "cards_archive_metadata_ck";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_archived_by_user_id_fk" TO "cards_archived_by_user_id_fk";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_archived_via_type_id_holder_types_id_fk" TO "cards_archived_via_type_id_card_types_id_fk";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_holder_type_id_holder_types_id_fk" TO "cards_card_type_id_card_types_id_fk";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_current_snapshot_id_holder_snapshots_id_fk" TO "cards_current_snapshot_id_card_snapshots_id_fk";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_tenant_id_tenants_id_fk" TO "cards_tenant_id_tenants_id_fk";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_pkey" TO "cards_pkey";
ALTER TABLE "field_definitions" RENAME CONSTRAINT "field_definitions_card_type_id_holder_types_id_fk" TO "field_definitions_card_type_id_card_types_id_fk";
ALTER TABLE "field_values" RENAME CONSTRAINT "field_values_card_id_holders_id_fk" TO "field_values_card_id_cards_id_fk";
ALTER TABLE "field_values" RENAME CONSTRAINT "field_values_holder_field_unique" TO "field_values_card_field_unique";
ALTER TABLE "scan_validations" RENAME CONSTRAINT "scan_validations_card_type_id_holder_types_id_fk" TO "scan_validations_card_type_id_card_types_id_fk";
ALTER INDEX "action_definitions_holder_type_active_idx" RENAME TO "action_definitions_card_type_active_idx";
ALTER INDEX "action_definitions_holder_type_id_idx" RENAME TO "action_definitions_card_type_id_idx";
ALTER INDEX "action_logs_holder_id_idx" RENAME TO "action_logs_card_id_idx";
ALTER INDEX "holder_snapshots_holder_created_idx" RENAME TO "card_snapshots_card_created_idx";
ALTER INDEX "holder_type_active_zone_fields_holder_type_id_idx" RENAME TO "card_type_active_zone_fields_card_type_id_idx";
ALTER INDEX "holder_type_active_zone_fields_tenant_id_idx" RENAME TO "card_type_active_zone_fields_tenant_id_idx";
ALTER INDEX "holder_type_designs_card_design_id_idx" RENAME TO "card_type_designs_card_design_id_idx";
ALTER INDEX "holder_type_designs_holder_type_id_idx" RENAME TO "card_type_designs_card_type_id_idx";
ALTER INDEX "holder_type_designs_tenant_id_idx" RENAME TO "card_type_designs_tenant_id_idx";
ALTER INDEX "holder_type_summary_fields_holder_type_id_idx" RENAME TO "card_type_summary_fields_card_type_id_idx";
ALTER INDEX "holder_type_summary_fields_tenant_id_idx" RENAME TO "card_type_summary_fields_tenant_id_idx";
ALTER INDEX "holder_types_archived_at_idx" RENAME TO "card_types_archived_at_idx";
ALTER INDEX "holder_types_tenant_id_idx" RENAME TO "card_types_tenant_id_idx";
ALTER INDEX "holder_types_tenant_status_idx" RENAME TO "card_types_tenant_status_idx";
ALTER INDEX "holders_archived_at_idx" RENAME TO "cards_archived_at_idx";
ALTER INDEX "holders_archived_via_type_id_idx" RENAME TO "cards_archived_via_type_id_idx";
ALTER INDEX "holders_holder_type_id_idx" RENAME TO "cards_card_type_id_idx";
ALTER INDEX "holders_tenant_code_idx" RENAME TO "cards_tenant_code_idx";
ALTER INDEX "holders_tenant_id_idx" RENAME TO "cards_tenant_id_idx";
ALTER INDEX "holders_tenant_status_idx" RENAME TO "cards_tenant_status_idx";
ALTER INDEX "field_definitions_holder_type_id_idx" RENAME TO "field_definitions_card_type_id_idx";
ALTER INDEX "field_definitions_holder_type_position_idx" RENAME TO "field_definitions_card_type_position_idx";
ALTER INDEX "field_values_holder_id_idx" RENAME TO "field_values_card_id_idx";
ALTER INDEX "scan_validations_holder_type_active_idx" RENAME TO "scan_validations_card_type_active_idx";
ALTER INDEX "scan_validations_holder_type_id_idx" RENAME TO "scan_validations_card_type_id_idx";

ALTER TABLE "holder_type_active_zone_fields" RENAME TO "card_type_active_zone_fields";
ALTER TABLE "holder_type_summary_fields" RENAME TO "card_type_summary_fields";
ALTER TABLE "holder_type_designs" RENAME TO "card_type_designs";
ALTER TABLE "holder_types" RENAME TO "card_types";
ALTER TABLE "holder_snapshots" RENAME TO "card_snapshots";
ALTER TABLE "holders" RENAME TO "cards";
