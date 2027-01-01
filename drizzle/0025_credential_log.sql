-- Adds the `credential` log type: who added, blocked, reactivated or replaced a
-- holder's card (ADR 2027-01-01-credentials.md, phase 2).
--
-- Additive, and safe to run before deploying: the previous version never writes
-- the new value and its history filters only ask for the types it knows.
--
-- ⚠️ Postgres forbids USING a new enum value in the transaction that adds it.
-- Nothing below does; anything that needs 'credential' goes in a later migration.
ALTER TYPE "public"."log_type" ADD VALUE IF NOT EXISTS 'credential';--> statement-breakpoint
-- Changing a holder's code moves its first credential only while it is ACTIVE.
-- Once cards can be blocked, that credential may belong to a lost one: moving it
-- would block the new code and forget what the lost card says. Same rule as
-- `updateHolderCode`. Temporary, like the trigger that calls it (0024).
CREATE OR REPLACE FUNCTION sync_credential_on_holder_code_change() RETURNS trigger AS $$
BEGIN
  UPDATE credentials
  SET identifier = NEW.code, updated_at = now()
  WHERE holder_id = NEW.id AND identifier = OLD.code AND status = 'active';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
