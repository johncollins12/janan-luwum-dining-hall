-- RETENTION PROCEDURE. The retention period is NOT yet decided (O-5); do not schedule this
-- until management sets it. Deletes feedback older than :months months and expired rate rows.
-- Each deletion is recorded in the audit log without content.
--   psql "$OWNER_DATABASE_URL" -v months=24 -f scripts/ops/delete-expired-feedback.sql
\set ON_ERROR_STOP on
BEGIN;
DELETE FROM public.feedback_submissions WHERE created_at < now() - make_interval(months => :months);
DELETE FROM public.feedback_rate_limits WHERE window_start < now() - interval '1 day';
COMMIT;
