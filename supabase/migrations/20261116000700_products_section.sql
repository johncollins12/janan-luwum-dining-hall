-- Janan Luwum Dining Hall: migration 7 — products section name (decision A-30).
-- Kept on its own: Postgres cannot use a newly added enum value in the same transaction
-- that adds it, and migration 8 uses it. Run this file, then migration 8.
ALTER TYPE public.content_section ADD VALUE IF NOT EXISTS 'products';
