-- Read-only role for the nightly backup. Idempotent: running it again only
-- changes the password.
--
-- Run by infra/backup/setup.sh through psql, as the role that owns the tables.
-- The script supplies the psql variable `password`; no real value belongs here.
SELECT 'CREATE ROLE backup_reader LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'backup_reader')
\gexec

ALTER ROLE backup_reader PASSWORD :'password';
ALTER ROLE backup_reader SET default_transaction_read_only = on;

GRANT USAGE ON SCHEMA public, drizzle TO backup_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public, drizzle TO backup_reader;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, drizzle TO backup_reader;

-- Tables created by future migrations, as long as the same role runs them.
ALTER DEFAULT PRIVILEGES IN SCHEMA public, drizzle GRANT SELECT ON TABLES TO backup_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public, drizzle GRANT SELECT ON SEQUENCES TO backup_reader;
