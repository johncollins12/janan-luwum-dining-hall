-- Integrity manifest: row count and an order-independent checksum per application table.
-- Run on the source before export and on the target after restore; they must match.
SELECT t.tbl, t.n, t.checksum FROM (
  SELECT 'auth.users' tbl, count(*) n, coalesce(md5(string_agg(md5(u.id::text || coalesce(u.email,'')), '' ORDER BY u.id)), '') checksum FROM auth.users u
  UNION ALL SELECT 'staff_profiles', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.staff_profiles x
  UNION ALL SELECT 'staff_invariants', count(*), coalesce(md5(string_agg(md5(x.active_admins::text || x.bootstrapped::text), '')), '') FROM public.staff_invariants x
  UNION ALL SELECT 'meal_periods', count(*), coalesce(md5(string_agg(md5(x.code || x.display_name), '' ORDER BY x.code)), '') FROM public.meal_periods x
  UNION ALL SELECT 'content_versions', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.content_versions x
  UNION ALL SELECT 'menu_entries', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.menu_entries x
  UNION ALL SELECT 'menu_meal_photos', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.menu_meal_photos x
  UNION ALL SELECT 'product_entries', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.product_entries x
  UNION ALL SELECT 'gallery_photos', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.gallery_photos x
  UNION ALL SELECT 'offering_entries', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.offering_entries x
  UNION ALL SELECT 'contact_entries', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.contact_entries x
  UNION ALL SELECT 'announcements', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.announcements x
  UNION ALL SELECT 'feedback_submissions', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.feedback_submissions x
  UNION ALL SELECT 'audit_log', count(*), coalesce(md5(string_agg(md5(x::text), '' ORDER BY x.id)), '') FROM public.audit_log x
) t ORDER BY t.tbl;
