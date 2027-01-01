-- ROLLBACK for 0024_credentials.sql
--
-- ⚠️ MANUAL ONLY. drizzle-kit neither generates nor runs down migrations.
-- Apply with:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f drizzle/down/0024_credentials.down.sql
-- Then delete the 0024 entry from drizzle/meta/_journal.json and its row from
-- drizzle.__drizzle_migrations so the migrator does not consider it applied.
--
-- NOT LOSSLESS: it deletes every credential, including which ones are blocked,
-- and which credential each scan used. You rarely need it: the previous
-- application version runs on this schema, so rolling the APPLICATION back is
-- enough. Running this while the credential-based version is deployed breaks
-- every scan.

DROP TRIGGER "holders_sync_credential_code" ON "holders";
DROP TRIGGER "holders_sync_credential_insert" ON "holders";
DROP FUNCTION sync_credential_on_holder_code_change();
DROP FUNCTION sync_credential_on_holder_insert();
ALTER TABLE "action_logs" DROP COLUMN "credential_id";
DROP TABLE "credentials";
DROP TYPE "credential_status";
DROP TYPE "credential_type";
ALTER TABLE "holders" DROP CONSTRAINT "holders_id_tenant_unique";
