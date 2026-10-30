-- OWNER PROCEDURE (decision A-9): reactivate a deactivated staff account. Not possible in the
-- portal by design. Record the reason and approver in the decision log first. Audited with
-- no portal actor ("outside portal (app_owner)").
--   psql "$OWNER_DATABASE_URL" -v id=<uuid> -f scripts/ops/reactivate-staff.sql
\set ON_ERROR_STOP on
SELECT set_config('jldh.target', :'id', false) \gset
BEGIN;
SET LOCAL app.staff_reactivation = 'on';
DO $$
BEGIN
  UPDATE public.staff_profiles SET status = 'active', deactivated_at = NULL
  WHERE id = current_setting('jldh.target')::uuid AND status = 'deactivated';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no deactivated staff profile with id %', current_setting('jldh.target');
  END IF;
END $$;
COMMIT;
