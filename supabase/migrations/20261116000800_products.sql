-- Janan Luwum Dining Hall: migration 8 — Snacks & Drinks products (decision A-30).
-- * Products are a versioned section like meal plans: an Administrator edits a draft
--   catalogue, verifies it (prices, C-13) and publishes it; publication swaps the whole
--   catalogue atomically, so visitors never see a half-edited price list.
-- * Each product: category (Snacks, Drinks or Ice cream), name, price in UGX and a photo.
-- * Administrators only. Photos go to the existing public bucket under products/.
-- Requires migration 7.

CREATE TYPE public.product_category AS ENUM ('snacks', 'drinks', 'ice_cream');

CREATE TABLE public.product_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id  uuid NOT NULL REFERENCES public.content_versions (id) ON DELETE CASCADE,
  category    public.product_category NOT NULL,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80 AND name = btrim(name)),
  price_ugx   integer NOT NULL CHECK (price_ugx BETWEEN 1 AND 1000000),
  image_path  text NOT NULL CHECK (image_path ~ '^products/[0-9a-f-]{36}\.webp$'),
  thumb_path  text NOT NULL CHECK (thumb_path ~ '^products/[0-9a-f-]{36}-thumb\.webp$'),
  width       integer NOT NULL CHECK (width BETWEEN 1 AND 4000),
  height      integer NOT NULL CHECK (height BETWEEN 1 AND 4000),
  sort_order  smallint NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 999),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT product_name_unique_in_category UNIQUE (version_id, category, name)
);
CREATE INDEX product_entries_version ON public.product_entries (version_id, category, sort_order);

-- Same metadata, draft-only and audit rules as the other versioned entries.
CREATE TRIGGER b10_meta BEFORE INSERT OR UPDATE ON public.product_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_meta_updated_by();
CREATE TRIGGER b20_draft_only BEFORE INSERT OR UPDATE OR DELETE ON public.product_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_entry_draft_only('products');
CREATE TRIGGER a90_audit AFTER INSERT OR UPDATE OR DELETE ON public.product_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- New drafts copy the source version's entries, now including products.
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
    ELSIF p_section = 'products' THEN
      INSERT INTO public.product_entries (version_id, category, name, price_ugx, image_path, thumb_path,
                                          width, height, sort_order)
      SELECT v_new, category, name, price_ugx, image_path, thumb_path, width, height, sort_order
      FROM public.product_entries WHERE version_id = v_source;
    ELSE
      INSERT INTO public.contact_entries (version_id, kind, meal_period, label, value, account_name,
                                          bank_name, show_publicly, sort_order)
      SELECT v_new, kind, meal_period, label, value, account_name, bank_name, show_publicly, sort_order
      FROM public.contact_entries WHERE version_id = v_source;
    END IF;
  END IF;
  RETURN v_new;
END $$;

-- Privileges and row-level security (mirror of offering_entries).
REVOKE ALL ON public.product_entries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (id, version_id, category, name, price_ugx, image_path, thumb_path, width, height, sort_order)
  ON public.product_entries TO anon;
GRANT SELECT ON public.product_entries TO authenticated;
GRANT INSERT (version_id, category, name, price_ugx, image_path, thumb_path, width, height, sort_order)
  ON public.product_entries TO authenticated;
GRANT UPDATE (category, name, price_ugx, image_path, thumb_path, width, height, sort_order)
  ON public.product_entries TO authenticated;
GRANT DELETE ON public.product_entries TO authenticated;

ALTER TABLE public.product_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY pe_public_read ON public.product_entries FOR SELECT TO anon
  USING (EXISTS (SELECT 1 FROM public.content_versions v WHERE v.id = version_id AND v.status = 'published'));
CREATE POLICY pe_staff_read ON public.product_entries FOR SELECT TO authenticated
  USING (public.current_staff_role() IS NOT NULL);
CREATE POLICY pe_admin_insert ON public.product_entries FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY pe_admin_update ON public.product_entries FOR UPDATE TO authenticated
  USING (public.current_staff_role() = 'administrator')
  WITH CHECK (public.current_staff_role() = 'administrator');
CREATE POLICY pe_admin_delete ON public.product_entries FOR DELETE TO authenticated
  USING (public.current_staff_role() = 'administrator');

-- Storage: Administrators may now also upload into products/.
DROP POLICY menu_photos_admin_upload ON storage.objects;
CREATE POLICY menu_photos_admin_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'menu-photos'
              AND public.is_active_administrator()
              AND (name LIKE 'meals/%' OR name LIKE 'gallery/%' OR name LIKE 'products/%'));
