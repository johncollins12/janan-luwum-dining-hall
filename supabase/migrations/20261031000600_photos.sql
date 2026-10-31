-- Janan Luwum Dining Hall: migration 6 — meal photos and gallery (decision A-19).
-- * One photo per meal of each day, part of the versioned menu: it goes live when the
--   menu version is published, and is copied into new drafts like the menu items.
-- * A gallery of food photos with its own Publish step.
-- * Administrators only may add, change or remove photos.
-- Files live in the public Storage bucket "menu-photos" under random names; the database
-- rows (protected by RLS) decide what the public site shows.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TYPE public.gallery_status AS ENUM ('draft', 'published', 'archived');

CREATE TABLE public.menu_meal_photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id  uuid NOT NULL REFERENCES public.content_versions (id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  meal_period text NOT NULL REFERENCES public.meal_periods (code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  image_path  text NOT NULL CHECK (image_path ~ '^meals/[0-9a-f-]{36}\.webp$'),
  thumb_path  text NOT NULL CHECK (thumb_path ~ '^meals/[0-9a-f-]{36}-thumb\.webp$'),
  width       integer NOT NULL CHECK (width BETWEEN 1 AND 4000),
  height      integer NOT NULL CHECK (height BETWEEN 1 AND 4000),
  alt_text    text NOT NULL CHECK (char_length(alt_text) BETWEEN 3 AND 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT meal_photo_one_per_slot UNIQUE (version_id, day_of_week, meal_period)
);

CREATE TABLE public.gallery_photos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_path   text NOT NULL CHECK (image_path ~ '^gallery/[0-9a-f-]{36}\.webp$'),
  thumb_path   text NOT NULL CHECK (thumb_path ~ '^gallery/[0-9a-f-]{36}-thumb\.webp$'),
  width        integer NOT NULL CHECK (width BETWEEN 1 AND 4000),
  height       integer NOT NULL CHECK (height BETWEEN 1 AND 4000),
  alt_text     text NOT NULL CHECK (char_length(alt_text) BETWEEN 3 AND 200),
  caption      text CHECK (caption IS NULL OR char_length(caption) BETWEEN 1 AND 120),
  sort_order   smallint NOT NULL DEFAULT 0,
  status       public.gallery_status NOT NULL DEFAULT 'draft',
  published_by uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  updated_by   uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT gallery_publication_fields
    CHECK (status <> 'published' OR (published_by IS NOT NULL AND published_at IS NOT NULL))
);
CREATE INDEX gallery_public_order ON public.gallery_photos (status, sort_order, created_at DESC);

-- ---------------------------------------------------------------------------
-- Triggers (same metadata, draft-only and audit rules as the rest of the schema)
-- ---------------------------------------------------------------------------
CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.menu_meal_photos
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b20_draft_only BEFORE INSERT OR UPDATE OR DELETE ON public.menu_meal_photos
  FOR EACH ROW EXECUTE FUNCTION public.tg_entry_draft_only('menu');
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.menu_meal_photos
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.gallery_photos
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b11_created BEFORE INSERT OR UPDATE ON public.gallery_photos
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_created_by();
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.gallery_photos
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------
-- New drafts now also copy the meal photos of their source version.
CREATE OR REPLACE FUNCTION public.create_draft(p_section public.content_section, p_source uuid DEFAULT NULL)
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
      INSERT INTO public.menu_meal_photos (version_id, day_of_week, meal_period, image_path, thumb_path, width, height, alt_text)
      SELECT v_new, day_of_week, meal_period, image_path, thumb_path, width, height, alt_text
      FROM public.menu_meal_photos WHERE version_id = v_source;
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

CREATE FUNCTION public.publish_gallery_photo(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.current_staff_role() IS DISTINCT FROM 'administrator' THEN
    RAISE EXCEPTION 'only an administrator may publish photos' USING ERRCODE = '42501';
  END IF;
  UPDATE public.gallery_photos
  SET status = 'published', published_by = public.app_actor_id(), published_at = now()
  WHERE id = p_id AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a draft photo' USING ERRCODE = 'P0001';
  END IF;
END $$;

CREATE FUNCTION public.archive_gallery_photo(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.current_staff_role() IS DISTINCT FROM 'administrator' THEN
    RAISE EXCEPTION 'only an administrator may archive photos' USING ERRCODE = '42501';
  END IF;
  UPDATE public.gallery_photos SET status = 'archived'
  WHERE id = p_id AND status IN ('draft', 'published');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'photo already archived' USING ERRCODE = 'P0001';
  END IF;
END $$;

-- Used by the Storage upload policy. Deliberately no session_user check: Storage uploads
-- may reach Postgres through Supabase's storage service rather than PostgREST. EXECUTE is
-- granted to `authenticated` only, so direct logins such as feedback_writer cannot use it.
CREATE FUNCTION public.is_active_administrator() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.staff_profiles
                 WHERE id = auth.uid() AND role = 'administrator' AND status = 'active')
$$;

-- ---------------------------------------------------------------------------
-- Privileges and row-level security
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.menu_meal_photos, public.gallery_photos FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.publish_gallery_photo(uuid), public.archive_gallery_photo(uuid),
  public.is_active_administrator() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.publish_gallery_photo(uuid), public.archive_gallery_photo(uuid),
  public.is_active_administrator() TO authenticated;

GRANT SELECT (id, version_id, day_of_week, meal_period, image_path, thumb_path, width, height, alt_text)
  ON public.menu_meal_photos TO anon;
GRANT SELECT ON public.menu_meal_photos TO authenticated;
GRANT INSERT (version_id, day_of_week, meal_period, image_path, thumb_path, width, height, alt_text)
  ON public.menu_meal_photos TO authenticated;
GRANT UPDATE (alt_text) ON public.menu_meal_photos TO authenticated;
GRANT DELETE ON public.menu_meal_photos TO authenticated;

GRANT SELECT (id, image_path, thumb_path, width, height, alt_text, caption, sort_order, status, published_at)
  ON public.gallery_photos TO anon;
GRANT SELECT ON public.gallery_photos TO authenticated;
GRANT INSERT (image_path, thumb_path, width, height, alt_text, caption, sort_order)
  ON public.gallery_photos TO authenticated;
GRANT UPDATE (alt_text, caption, sort_order) ON public.gallery_photos TO authenticated;
GRANT DELETE ON public.gallery_photos TO authenticated;

ALTER TABLE public.menu_meal_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gallery_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY mmp_public_read ON public.menu_meal_photos FOR SELECT TO anon
  USING (EXISTS (SELECT 1 FROM public.content_versions v WHERE v.id = version_id AND v.status = 'published'));
CREATE POLICY mmp_staff_read ON public.menu_meal_photos FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);
CREATE POLICY mmp_admin_insert ON public.menu_meal_photos FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY mmp_admin_update ON public.menu_meal_photos FOR UPDATE TO authenticated
  USING (public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY mmp_admin_delete ON public.menu_meal_photos FOR DELETE TO authenticated
  USING (public.current_staff_role() = 'administrator');

CREATE POLICY gp_public_read ON public.gallery_photos FOR SELECT TO anon
  USING (status = 'published');
CREATE POLICY gp_staff_read ON public.gallery_photos FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);
CREATE POLICY gp_admin_insert ON public.gallery_photos FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY gp_admin_update ON public.gallery_photos FOR UPDATE TO authenticated
  USING (status <> 'archived' AND public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY gp_admin_delete ON public.gallery_photos FOR DELETE TO authenticated
  USING (status = 'draft' AND public.current_staff_role() = 'administrator');

-- ---------------------------------------------------------------------------
-- Storage bucket and upload rule (assumption U-9: the owner role may create these on
-- Supabase, as Supabase's own documentation does). Files are public by URL; uploads are
-- limited to active Administrators and to the two folders the app uses.
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('menu-photos', 'menu-photos', true, 2097152, ARRAY['image/webp'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY menu_photos_admin_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'menu-photos'
              AND public.is_active_administrator()
              AND (name LIKE 'meals/%' OR name LIKE 'gallery/%'));
