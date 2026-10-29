-- Janan Luwum Dining Hall: migration 4 of 4 — roles, privileges, RLS, seed.
-- Order: dedicated role -> revoke platform defaults -> explicit grants -> RLS -> seed.

-- ---------------------------------------------------------------------------
-- Dedicated feedback role (v3 section 9.2). Password is NOT set here: the
-- owner sets it out of band and stores it only in the host's server-side secrets.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'feedback_writer') THEN
    CREATE ROLE feedback_writer LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS CONNECTION LIMIT 5;
  END IF;
END $$;
ALTER ROLE feedback_writer SET statement_timeout = '5s';

-- ---------------------------------------------------------------------------
-- Undo broad platform defaults for this owner's objects, present and future.
-- ---------------------------------------------------------------------------
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role, PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role, PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role, PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated, service_role, PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated, service_role, PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated, service_role, PUBLIC;

GRANT USAGE ON SCHEMA public TO feedback_writer;

-- ---------------------------------------------------------------------------
-- Function EXECUTE grants
-- ---------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.current_staff_role() TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.activate_staff(uuid, public.staff_role),
  public.set_staff_role(uuid, public.staff_role),
  public.deactivate_staff(uuid),
  public.create_draft(public.content_section, uuid),
  public.discard_draft(uuid),
  public.verify_version(uuid),
  public.reopen_version(uuid),
  public.publish_version(uuid),
  public.publish_announcement(uuid),
  public.archive_announcement(uuid)
TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.submit_feedback(text, public.feedback_category, text, smallint, public.customer_group, text, text, boolean)
TO feedback_writer;

-- ---------------------------------------------------------------------------
-- Table and column grants
-- ---------------------------------------------------------------------------
-- staff_profiles (v3 section 9.1)
GRANT SELECT (id, full_name, role, status, deactivated_at, created_at, updated_at)
  ON public.staff_profiles TO authenticated;
GRANT UPDATE (full_name) ON public.staff_profiles TO authenticated;

-- meal_periods
GRANT SELECT ON public.meal_periods TO anon, authenticated;

-- content_versions: reads only; all changes go through the state functions.
GRANT SELECT (id, section, status, published_at) ON public.content_versions TO anon;
GRANT SELECT ON public.content_versions TO authenticated;

-- menu_entries
GRANT SELECT (id, version_id, day_of_week, meal_period, position, name, source_label, note)
  ON public.menu_entries TO anon;
GRANT SELECT ON public.menu_entries TO authenticated;
GRANT INSERT (version_id, day_of_week, meal_period, position, name, source_label, note)
  ON public.menu_entries TO authenticated;
GRANT UPDATE (day_of_week, meal_period, position, name, source_label, note)
  ON public.menu_entries TO authenticated;
GRANT DELETE ON public.menu_entries TO authenticated;

-- offering_entries
GRANT SELECT (id, version_id, code, kind, public_name, price_ugx, price_basis, inclusions_text,
              show_publicly, sort_order)
  ON public.offering_entries TO anon;
GRANT SELECT ON public.offering_entries TO authenticated;
GRANT INSERT (version_id, code, kind, dev_label, public_name, price_ugx, price_basis, inclusions_text,
              show_publicly, sort_order)
  ON public.offering_entries TO authenticated;
GRANT UPDATE (code, kind, dev_label, public_name, price_ugx, price_basis, inclusions_text,
              show_publicly, sort_order)
  ON public.offering_entries TO authenticated;
GRANT DELETE ON public.offering_entries TO authenticated;

-- contact_entries
GRANT SELECT (id, version_id, kind, meal_period, label, value, account_name, bank_name,
              show_publicly, sort_order)
  ON public.contact_entries TO anon;
GRANT SELECT ON public.contact_entries TO authenticated;
GRANT INSERT (version_id, kind, meal_period, label, value, account_name, bank_name, show_publicly, sort_order)
  ON public.contact_entries TO authenticated;
GRANT UPDATE (kind, meal_period, label, value, account_name, bank_name, show_publicly, sort_order)
  ON public.contact_entries TO authenticated;
GRANT DELETE ON public.contact_entries TO authenticated;

-- announcements: status changes only through functions.
GRANT SELECT (id, title, body, starts_at, ends_at, status) ON public.announcements TO anon;
GRANT SELECT ON public.announcements TO authenticated;
GRANT INSERT (title, body, starts_at, ends_at) ON public.announcements TO authenticated;
GRANT UPDATE (title, body, starts_at, ends_at) ON public.announcements TO authenticated;
GRANT DELETE ON public.announcements TO authenticated;

-- feedback_submissions: no anon privilege at all (v3 section 9.2).
GRANT SELECT ON public.feedback_submissions TO authenticated;
GRANT UPDATE (status, internal_note) ON public.feedback_submissions TO authenticated;
GRANT DELETE ON public.feedback_submissions TO authenticated;
GRANT INSERT (category, message, rating, customer_group, name, contact, consent_to_contact)
  ON public.feedback_submissions TO feedback_writer;

-- feedback_rate_limits: feedback_writer only.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback_rate_limits TO feedback_writer;

-- audit_log: administrators read; nobody writes directly.
GRANT SELECT ON public.audit_log TO authenticated;

-- staff_invariants: no client privileges.

-- ---------------------------------------------------------------------------
-- Row-level security (enabled, not forced: A-7 deferred)
-- ---------------------------------------------------------------------------
ALTER TABLE public.staff_profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_invariants     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_periods         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_versions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_entries         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offering_entries     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_entries      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log            ENABLE ROW LEVEL SECURITY;

-- staff_profiles
CREATE POLICY staff_select ON public.staff_profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.current_staff_role() = 'administrator');
CREATE POLICY staff_update_own_name ON public.staff_profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() AND public.current_staff_role() IS NOT NULL)
  WITH CHECK (id = auth.uid());
CREATE POLICY staff_update_name_admin ON public.staff_profiles FOR UPDATE TO authenticated
  USING (public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');

-- meal_periods
CREATE POLICY meal_periods_read ON public.meal_periods FOR SELECT TO anon, authenticated USING (true);

-- content_versions
CREATE POLICY cv_public_read ON public.content_versions FOR SELECT TO anon
  USING (status = 'published');
CREATE POLICY cv_staff_read ON public.content_versions FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);

-- menu_entries
CREATE POLICY me_public_read ON public.menu_entries FOR SELECT TO anon
  USING (EXISTS (SELECT 1 FROM public.content_versions v
                 WHERE v.id = version_id AND v.status = 'published'));
CREATE POLICY me_staff_read ON public.menu_entries FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);
CREATE POLICY me_staff_insert ON public.menu_entries FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() IN ('administrator', 'content_editor'));
CREATE POLICY me_staff_update ON public.menu_entries FOR UPDATE TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'content_editor'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'content_editor'));
CREATE POLICY me_staff_delete ON public.menu_entries FOR DELETE TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'content_editor'));

-- offering_entries (Administrator writes)
CREATE POLICY oe_public_read ON public.offering_entries FOR SELECT TO anon
  USING (show_publicly AND EXISTS (SELECT 1 FROM public.content_versions v
                                   WHERE v.id = version_id AND v.status = 'published'));
CREATE POLICY oe_staff_read ON public.offering_entries FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);
CREATE POLICY oe_admin_insert ON public.offering_entries FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY oe_admin_update ON public.offering_entries FOR UPDATE TO authenticated
  USING (public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY oe_admin_delete ON public.offering_entries FOR DELETE TO authenticated
  USING (public.current_staff_role() = 'administrator');

-- contact_entries (Administrator writes)
CREATE POLICY ce_public_read ON public.contact_entries FOR SELECT TO anon
  USING (show_publicly AND EXISTS (SELECT 1 FROM public.content_versions v
                                   WHERE v.id = version_id AND v.status = 'published'));
CREATE POLICY ce_staff_read ON public.contact_entries FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);
CREATE POLICY ce_admin_insert ON public.contact_entries FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY ce_admin_update ON public.contact_entries FOR UPDATE TO authenticated
  USING (public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY ce_admin_delete ON public.contact_entries FOR DELETE TO authenticated
  USING (public.current_staff_role() = 'administrator');

-- announcements
CREATE POLICY an_public_read ON public.announcements FOR SELECT TO anon
  USING (status = 'published');
CREATE POLICY an_staff_read ON public.announcements FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);
CREATE POLICY an_staff_insert ON public.announcements FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() IN ('administrator', 'content_editor'));
CREATE POLICY an_staff_update ON public.announcements FOR UPDATE TO authenticated
  USING (status <> 'archived' AND public.current_staff_role() IN ('administrator', 'content_editor'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'content_editor'));
CREATE POLICY an_staff_delete ON public.announcements FOR DELETE TO authenticated
  USING (status = 'draft' AND public.current_staff_role() IN ('administrator', 'content_editor'));

-- feedback_submissions
CREATE POLICY fb_writer_insert ON public.feedback_submissions FOR INSERT TO feedback_writer
  WITH CHECK (status = 'new' AND internal_note IS NULL AND handled_by IS NULL);
CREATE POLICY fb_staff_read ON public.feedback_submissions FOR SELECT TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'feedback_reviewer'));
CREATE POLICY fb_staff_update ON public.feedback_submissions FOR UPDATE TO authenticated
  USING (public.current_staff_role() IN ('administrator', 'feedback_reviewer'))
  WITH CHECK (public.current_staff_role() IN ('administrator', 'feedback_reviewer'));
CREATE POLICY fb_admin_delete ON public.feedback_submissions FOR DELETE TO authenticated
  USING (public.current_staff_role() = 'administrator');

-- feedback_rate_limits
CREATE POLICY rate_limits_writer ON public.feedback_rate_limits FOR ALL TO feedback_writer
  USING (true) WITH CHECK (true);

-- audit_log
CREATE POLICY audit_admin_read ON public.audit_log FOR SELECT TO authenticated
  USING (public.current_staff_role() = 'administrator');

-- ---------------------------------------------------------------------------
-- Seed: fixed lookups and the invariant row only. No business content.
-- ---------------------------------------------------------------------------
INSERT INTO public.meal_periods (code, display_name, sort_order) VALUES
  ('breakfast', 'Breakfast', 1),
  ('lunch', 'Lunch', 2),
  ('dinner', 'Dinner', 3);
INSERT INTO public.staff_invariants (id, active_admins, bootstrapped) VALUES (1, 0, false);
