-- Clean-up, part 2 of 2 (delivery 4 of 4): the last columns and constraints that
-- still said "card" where they mean the holder. Names only: no row is rewritten.
--
-- ⚠️ NOT SAFE TO RUN AHEAD OF THE DEPLOYMENT. No view can stand in for a table
-- that keeps its own name, so the previous version fails on these five tables
-- (scans included) from the moment this commits until the new one is live. Run
-- it when the new build is ready to go out, at a quiet time.
--
-- Rolling the application back needs drizzle/down/0027_holder_columns.down.sql
-- as well, for the same reason.
--
-- What keeps "card" for good is listed in ADR
-- docs/context/decisions/2027-01-01-card-to-holder-rename.md: stored data, and
-- the designs, which do describe a physical card.

-- Fail fast, changing nothing, rather than queue every scan behind a lock.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- ── 1. Columns ────────────────────────────────────────────────────────────────
ALTER TABLE "action_definitions" RENAME COLUMN "card_type_id" TO "holder_type_id";--> statement-breakpoint
ALTER TABLE "field_definitions" RENAME COLUMN "card_type_id" TO "holder_type_id";--> statement-breakpoint
ALTER TABLE "scan_validations" RENAME COLUMN "card_type_id" TO "holder_type_id";--> statement-breakpoint
ALTER TABLE "field_values" RENAME COLUMN "card_id" TO "holder_id";--> statement-breakpoint
ALTER TABLE "action_logs" RENAME COLUMN "card_id" TO "holder_id";--> statement-breakpoint
ALTER TABLE "action_logs" RENAME COLUMN "card_snapshot_id" TO "holder_snapshot_id";--> statement-breakpoint
-- ── 2. Constraints ────────────────────────────────────────────────────────────
ALTER TABLE "action_definitions" RENAME CONSTRAINT "action_definitions_card_type_id_holder_types_id_fk" TO "action_definitions_holder_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "field_definitions" RENAME CONSTRAINT "field_definitions_card_type_id_holder_types_id_fk" TO "field_definitions_holder_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "scan_validations" RENAME CONSTRAINT "scan_validations_card_type_id_holder_types_id_fk" TO "scan_validations_holder_type_id_holder_types_id_fk";--> statement-breakpoint
ALTER TABLE "field_values" RENAME CONSTRAINT "field_values_card_id_holders_id_fk" TO "field_values_holder_id_holders_id_fk";--> statement-breakpoint
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_card_id_holders_id_fk" TO "action_logs_holder_id_holders_id_fk";--> statement-breakpoint
ALTER TABLE "action_logs" RENAME CONSTRAINT "action_logs_card_snapshot_id_holder_snapshots_id_fk" TO "action_logs_holder_snapshot_id_holder_snapshots_id_fk";--> statement-breakpoint
ALTER TABLE "holders" RENAME CONSTRAINT "cards_tenant_code_unique" TO "holders_tenant_code_unique";
