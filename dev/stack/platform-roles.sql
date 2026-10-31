-- DEV/TEST ONLY. Recreates the cluster roles a Supabase project already has, so the
-- application migrations can be exercised against the real Supabase Auth and PostgREST
-- binaries locally. Never run against a Supabase project: these roles exist there.
--
--   anon, authenticated, service_role  API roles PostgREST switches into
--   authenticator                      the login role PostgREST uses (session_user)
--   supabase_auth_admin                owns the auth schema; Supabase Auth logs in as it
--   app_owner                          stands in for Supabase's non-superuser "postgres"
--                                      role that applies migrations (no BYPASSRLS)
\set ON_ERROR_STOP on
\o /dev/null
SELECT set_config('jldh.pw_authenticator', :'pw_authenticator', false),
       set_config('jldh.pw_auth_admin', :'pw_auth_admin', false),
       set_config('jldh.pw_app_owner', :'pw_app_owner', false);
\o
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator LOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin LOGIN NOINHERIT CREATEROLE; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_storage_admin') THEN CREATE ROLE supabase_storage_admin NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_owner') THEN CREATE ROLE app_owner LOGIN NOSUPERUSER CREATEROLE NOBYPASSRLS; END IF;
  EXECUTE format('ALTER ROLE authenticator PASSWORD %L', current_setting('jldh.pw_authenticator'));
  EXECUTE format('ALTER ROLE supabase_auth_admin PASSWORD %L', current_setting('jldh.pw_auth_admin'));
  EXECUTE format('ALTER ROLE app_owner PASSWORD %L', current_setting('jldh.pw_app_owner'));
END $$;
GRANT anon, authenticated, service_role TO authenticator;
-- Assumption U-9: Supabase's migration role can manage Storage policies; modelled here by membership.
GRANT supabase_storage_admin TO app_owner;
ALTER ROLE supabase_auth_admin SET search_path = auth;
