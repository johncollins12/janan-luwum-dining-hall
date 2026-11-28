-- Extend the existing versioned catalogue; no rows or permissions are changed.
ALTER TYPE public.product_category ADD VALUE IF NOT EXISTS 'fast_foods';
