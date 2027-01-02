-- ROLLBACK for 0026_drop_holder_compat.sql
--
-- ⚠️ MANUAL ONLY. drizzle-kit neither generates nor runs down migrations.
-- Apply with:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f drizzle/down/0026_drop_holder_compat.down.sql
-- Then delete the 0026 entry from drizzle/meta/_journal.json and its row from
-- drizzle.__drizzle_migrations so the migrator does not consider it applied.
--
-- LOSSLESS, and rarely needed: only a version older than credentials uses these
-- views and triggers. If 0027 is applied, run its rollback first.


CREATE VIEW "card_type_active_zone_fields" AS SELECT
	"id",
	"tenant_id",
	"holder_type_id" AS "card_type_id",
	"field_definition_id",
	"position",
	"row_span",
	"created_at"
FROM "holder_type_active_zone_fields";
CREATE VIEW "card_type_summary_fields" AS SELECT
	"id",
	"tenant_id",
	"holder_type_id" AS "card_type_id",
	"field_definition_id",
	"position",
	"created_at"
FROM "holder_type_summary_fields";
CREATE VIEW "card_type_designs" AS SELECT
	"id",
	"tenant_id",
	"holder_type_id" AS "card_type_id",
	"card_design_id",
	"kind",
	"created_at"
FROM "holder_type_designs";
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
CREATE VIEW "card_snapshots" AS SELECT
	"id",
	"tenant_id",
	"holder_id" AS "card_id",
	"previous_snapshot_id",
	"payload",
	"content_hash",
	"created_at"
FROM "holder_snapshots";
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

CREATE FUNCTION sync_credential_on_holder_insert() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM credentials WHERE holder_id = NEW.id) THEN
    INSERT INTO credentials (tenant_id, holder_id, identifier)
    VALUES (NEW.tenant_id, NEW.id, NEW.code);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER holders_sync_credential_insert
  AFTER INSERT ON holders
  FOR EACH ROW
  EXECUTE FUNCTION sync_credential_on_holder_insert();

CREATE FUNCTION sync_credential_on_holder_code_change() RETURNS trigger AS $$
BEGIN
  UPDATE credentials
  SET identifier = NEW.code, updated_at = now()
  WHERE holder_id = NEW.id AND identifier = OLD.code AND status = 'active';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER holders_sync_credential_code
  AFTER UPDATE OF code ON holders
  FOR EACH ROW
  WHEN (OLD.code IS DISTINCT FROM NEW.code)
  EXECUTE FUNCTION sync_credential_on_holder_code_change();
