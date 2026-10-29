-- DEV/TEST ONLY. Per-database platform setup that Supabase performs for every project,
-- run as superuser before Supabase Auth's own migrations.
\set ON_ERROR_STOP on
CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION supabase_auth_admin;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role, app_owner;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
-- Supabase-style broad defaults for objects the migration role creates.
-- The application migrations must undo these; tests/db/01-catalog checks that they do.
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
