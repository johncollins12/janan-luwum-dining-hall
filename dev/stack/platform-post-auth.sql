-- DEV/TEST ONLY. Run as superuser after Supabase Auth has migrated the auth schema.
-- Gives the migration role what Supabase's "postgres" role has on auth.users
-- (assumption U-4: verify on the real project).
\set ON_ERROR_STOP on
GRANT SELECT, REFERENCES, TRIGGER ON auth.users TO app_owner;
