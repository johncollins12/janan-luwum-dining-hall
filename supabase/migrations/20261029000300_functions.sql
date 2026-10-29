-- Janan Luwum Dining Hall: migration 3 of 4 — callable functions.
-- All SECURITY DEFINER functions: empty search_path, explicit role checks first,
-- EXECUTE granted explicitly in migration 4 (never to PUBLIC).

-- ---------------------------------------------------------------------------
-- Staff administration (v3 sections 9.1 and 9.3)
-- ---------------------------------------------------------------------------
-- Locks caller and target rows in ascending id order, then re-checks the caller.
CREATE FUNCTION public._lock_staff_pair(p_target uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_caller uuid := public.app_actor_id();
BEGIN
  IF public.current_staff_role() IS DISTINCT FROM 'administrator' THEN
    RAISE EXCEPTION 'not authorised' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.staff_profiles
  WHERE id IN (v_caller, p_target)
  ORDER BY id
  FOR UPDATE;
  -- New statement, fresh snapshot under READ COMMITTED: caller may have been
  -- deactivated or demoted while we waited for the lock.
  IF NOT EXISTS (SELECT 1 FROM public.staff_profiles
                 WHERE id = v_caller AND role = 'administrator' AND status = 'active') THEN
    RAISE EXCEPTION 'not authorised' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff_profiles WHERE id = p_target) THEN
    RAISE EXCEPTION 'no such staff member' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_caller;
END $$;

CREATE FUNCTION public.activate_staff(p_id uuid, p_role public.staff_role) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._lock_staff_pair(p_id);
  UPDATE public.staff_profiles SET status = 'active', role = p_role
  WHERE id = p_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target is not a pending staff member' USING ERRCODE = 'P0001';
  END IF;
END $$;

CREATE FUNCTION public.set_staff_role(p_id uuid, p_role public.staff_role) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._lock_staff_pair(p_id);
  UPDATE public.staff_profiles SET role = p_role
  WHERE id = p_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target is not an active staff member' USING ERRCODE = 'P0001';
  END IF;
END $$;

CREATE FUNCTION public.deactivate_staff(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._lock_staff_pair(p_id);
  UPDATE public.staff_profiles SET status = 'deactivated', deactivated_at = now()
  WHERE id = p_id AND status IN ('pending', 'active');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target is already deactivated' USING ERRCODE = 'P0001';
  END IF;
END $$;

-- Drift detector (v3 section 9.3). Returns true when the counter matches reality.
CREATE FUNCTION public.check_staff_invariants() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (SELECT active_admins FROM public.staff_invariants WHERE id = 1)
       = (SELECT count(*) FROM public.staff_profiles
          WHERE role = 'administrator' AND status = 'active')
$$;

-- ---------------------------------------------------------------------------
-- Content versions (v3 section 4)
-- ---------------------------------------------------------------------------
CREATE FUNCTION public._require_section_role(p_section public.content_section, p_for_publish boolean)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_role public.staff_role := public.current_staff_role();
BEGIN
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'not authorised' USING ERRCODE = '42501';
  END IF;
  IF p_section = 'menu' THEN
    IF v_role NOT IN ('administrator', 'content_editor') THEN
      RAISE EXCEPTION 'not authorised for menu' USING ERRCODE = '42501';
    END IF;
  ELSIF v_role <> 'administrator' THEN
    RAISE EXCEPTION 'only an administrator may manage %', p_section USING ERRCODE = '42501';
  END IF;
END $$;

-- New draft copied from the published version, or from a given published/archived
-- version of the same section (restore). An empty draft if nothing is published yet.
CREATE FUNCTION public.create_draft(p_section public.content_section, p_source uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_source uuid;
  v_new uuid;
BEGIN
  PERFORM public._require_section_role(p_section, false);
  IF p_source IS NULL THEN
    SELECT id INTO v_source FROM public.content_versions
    WHERE section = p_section AND status = 'published';
  ELSE
    SELECT id INTO v_source FROM public.content_versions
    WHERE id = p_source AND section = p_section AND status IN ('published', 'archived');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'source must be a published or archived % version', p_section USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.content_versions (section, based_on_version_id)
  VALUES (p_section, v_source) RETURNING id INTO v_new;

  IF v_source IS NOT NULL THEN
    IF p_section = 'menu' THEN
      INSERT INTO public.menu_entries (version_id, day_of_week, meal_period, position, name, source_label, note)
      SELECT v_new, day_of_week, meal_period, position, name, source_label, note
      FROM public.menu_entries WHERE version_id = v_source;
    ELSIF p_section = 'offerings' THEN
      INSERT INTO public.offering_entries (version_id, code, kind, dev_label, public_name, price_ugx,
                                           price_basis, inclusions_text, show_publicly, sort_order)
      SELECT v_new, code, kind, dev_label, public_name, price_ugx, price_basis, inclusions_text,
             show_publicly, sort_order
      FROM public.offering_entries WHERE version_id = v_source;
    ELSE
      INSERT INTO public.contact_entries (version_id, kind, meal_period, label, value, account_name,
                                          bank_name, show_publicly, sort_order)
      SELECT v_new, kind, meal_period, label, value, account_name, bank_name, show_publicly, sort_order
      FROM public.contact_entries WHERE version_id = v_source;
    END IF;
  END IF;
  RETURN v_new;
END $$;

CREATE FUNCTION public.discard_draft(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_section public.content_section;
BEGIN
  SELECT section INTO v_section FROM public.content_versions WHERE id = p_id AND status = 'draft' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a draft version' USING ERRCODE = 'P0001';
  END IF;
  PERFORM public._require_section_role(v_section, false);
  DELETE FROM public.content_versions WHERE id = p_id;
END $$;

CREATE FUNCTION public.verify_version(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_section public.content_section;
BEGIN
  IF public.current_staff_role() IS DISTINCT FROM 'administrator' THEN
    RAISE EXCEPTION 'only an administrator may verify' USING ERRCODE = '42501';
  END IF;
  SELECT section INTO v_section FROM public.content_versions
  WHERE id = p_id AND status = 'draft' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a draft version' USING ERRCODE = 'P0001';
  END IF;
  IF v_section = 'menu' THEN
    RAISE EXCEPTION 'menu versions are not verified' USING ERRCODE = 'P0001';
  END IF;
  -- A-6 (second verifier) is open and deliberately not enforced here.
  UPDATE public.content_versions
  SET status = 'verified', verified_by = public.app_actor_id(), verified_at = now()
  WHERE id = p_id;
END $$;

CREATE FUNCTION public.reopen_version(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.current_staff_role() IS DISTINCT FROM 'administrator' THEN
    RAISE EXCEPTION 'only an administrator may reopen' USING ERRCODE = '42501';
  END IF;
  UPDATE public.content_versions
  SET status = 'draft', verified_by = NULL, verified_at = NULL
  WHERE id = p_id AND status = 'verified';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a verified version' USING ERRCODE = 'P0001';
  END IF;
END $$;

CREATE FUNCTION public.publish_version(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_section public.content_section;
  v_status  public.version_status;
BEGIN
  SELECT section INTO v_section FROM public.content_versions WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such version' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public._require_section_role(v_section, true);

  -- 1. Serialise publishes per section.
  PERFORM pg_advisory_xact_lock(7301, array_position(enum_range(NULL::public.content_section), v_section));
  -- 2. Lock and re-check the target.
  SELECT status INTO v_status FROM public.content_versions WHERE id = p_id FOR UPDATE;
  IF (v_section = 'menu' AND v_status <> 'draft')
     OR (v_section <> 'menu' AND v_status <> 'verified') THEN
    RAISE EXCEPTION 'version is % and cannot be published', v_status USING ERRCODE = 'P0001';
  END IF;
  -- 3. Validate.
  IF v_section = 'menu' THEN
    IF NOT EXISTS (SELECT 1 FROM public.menu_entries WHERE version_id = p_id) THEN
      RAISE EXCEPTION 'menu version has no entries' USING ERRCODE = 'P0001';
    END IF;
    IF public.cfg_menu_requires_all_slots()
       AND (SELECT count(DISTINCT (day_of_week, meal_period)) FROM public.menu_entries
            WHERE version_id = p_id) < 21 THEN
      RAISE EXCEPTION 'menu version does not cover all 21 meal slots' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  -- 4. Archive the current published version, then 5. publish the target.
  UPDATE public.content_versions SET status = 'archived', archived_at = now()
  WHERE section = v_section AND status = 'published';
  UPDATE public.content_versions
  SET status = 'published', published_by = public.app_actor_id(), published_at = now()
  WHERE id = p_id;
END $$;

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.publish_announcement(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.current_staff_role() NOT IN ('administrator', 'content_editor')
     OR public.current_staff_role() IS NULL THEN
    RAISE EXCEPTION 'not authorised' USING ERRCODE = '42501';
  END IF;
  UPDATE public.announcements
  SET status = 'published', published_by = public.app_actor_id(), published_at = now()
  WHERE id = p_id AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a draft announcement' USING ERRCODE = 'P0001';
  END IF;
END $$;

CREATE FUNCTION public.archive_announcement(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.current_staff_role() NOT IN ('administrator', 'content_editor')
     OR public.current_staff_role() IS NULL THEN
    RAISE EXCEPTION 'not authorised' USING ERRCODE = '42501';
  END IF;
  UPDATE public.announcements SET status = 'archived'
  WHERE id = p_id AND status IN ('draft', 'published');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'announcement already archived' USING ERRCODE = 'P0001';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Public feedback (v3 section 9.2). SECURITY INVOKER: the caller's own grants
-- (feedback_writer's) are the boundary.
-- PROVISIONAL (A-11): 10 submissions per client key per 10-minute window.
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.submit_feedback(
  p_client_key     text,
  p_category       public.feedback_category,
  p_message        text,
  p_rating         smallint,
  p_customer_group public.customer_group,
  p_name           text,
  p_contact        text,
  p_consent        boolean
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_window timestamptz := date_bin('10 minutes', now(), timestamptz '2000-01-01 00:00:00+00');
  v_hits integer;
BEGIN
  IF p_client_key IS NULL OR p_client_key !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid client key' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.feedback_rate_limits WHERE window_start < now() - interval '1 day';
  INSERT INTO public.feedback_rate_limits AS r (client_key, window_start, hits)
  VALUES (p_client_key, v_window, 1)
  ON CONFLICT (client_key, window_start) DO UPDATE SET hits = r.hits + 1
  RETURNING r.hits INTO v_hits;
  IF v_hits > 10 THEN
    RAISE EXCEPTION 'client feedback limit reached' USING ERRCODE = 'P0001', HINT = 'rate_limited_client';
  END IF;
  INSERT INTO public.feedback_submissions
    (category, message, rating, customer_group, name, contact, consent_to_contact)
  VALUES
    (p_category, p_message, p_rating, p_customer_group, p_name, p_contact, coalesce(p_consent, false));
END $$;
