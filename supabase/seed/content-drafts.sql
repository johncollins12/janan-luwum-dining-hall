-- DRAFT business content transcribed from the supplied source documents.
-- Creates UNPUBLISHED, UNVERIFIED drafts only. Nothing here reaches the public site until
-- staff review it in the portal and (for offerings and contacts) an Administrator verifies
-- it with management and publishes. Run once, as the migration/owner role:
--   psql "$OWNER_DATABASE_URL" -f supabase/seed/content-drafts.sql
-- Deliberately NOT included: bank account details (C-05, O-4), opening hours (Q-04),
-- public plan names (O-2). Ambiguous menu items carry a "CONFIRM:" note; the portal
-- refuses to publish a menu while any remain.
BEGIN;

WITH v AS (
  INSERT INTO public.content_versions (section, label) VALUES ('menu', 'From supplied menu document')
  RETURNING id
)
INSERT INTO public.menu_entries (version_id, day_of_week, meal_period, position, name, source_label, note)
SELECT v.id, x.day, x.meal, x.pos, x.name, x.label, x.note FROM v, (VALUES
  (0, 'breakfast', 1, 'AFRICAN TEA', NULL, NULL),
  (0, 'breakfast', 2, 'BLACK TEA', NULL, 'CONFIRM: source shows "AND" after this item'),
  (0, 'breakfast', 3, 'CHAPATI', NULL, NULL),
  (0, 'breakfast', 4, 'BOGOYA (BANANA)', NULL, NULL),
  (1, 'breakfast', 1, 'AFRICAN TEA', NULL, NULL),
  (1, 'breakfast', 2, 'BLACK TEA', NULL, 'CONFIRM: source shows "AND" after this item'),
  (1, 'breakfast', 3, 'SWEET SCONES', NULL, NULL),
  (1, 'breakfast', 4, 'MANDAZI', NULL, NULL),
  (2, 'breakfast', 1, 'AFRICAN TEA', NULL, NULL),
  (2, 'breakfast', 2, 'BLACK TEA', NULL, NULL),
  (2, 'breakfast', 3, 'BUNS (1PC)', NULL, NULL),
  (2, 'breakfast', 4, 'BOGOYA (BANANA)', NULL, NULL),
  (3, 'breakfast', 1, 'AFRICAN TEA', NULL, NULL),
  (3, 'breakfast', 2, 'BLACK TEA', NULL, NULL),
  (3, 'breakfast', 3, 'MANDAZI', NULL, NULL),
  (3, 'breakfast', 4, 'BUTTERED BREAD', NULL, NULL),
  (4, 'breakfast', 1, 'AFRICAN TEA', NULL, NULL),
  (4, 'breakfast', 2, 'BLACK TEA', NULL, NULL),
  (4, 'breakfast', 3, 'JAM BUNS', NULL, NULL),
  (4, 'breakfast', 4, 'EGG DISH (Omelette or Boiled)', NULL, 'CONFIRM: customer''s choice or kitchen''s?'),
  (5, 'breakfast', 1, 'AFRICAN TEA', NULL, NULL),
  (5, 'breakfast', 2, 'BLACK TEA', NULL, NULL),
  (5, 'breakfast', 3, 'DOUGHNUT (1PC)', NULL, NULL),
  (5, 'breakfast', 4, 'BUNS (1PC)', NULL, NULL),
  (6, 'breakfast', 1, 'AFRICAN TEA', NULL, NULL),
  (6, 'breakfast', 2, 'BLACK TEA', NULL, NULL),
  (6, 'breakfast', 3, 'BREAD ROLL', NULL, NULL),
  (6, 'breakfast', 4, 'CASSAVA CHIPS', NULL, NULL),
  (0, 'lunch', 1, 'G,NUTS SAUCE', 'M/S', NULL),
  (0, 'lunch', 2, 'PEAS STEW', NULL, NULL),
  (0, 'lunch', 3, 'STEAMED MATOOKE', NULL, NULL),
  (0, 'lunch', 4, 'UGALI (BAKED POSHO)', NULL, NULL),
  (0, 'lunch', 5, 'PILAU RICE', NULL, NULL),
  (1, 'lunch', 1, 'BEANS STEW', 'M/S', NULL),
  (1, 'lunch', 2, 'G,NUTS SAUCE', NULL, NULL),
  (1, 'lunch', 3, 'VEGETABLE RICE', NULL, NULL),
  (1, 'lunch', 4, 'UGALI (BAKED POSHO)', NULL, NULL),
  (1, 'lunch', 5, 'GREENS', NULL, NULL),
  (2, 'lunch', 1, 'BEEF STEW', 'M/S', NULL),
  (2, 'lunch', 2, 'SAVOURY BEANS', NULL, NULL),
  (2, 'lunch', 3, 'RISOTTO RICE', NULL, NULL),
  (2, 'lunch', 4, 'UGALI (POSHO BREAD)', NULL, NULL),
  (3, 'lunch', 1, 'G,NUTS SAUCE', 'M/S', NULL),
  (3, 'lunch', 2, 'PEAS STEW', NULL, NULL),
  (3, 'lunch', 3, 'STEAMED MATOOKE', NULL, NULL),
  (3, 'lunch', 4, 'UGALI (BAKED POSHO)', NULL, NULL),
  (3, 'lunch', 5, 'BROWN RICE', NULL, NULL),
  (4, 'lunch', 1, 'SAVOURY BEANS', 'M/S', NULL),
  (4, 'lunch', 2, 'G,NUTS STEW', NULL, NULL),
  (4, 'lunch', 3, 'BROWN RICE', NULL, NULL),
  (4, 'lunch', 4, 'UGALI (BAKED BREAD)', NULL, 'CONFIRM: same dish as UGALI (BAKED POSHO)?'),
  (4, 'lunch', 5, 'FRUITS', NULL, NULL),
  (5, 'lunch', 1, 'MEAT (White)', 'M/S', 'CONFIRM: which white meat?'),
  (5, 'lunch', 2, 'SAVOURY BEANS', NULL, NULL),
  (5, 'lunch', 3, 'VEGETABLE RICE', NULL, NULL),
  (5, 'lunch', 4, 'UGALI (POSHO BREAD)', NULL, NULL),
  (6, 'lunch', 1, 'SAVOURY BEANS', 'M/S', NULL),
  (6, 'lunch', 2, 'G,NUTS SAUCE', NULL, NULL),
  (6, 'lunch', 3, 'BROWN RICE', NULL, NULL),
  (6, 'lunch', 4, 'ROASTED POTATOES', NULL, NULL),
  (6, 'lunch', 5, 'UGALI (BAKED POSHO)', NULL, NULL),
  (0, 'dinner', 1, 'SAVOURY BEANS', 'M/S', NULL),
  (0, 'dinner', 2, 'VEGETABLE STEW', NULL, NULL),
  (0, 'dinner', 3, 'CARROT RICE', NULL, NULL),
  (0, 'dinner', 4, 'UGALI (BAKED POSHO)', NULL, NULL),
  (0, 'dinner', 5, 'FRIED CASSAVA', NULL, NULL),
  (0, 'dinner', 6, 'GREENS', NULL, NULL),
  (1, 'dinner', 1, 'COLESLAW SALAD', NULL, NULL),
  (1, 'dinner', 2, 'SAVOURY BEANS', 'M/S', NULL),
  (1, 'dinner', 3, 'G,NUTS SAUCE', NULL, NULL),
  (1, 'dinner', 4, 'BROWN RICE', NULL, NULL),
  (1, 'dinner', 5, 'UGALI (BAKED POSHO)', NULL, NULL),
  (1, 'dinner', 6, 'ROASTED IRISH POTATOES', NULL, NULL),
  (2, 'dinner', 1, 'BEANS STEW', 'M/S', NULL),
  (2, 'dinner', 2, 'G,NUTS SAUCE', NULL, NULL),
  (2, 'dinner', 3, 'PILAU RICE', NULL, NULL),
  (2, 'dinner', 4, 'SWEET POTATOES', NULL, NULL),
  (2, 'dinner', 5, 'UGALI (POSHO BREAD)', NULL, NULL),
  (2, 'dinner', 6, 'BUTTERED GREENS', NULL, NULL),
  (3, 'dinner', 1, 'COLESLAW SALAD', NULL, NULL),
  (3, 'dinner', 2, 'SAVOURY BEANS', 'M/S', NULL),
  (3, 'dinner', 3, 'G,NUTS SAUCE', NULL, NULL),
  (3, 'dinner', 4, 'VEGETABLE RICE', NULL, NULL),
  (3, 'dinner', 5, 'PARSLEY POTATOES', NULL, NULL),
  (3, 'dinner', 6, 'UGALI (BAKED POSHO)', NULL, NULL),
  (4, 'dinner', 1, 'PEAS STEW', 'M/S', NULL),
  (4, 'dinner', 2, 'VEGETABLE STEW', NULL, NULL),
  (4, 'dinner', 3, 'RISOTTO RICE', NULL, NULL),
  (4, 'dinner', 4, 'SWEET POTATOES', NULL, NULL),
  (4, 'dinner', 5, 'UGALI (BAKED POSHO)', NULL, NULL),
  (4, 'dinner', 6, 'VEGETABLES(CABBAGE)', NULL, NULL),
  (5, 'dinner', 1, 'BEANS STEW', 'M/S', NULL),
  (5, 'dinner', 2, 'G,NUTS SAUCE', NULL, NULL),
  (5, 'dinner', 3, 'BROWN RICE', NULL, NULL),
  (5, 'dinner', 4, 'FRIED MATOOKE FINGERS', NULL, NULL),
  (5, 'dinner', 5, 'GREENS', NULL, NULL),
  (6, 'dinner', 1, 'G,NUTS SAUCE', 'M/S', NULL),
  (6, 'dinner', 2, 'PEAS STEW', NULL, NULL),
  (6, 'dinner', 3, 'CARROTS RICE', NULL, NULL),
  (6, 'dinner', 4, 'UGALI (BAKED POSHO)', NULL, NULL),
  (6, 'dinner', 5, 'GREENS (WHITE ENTULA)', NULL, 'CONFIRM: preferred display name?')
) AS x(day, meal, pos, name, label, note);

WITH v AS (
  INSERT INTO public.content_versions (section, label) VALUES ('offerings', 'From flyer and menu document')
  RETURNING id
)
INSERT INTO public.offering_entries
  (version_id, code, kind, dev_label, public_name, price_ugx, price_basis, inclusions_text, show_publicly, sort_order)
SELECT v.id, x.* FROM v, (VALUES
  ('PLAN-BLD', 'semester_plan'::public.offering_kind, 'Full Access (flyer) / Full meal (document)', NULL, 1300000, 'per_semester'::public.price_basis, 'Breakfast, lunch and dinner', false, 1),
  ('PLAN-LD', 'semester_plan', 'Major Meals (flyer) / Major meal (document)', NULL, 1000000, 'per_semester', 'Lunch and dinner', false, 2),
  ('PLAN-B1', 'semester_plan', 'Mixed Plan (flyer) / Breakfast and One Major meal (document)', NULL, 800000, 'per_semester', 'Breakfast and one major meal (either lunch or dinner)', false, 3),
  ('PLAN-1', 'semester_plan', 'Single Meal Option (flyer) / Single meal (document)', NULL, 600000, 'per_semester', 'Either lunch or dinner', false, 4),
  ('WALK-IN', 'walk_in', 'Walk in (document)', NULL, 5000, 'per_meal', 'Pay per meal', false, 5),
  ('SNACKS', 'snacks', 'Snacks and drinks (flyer and document)', NULL, NULL, NULL, 'Snacks and refreshments as per the day’s menu, at the Janani Luwum Snack Center', false, 6),
  ('TAKEAWAY', 'takeaway', 'Take-away (flyer)', NULL, NULL, NULL, 'Take-away available', false, 7)
) AS x(code, kind, dev_label, public_name, price_ugx, price_basis, inclusions_text, show_publicly, sort_order);

WITH v AS (
  INSERT INTO public.content_versions (section, label) VALUES ('contacts', 'From flyer')
  RETURNING id
)
INSERT INTO public.contact_entries (version_id, kind, label, value, show_publicly, sort_order)
SELECT v.id, x.* FROM v, (VALUES
  ('phone'::public.contact_kind, 'Enquiries and assistance', '0778 474 055', true, 1),
  ('phone', 'Enquiries and assistance', '0741 040 911', true, 2),
  ('phone', 'Enquiries and assistance', '0772 972 517', true, 3),
  ('phone', 'Enquiries and assistance', '0705 025 552', true, 4),
  ('location', 'Location', 'University Main Dining Hall, Uganda Christian University main campus', true, 5)
) AS x(kind, label, value, show_publicly, sort_order);

COMMIT;
