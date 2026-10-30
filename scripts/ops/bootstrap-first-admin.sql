-- OWNER PROCEDURE (run once, as the migration/owner role, after the first staff member has
-- accepted their Supabase invitation). Makes them the first Administrator.
-- Uses the user's ID (Supabase dashboard > Authentication > Users), because auth.users has
-- row-level security and is not readable by the owner role.
--   psql "$OWNER_DATABASE_URL" -v id=<uuid> -f scripts/ops/bootstrap-first-admin.sql
\set ON_ERROR_STOP on
SELECT set_config('jldh.target', :'id', false) \gset
DO $$
BEGIN
  UPDATE public.staff_profiles SET role = 'administrator', status = 'active'
  WHERE id = current_setting('jldh.target')::uuid AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no pending staff profile with id %', current_setting('jldh.target');
  END IF;
  UPDATE public.staff_invariants SET bootstrapped = true WHERE id = 1;
END $$;
SELECT full_name, role, status FROM public.staff_profiles WHERE role = 'administrator' AND status = 'active';
