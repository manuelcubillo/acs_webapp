-- ROLLBACK for 0025_credential_log.sql
--
-- ⚠️ MANUAL ONLY. drizzle-kit neither generates nor runs down migrations.
-- Apply with:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f drizzle/down/0025_credential_log.down.sql
-- Then delete the 0025 entry from drizzle/meta/_journal.json and its row from
-- drizzle.__drizzle_migrations so the migrator does not consider it applied.
--
-- NOT LOSSLESS: it deletes the record of who changed each card. You rarely need
-- it: the previous application version runs on this schema as it is.
--
-- 'credential' stays in the log_type enum: Postgres cannot drop an enum value.
-- It is harmless with no rows, and re-applying 0025 tolerates it.

DELETE FROM "action_logs" WHERE "log_type" = 'credential';

CREATE OR REPLACE FUNCTION sync_credential_on_holder_code_change() RETURNS trigger AS $$
BEGIN
  UPDATE credentials
  SET identifier = NEW.code, updated_at = now()
  WHERE holder_id = NEW.id AND identifier = OLD.code;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
