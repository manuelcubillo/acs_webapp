-- ROLLBACK for 0027_holder_columns.sql
--
-- ⚠️ MANUAL ONLY. drizzle-kit neither generates nor runs down migrations.
-- Apply with:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f drizzle/down/0027_holder_columns.down.sql
-- Then delete the 0027 entry from drizzle/meta/_journal.json and its row from
-- drizzle.__drizzle_migrations so the migrator does not consider it applied.
--
-- LOSSLESS: names only. REQUIRED when rolling the application back past this
-- change: run it at the same moment as the redeployment, because each version
-- only understands its own names.


SET LOCAL lock_timeout = '5s';
ALTER TABLE "action_definitions" RENAME CONSTRAINT "action_definitions_holder_type_id_holder_types_id_fk" TO "action_definitions_card_type_id_holder_types_id_fk";
ALTER TABLE "field_definitions" RENAME CONSTRAINT "field_definitions_holder_type_id_holder_types_id_fk" TO "field_definitions_card_type_id_holder_types_id_fk";
ALTER TABLE "scan_validations" RENAME CONSTRAINT "scan_validations_holder_type_id_holder_types_id_fk" TO "scan_validations_card_type_id_holder_types_id_fk";
ALTER TABLE "field_values" RENAME CONSTRAINT "field_values_holder_id_holders_id_fk" TO "field_values_card_id_holders_id_fk";
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_holder_id_holders_id_fk" TO "action_logs_card_id_holders_id_fk";
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_holder_snapshot_id_holder_snapshots_id_fk" TO "action_logs_card_snapshot_id_holder_snapshots_id_fk";
ALTER TABLE "holders" RENAME CONSTRAINT "holders_tenant_code_unique" TO "cards_tenant_code_unique";
ALTER TABLE "action_definitions" RENAME COLUMN "holder_type_id" TO "card_type_id";
ALTER TABLE "field_definitions" RENAME COLUMN "holder_type_id" TO "card_type_id";
ALTER TABLE "scan_validations" RENAME COLUMN "holder_type_id" TO "card_type_id";
ALTER TABLE "field_values" RENAME COLUMN "holder_id" TO "card_id";
ALTER TABLE "action_logs" RENAME COLUMN "holder_id" TO "card_id";
ALTER TABLE "action_logs" RENAME COLUMN "holder_snapshot_id" TO "card_snapshot_id";
