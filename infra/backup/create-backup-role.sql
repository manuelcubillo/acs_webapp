-- Read-only role for the nightly backup. Run once on production, in the Neon
-- SQL Editor, as the role that owns the tables.
-- Replace <PASSWORD> first: letters and digits only, so it needs no escaping in
-- a connection URL. Never commit the real value.
CREATE ROLE backup_reader LOGIN PASSWORD '<PASSWORD>';
ALTER ROLE backup_reader SET default_transaction_read_only = on;

GRANT USAGE ON SCHEMA public, drizzle TO backup_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public, drizzle TO backup_reader;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, drizzle TO backup_reader;

-- Tables created by future migrations, as long as the same role runs them.
ALTER DEFAULT PRIVILEGES IN SCHEMA public, drizzle GRANT SELECT ON TABLES TO backup_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public, drizzle GRANT SELECT ON SEQUENCES TO backup_reader;
