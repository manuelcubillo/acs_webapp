-- Adds `credentials`: what a holder presents at the door, separate from the
-- holder itself (ADR 2027-01-01-credentials.md).
--
-- Every existing holder gets ONE physical credential with its current code, so
-- every card already printed keeps working.
--
-- Nothing is removed or renamed. Two triggers on `holders` keep credentials in
-- step when the PREVIOUS application version, which does not know this table,
-- creates a holder or changes its code. That is what makes it safe to migrate
-- before deploying, and to roll the application back. They are temporary: the
-- current version writes credentials itself and never depends on them.
--
-- ORDER MATTERS. The constraint on `holders` comes first because its lock, held
-- until commit, stops a holder from being created between the backfill and the
-- triggers. The backfill comes last because PostgreSQL refuses to ALTER a table
-- that has pending foreign-key checks.
--
-- lock_timeout: fail fast instead of queueing behind a long query and blocking
-- every scan meanwhile. If it fires, nothing was applied: run it again.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "holders" ADD CONSTRAINT "holders_id_tenant_unique" UNIQUE("id","tenant_id");--> statement-breakpoint
-- ── 1. Table ──────────────────────────────────────────────────────────────────
CREATE TYPE "public"."credential_status" AS ENUM('active', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."credential_type" AS ENUM('physical_card', 'mobile_pass', 'nfc');--> statement-breakpoint
CREATE TABLE "credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"holder_id" uuid NOT NULL,
	"type" "credential_type" DEFAULT 'physical_card' NOT NULL,
	"identifier" text NOT NULL,
	"status" "credential_status" DEFAULT 'active' NOT NULL,
	"blocked_at" timestamp,
	"blocked_by" text,
	"block_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "credentials_tenant_identifier_unique" UNIQUE("tenant_id","identifier"),
	CONSTRAINT "credentials_block_metadata_ck" CHECK (("credentials"."status" = 'blocked') = ("credentials"."blocked_at" IS NOT NULL)
          AND ("credentials"."status" = 'blocked' OR ("credentials"."blocked_by" IS NULL AND "credentials"."block_reason" IS NULL)))
);
--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_blocked_by_user_id_fk" FOREIGN KEY ("blocked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_holder_tenant_fk" FOREIGN KEY ("holder_id","tenant_id") REFERENCES "public"."holders"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credentials_holder_id_idx" ON "credentials" USING btree ("holder_id");--> statement-breakpoint
-- ── 2. Which credential each scan used ────────────────────────────────────────
ALTER TABLE "action_logs" ADD COLUMN "credential_id" uuid;--> statement-breakpoint
ALTER TABLE "action_logs" ADD CONSTRAINT "action_logs_credential_id_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."credentials"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "action_logs_credential_id_idx" ON "action_logs" USING btree ("credential_id") WHERE "action_logs"."credential_id" IS NOT NULL;--> statement-breakpoint
-- ── 3. Synchronisation for the previous application version ───────────────────
-- A holder inserted without a credential gets one. The current version inserts
-- both in one statement, and AFTER triggers run at the end of it, so here it
-- already has one and nothing happens. An identifier taken by ANOTHER holder
-- still fails: it must not be swallowed.
CREATE FUNCTION sync_credential_on_holder_insert() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM credentials WHERE holder_id = NEW.id) THEN
    INSERT INTO credentials (tenant_id, holder_id, identifier)
    VALUES (NEW.tenant_id, NEW.id, NEW.code);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER holders_sync_credential_insert
  AFTER INSERT ON holders
  FOR EACH ROW
  EXECUTE FUNCTION sync_credential_on_holder_insert();--> statement-breakpoint
-- Changing a holder's code moves the credential that carried the old one.
CREATE FUNCTION sync_credential_on_holder_code_change() RETURNS trigger AS $$
BEGIN
  UPDATE credentials
  SET identifier = NEW.code, updated_at = now()
  WHERE holder_id = NEW.id AND identifier = OLD.code;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER holders_sync_credential_code
  AFTER UPDATE OF code ON holders
  FOR EACH ROW
  WHEN (OLD.code IS DISTINCT FROM NEW.code)
  EXECUTE FUNCTION sync_credential_on_holder_code_change();--> statement-breakpoint
-- ── 4. One credential per existing holder ─────────────────────────────────────
INSERT INTO "credentials" ("tenant_id", "holder_id", "identifier", "created_at", "updated_at")
SELECT "tenant_id", "id", "code", "created_at", "created_at" FROM "holders";
