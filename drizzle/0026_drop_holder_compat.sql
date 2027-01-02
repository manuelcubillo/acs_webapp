-- Clean-up, part 1 of 2 (delivery 4 of 4): remove what 0023 and 0024 left so
-- that the version BEFORE holders and credentials could keep running.
--
-- No row and no table changes. The deployed version uses neither the views nor
-- the triggers, so this part alone is safe before or after deploying.
--
-- From here on, a version older than credentials cannot run on this schema, and
-- a holder written by hand in SQL needs its credential written too: nothing
-- creates it behind the scenes any more.
--
-- See ADR docs/context/decisions/2027-01-01-card-to-holder-rename.md, phase 2.

-- Fail fast, changing nothing, rather than queue every scan behind a lock.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
-- ── 1. Views under the old table names (0023) ─────────────────────────────────
DROP VIEW "card_type_active_zone_fields";--> statement-breakpoint
DROP VIEW "card_type_summary_fields";--> statement-breakpoint
DROP VIEW "card_type_designs";--> statement-breakpoint
DROP VIEW "card_types";--> statement-breakpoint
DROP VIEW "card_snapshots";--> statement-breakpoint
DROP VIEW "cards";--> statement-breakpoint
-- ── 2. Triggers that kept credentials in step (0024, 0025) ────────────────────
DROP TRIGGER "holders_sync_credential_code" ON "holders";--> statement-breakpoint
DROP TRIGGER "holders_sync_credential_insert" ON "holders";--> statement-breakpoint
DROP FUNCTION sync_credential_on_holder_code_change();--> statement-breakpoint
DROP FUNCTION sync_credential_on_holder_insert();
