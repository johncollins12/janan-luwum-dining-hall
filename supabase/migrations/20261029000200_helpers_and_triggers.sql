-- Janan Luwum Dining Hall: migration 2 of 4 — helper functions and triggers.
-- Trigger names carry a numeric prefix because Postgres fires same-timing triggers in name order.
-- Functions run with an empty search_path; every reference is schema-qualified.

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------
-- Staff role of the caller, or NULL. Only resolves for API sessions (session_user
-- 'authenticator'); a direct database login such as feedback_writer could otherwise
-- set request.jwt.claims itself and impersonate a staff member (finding F-1).
CREATE FUNCTION public.current_staff_role() RETURNS public.staff_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT sp.role
  FROM public.staff_profiles sp
  WHERE sp.id = auth.uid()
    AND sp.status = 'active'
    AND session_user = 'authenticator'
$$;

-- Caller's user id for metadata and audit, under the same rule.
CREATE FUNCTION public.app_actor_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN session_user = 'authenticator' THEN auth.uid() END
$$;

-- Human-readable actor role for the audit log: staff role, else the effective
-- database role, else the session user (e.g. an owner session shows as app_owner).
CREATE FUNCTION public.app_actor_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(public.current_staff_role()::text,
                  nullif(current_setting('role', true), 'none'),
                  session_user::text)
$$;

-- PROVISIONAL (O-11): the menu-completeness rule stays OFF until management
-- confirms every meal is served every day. Changing this needs a reviewed migration.
CREATE FUNCTION public.cfg_menu_requires_all_slots() RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT false $$;

-- ---------------------------------------------------------------------------
-- Row metadata
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.tg_meta_basic() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE FUNCTION public.tg_meta_updated_by() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := public.app_actor_id();
  RETURN NEW;
END $$;

CREATE FUNCTION public.tg_meta_created_by() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := public.app_actor_id();
  ELSE
    NEW.created_by := OLD.created_by;
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- Staff profiles (v3 section 9.1 and 9.3)
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER on purpose: current_user is the caller for a direct UPDATE,
-- and the function owner when the update comes from an administrator function.
CREATE FUNCTION public.tg_staff_privileged_fields() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'staff id cannot change' USING ERRCODE = '42501';
  END IF;
  IF (NEW.role, NEW.status, NEW.deactivated_at)
       IS DISTINCT FROM (OLD.role, OLD.status, OLD.deactivated_at)
     AND current_user IN ('anon', 'authenticated', 'feedback_writer', 'authenticator', 'service_role') THEN
    RAISE EXCEPTION 'role and status change only through administrator functions'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.tg_staff_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'deactivated' THEN
      -- Reactivation (A-9): owner procedure only, never through the API or the app.
      IF NOT (coalesce(current_setting('app.staff_reactivation', true), '') = 'on'
              AND session_user NOT IN ('authenticator', 'feedback_writer')
              AND current_user NOT IN ('anon', 'authenticated', 'feedback_writer', 'authenticator', 'service_role')) THEN
        RAISE EXCEPTION 'deactivated staff cannot be reactivated through the application'
          USING ERRCODE = '42501';
      END IF;
    ELSIF NOT ((OLD.status = 'pending' AND NEW.status IN ('active', 'deactivated'))
               OR (OLD.status = 'active' AND NEW.status = 'deactivated')) THEN
      RAISE EXCEPTION 'invalid staff status change % -> %', OLD.status, NEW.status
        USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role
     AND NOT (NEW.status = 'active' AND OLD.status IN ('active', 'pending')) THEN
    RAISE EXCEPTION 'role can change only for an active (or activating) staff member'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.tg_staff_no_delete() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'staff profiles are never deleted; deactivate instead' USING ERRCODE = '42501';
END $$;

-- Relative counter update; never a recount (v3 section 9.3).
CREATE FUNCTION public.tg_admin_counter() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_delta integer;
BEGIN
  v_delta := (NEW.role = 'administrator' AND NEW.status = 'active')::int
           - CASE WHEN TG_OP = 'UPDATE'
                  THEN (OLD.role = 'administrator' AND OLD.status = 'active')::int
                  ELSE 0 END;
  IF v_delta <> 0 THEN
    UPDATE public.staff_invariants SET active_admins = active_admins + v_delta WHERE id = 1;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.tg_invariants_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'staff_invariants row cannot be deleted' USING ERRCODE = '42501';
  END IF;
  IF OLD.bootstrapped AND NOT NEW.bootstrapped THEN
    RAISE EXCEPTION 'bootstrapped cannot return to false' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- New auth user -> pending staff profile with no access.
CREATE FUNCTION public.tg_auth_user_created() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.staff_profiles (id, full_name)
  VALUES (NEW.id,
          left(coalesce(nullif(NEW.raw_user_meta_data ->> 'full_name', ''),
                        nullif(split_part(NEW.email, '@', 1), ''),
                        'New staff member'), 100));
  RETURN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- Versioned content (v3 sections 3.5 and 4)
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.tg_version_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'only draft versions can be deleted' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.section <> OLD.section THEN
    RAISE EXCEPTION 'version section cannot change' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> OLD.status THEN
    IF NOT ((OLD.status = 'draft'     AND NEW.status = 'verified'  AND OLD.section <> 'menu')
         OR (OLD.status = 'verified'  AND NEW.status = 'draft')
         OR (OLD.status = 'draft'     AND NEW.status = 'published' AND OLD.section = 'menu')
         OR (OLD.status = 'verified'  AND NEW.status = 'published')
         OR (OLD.status = 'published' AND NEW.status = 'archived')) THEN
      RAISE EXCEPTION 'invalid version transition % -> % for %', OLD.status, NEW.status, OLD.section
        USING ERRCODE = '42501';
    END IF;
  ELSIF OLD.status <> 'draft'
        AND (NEW.label IS DISTINCT FROM OLD.label
             OR NEW.based_on_version_id IS DISTINCT FROM OLD.based_on_version_id) THEN
    RAISE EXCEPTION 'non-draft versions are read-only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- Entries may change only while their version is a draft of the matching section.
-- SECURITY DEFINER because FOR SHARE needs privileges clients do not have.
CREATE FUNCTION public.tg_entry_draft_only() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_version uuid;
  v_section public.content_section;
  v_status  public.version_status;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.version_id <> OLD.version_id THEN
    RAISE EXCEPTION 'entry version cannot change' USING ERRCODE = '42501';
  END IF;
  v_version := CASE WHEN TG_OP = 'DELETE' THEN OLD.version_id ELSE NEW.version_id END;
  SELECT section, status INTO v_section, v_status
  FROM public.content_versions WHERE id = v_version FOR SHARE;
  IF NOT FOUND THEN
    -- Parent already removed in this statement: a cascaded draft discard
    -- (non-draft versions cannot be deleted). Allow.
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'version % not found', v_version USING ERRCODE = '23503';
  END IF;
  IF v_section::text <> TG_ARGV[0] THEN
    RAISE EXCEPTION 'entry table does not match version section %', v_section USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'draft' THEN
    RAISE EXCEPTION 'entries of a % version are read-only', v_status USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

-- ---------------------------------------------------------------------------
-- Feedback (v3 section 9.2)
-- ---------------------------------------------------------------------------
-- PROVISIONAL (A-11): 30 submissions per minute site-wide.
CREATE FUNCTION public.tg_feedback_insert_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.status := 'new';
  NEW.internal_note := NULL;
  NEW.handled_by := NULL;
  NEW.updated_by := NULL;
  IF (SELECT count(*) FROM public.feedback_submissions
      WHERE created_at > now() - interval '60 seconds') >= 30 THEN
    RAISE EXCEPTION 'site-wide feedback limit reached' USING ERRCODE = 'P0001', HINT = 'rate_limited_global';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.tg_feedback_review_stamp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (NEW.status, NEW.internal_note) IS DISTINCT FROM (OLD.status, OLD.internal_note) THEN
    NEW.handled_by := public.app_actor_id();
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.tg_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_changed text[];
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;
  IF TG_OP = 'UPDATE' THEN
    SELECT array_agg(k ORDER BY k) INTO v_changed
    FROM jsonb_object_keys(v_new) AS k
    WHERE v_new -> k IS DISTINCT FROM v_old -> k
      AND k NOT IN ('updated_at', 'updated_by');
    IF v_changed IS NULL THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO public.audit_log
    (table_name, record_key, action, actor_id, actor_role, changed_columns, old_values, new_values)
  VALUES
    (TG_TABLE_NAME, coalesce(v_new ->> 'id', v_old ->> 'id'), lower(TG_OP)::public.audit_action,
     public.app_actor_id(), public.app_actor_role(), v_changed, v_old, v_new);
  RETURN NULL;
END $$;

-- Feedback review audit: records who changed what, never message, name, contact or note text.
CREATE FUNCTION public.tg_audit_feedback() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_changed text[] := ARRAY[]::text[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN v_changed := array_append(v_changed, 'status'); END IF;
    IF NEW.internal_note IS DISTINCT FROM OLD.internal_note THEN v_changed := array_append(v_changed, 'internal_note'); END IF;
    IF cardinality(v_changed) = 0 THEN RETURN NULL; END IF;
    INSERT INTO public.audit_log
      (table_name, record_key, action, actor_id, actor_role, changed_columns, old_values, new_values)
    VALUES
      (TG_TABLE_NAME, OLD.id::text, 'update', public.app_actor_id(), public.app_actor_role(), v_changed,
       jsonb_build_object('status', OLD.status),
       jsonb_build_object('status', NEW.status, 'handled_by', NEW.handled_by));
  ELSE
    INSERT INTO public.audit_log
      (table_name, record_key, action, actor_id, actor_role, changed_columns, old_values, new_values)
    VALUES
      (TG_TABLE_NAME, OLD.id::text, 'delete', public.app_actor_id(), public.app_actor_role(), NULL,
       jsonb_build_object('status', OLD.status), NULL);
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.tg_audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only' USING ERRCODE = '42501';
END $$;

-- ---------------------------------------------------------------------------
-- Trigger wiring
-- ---------------------------------------------------------------------------
CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b11_created BEFORE INSERT OR UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_created_by();
CREATE TRIGGER b25_privileged_fields BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_staff_privileged_fields();
CREATE TRIGGER b26_transition BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_staff_transition();
CREATE TRIGGER b30_no_delete BEFORE DELETE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_staff_no_delete();
CREATE TRIGGER a20_admin_counter AFTER INSERT OR UPDATE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_admin_counter();
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.staff_profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.staff_invariants
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_basic();
CREATE TRIGGER b20_guard BEFORE UPDATE OR DELETE ON public.staff_invariants
  FOR EACH ROW EXECUTE FUNCTION public.tg_invariants_guard();

CREATE TRIGGER a10_create_staff_profile AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.tg_auth_user_created();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.meal_periods
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_basic();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.content_versions
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b11_created BEFORE INSERT OR UPDATE ON public.content_versions
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_created_by();
CREATE TRIGGER b20_transition BEFORE UPDATE OR DELETE ON public.content_versions
  FOR EACH ROW EXECUTE FUNCTION public.tg_version_transition();
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.content_versions
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.menu_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b20_draft_only BEFORE INSERT OR UPDATE OR DELETE ON public.menu_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_entry_draft_only('menu');

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.offering_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b20_draft_only BEFORE INSERT OR UPDATE OR DELETE ON public.offering_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_entry_draft_only('offerings');
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.offering_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.contact_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b20_draft_only BEFORE INSERT OR UPDATE OR DELETE ON public.contact_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_entry_draft_only('contacts');
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.contact_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b11_created BEFORE INSERT OR UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_created_by();
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.feedback_submissions
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b20_insert_guard BEFORE INSERT ON public.feedback_submissions
  FOR EACH ROW EXECUTE FUNCTION public.tg_feedback_insert_guard();
CREATE TRIGGER b21_review_stamp BEFORE UPDATE ON public.feedback_submissions
  FOR EACH ROW EXECUTE FUNCTION public.tg_feedback_review_stamp();
CREATE TRIGGER a90_audit AFTER UPDATE OR DELETE ON public.feedback_submissions
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit_feedback();

CREATE TRIGGER b10_append_only BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit_log_append_only();
-- Row triggers do not fire on TRUNCATE; block it separately (accidental-loss guard only;
-- a database owner can still disable triggers, so this is not tamper-proofing).
CREATE TRIGGER b11_no_truncate BEFORE TRUNCATE ON public.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.tg_audit_log_append_only();
