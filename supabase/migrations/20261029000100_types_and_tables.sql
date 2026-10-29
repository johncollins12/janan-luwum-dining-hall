-- Janan Luwum Dining Hall: migration 1 of 4 — types and tables.
-- Design reference: Architecture review v3, sections 3 and 9.
-- DRAFT FOR REVIEW. Approved only for disposable-database testing (A-1, conditional).

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
CREATE TYPE public.staff_role AS ENUM ('administrator', 'content_editor', 'feedback_reviewer');
CREATE TYPE public.staff_status AS ENUM ('pending', 'active', 'deactivated');
CREATE TYPE public.content_section AS ENUM ('menu', 'offerings', 'contacts');
CREATE TYPE public.version_status AS ENUM ('draft', 'verified', 'published', 'archived');
CREATE TYPE public.offering_kind AS ENUM ('semester_plan', 'walk_in', 'snacks', 'takeaway');
CREATE TYPE public.price_basis AS ENUM ('per_semester', 'per_meal');
CREATE TYPE public.contact_kind AS ENUM
  ('phone', 'whatsapp', 'email', 'location', 'opening_hours', 'service_hours', 'bank_account');
CREATE TYPE public.announcement_status AS ENUM ('draft', 'published', 'archived');
-- PROVISIONAL (O-8): category list awaits management confirmation.
CREATE TYPE public.feedback_category AS ENUM
  ('food', 'service', 'cleanliness', 'prices', 'menu_suggestion', 'other');
CREATE TYPE public.customer_group AS ENUM
  ('resident_student', 'non_resident_student', 'staff', 'visitor');
CREATE TYPE public.feedback_status AS ENUM ('new', 'in_review', 'resolved', 'archived');
CREATE TYPE public.audit_action AS ENUM ('insert', 'update', 'delete');

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------
CREATE TABLE public.staff_profiles (
  id             uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE RESTRICT,
  full_name      text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 100),
  role           public.staff_role   NOT NULL DEFAULT 'content_editor',
  status         public.staff_status NOT NULL DEFAULT 'pending',
  deactivated_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  updated_by     uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_deactivated_at_matches_status
    CHECK ((status = 'deactivated') = (deactivated_at IS NOT NULL))
);

-- Single-row counter that guarantees at least one active Administrator (v3 section 9.3).
CREATE TABLE public.staff_invariants (
  id            smallint PRIMARY KEY CHECK (id = 1),
  active_admins integer  NOT NULL CHECK (active_admins >= 0),
  bootstrapped  boolean  NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT at_least_one_active_admin CHECK (NOT bootstrapped OR active_admins >= 1)
);

-- ---------------------------------------------------------------------------
-- Fixed lookup
-- ---------------------------------------------------------------------------
CREATE TABLE public.meal_periods (
  code         text PRIMARY KEY CHECK (code IN ('breakfast', 'lunch', 'dinner')),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 30),
  sort_order   smallint NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Versioned content (menu, offerings, contacts)
-- ---------------------------------------------------------------------------
CREATE TABLE public.content_versions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section             public.content_section NOT NULL,
  status              public.version_status  NOT NULL DEFAULT 'draft',
  label               text CHECK (label IS NULL OR char_length(label) BETWEEN 1 AND 80),
  based_on_version_id uuid REFERENCES public.content_versions (id) ON DELETE RESTRICT,
  verified_by         uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  verified_at         timestamptz,
  published_by        uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  published_at        timestamptz,
  archived_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  created_by          uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  updated_by          uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT cv_menu_never_verified
    CHECK (NOT (section = 'menu' AND status = 'verified')),
  CONSTRAINT cv_menu_has_no_verification
    CHECK (section <> 'menu' OR (verified_by IS NULL AND verified_at IS NULL)),
  CONSTRAINT cv_draft_unverified
    CHECK (status <> 'draft' OR (verified_by IS NULL AND verified_at IS NULL)),
  CONSTRAINT cv_sensitive_verified_after_draft
    CHECK (section = 'menu' OR status = 'draft'
           OR (verified_by IS NOT NULL AND verified_at IS NOT NULL)),
  CONSTRAINT cv_publication_fields
    CHECK ((status IN ('published', 'archived'))
           = (published_by IS NOT NULL AND published_at IS NOT NULL)),
  CONSTRAINT cv_archive_field
    CHECK ((status = 'archived') = (archived_at IS NOT NULL))
);
CREATE UNIQUE INDEX cv_one_published_per_section
  ON public.content_versions (section) WHERE status = 'published';
CREATE UNIQUE INDEX cv_one_open_draft_per_section
  ON public.content_versions (section) WHERE status IN ('draft', 'verified');

CREATE TABLE public.menu_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id   uuid NOT NULL REFERENCES public.content_versions (id) ON DELETE CASCADE,
  day_of_week  smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),  -- 0 = Sunday
  meal_period  text NOT NULL REFERENCES public.meal_periods (code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  position     smallint NOT NULL CHECK (position >= 1),
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  source_label text CHECK (source_label IS NULL OR char_length(source_label) BETWEEN 1 AND 20),
  note         text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 120),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT menu_entries_slot_unique UNIQUE (version_id, day_of_week, meal_period, position)
    DEFERRABLE INITIALLY IMMEDIATE
);

CREATE TABLE public.offering_entries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id      uuid NOT NULL REFERENCES public.content_versions (id) ON DELETE CASCADE,
  code            text NOT NULL CHECK (code ~ '^[A-Z0-9-]{2,20}$'),
  kind            public.offering_kind NOT NULL,
  dev_label       text NOT NULL CHECK (char_length(dev_label) BETWEEN 1 AND 60),
  public_name     text CHECK (public_name IS NULL OR char_length(public_name) BETWEEN 1 AND 60),
  price_ugx       integer CHECK (price_ugx IS NULL OR price_ugx BETWEEN 0 AND 10000000),
  price_basis     public.price_basis,
  inclusions_text text NOT NULL CHECK (char_length(inclusions_text) BETWEEN 1 AND 200),
  show_publicly   boolean NOT NULL DEFAULT false,
  sort_order      smallint NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT offering_code_unique_in_version UNIQUE (version_id, code),
  CONSTRAINT semester_plan_priced
    CHECK (kind <> 'semester_plan' OR (price_ugx IS NOT NULL AND price_basis = 'per_semester')),
  CONSTRAINT price_has_basis CHECK (price_ugx IS NULL OR price_basis IS NOT NULL),
  CONSTRAINT public_offering_named CHECK (NOT show_publicly OR public_name IS NOT NULL)
);

CREATE TABLE public.contact_entries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id    uuid NOT NULL REFERENCES public.content_versions (id) ON DELETE CASCADE,
  kind          public.contact_kind NOT NULL,
  meal_period   text REFERENCES public.meal_periods (code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  label         text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  value         text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 200),
  account_name  text CHECK (account_name IS NULL OR char_length(account_name) BETWEEN 1 AND 100),
  bank_name     text CHECK (bank_name IS NULL OR char_length(bank_name) BETWEEN 1 AND 60),
  show_publicly boolean NOT NULL DEFAULT false,
  sort_order    smallint NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT bank_account_complete
    CHECK (kind <> 'bank_account' OR (account_name IS NOT NULL AND bank_name IS NOT NULL)),
  CONSTRAINT service_hours_meal_period
    CHECK ((kind = 'service_hours') = (meal_period IS NOT NULL))
);

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------
CREATE TABLE public.announcements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body         text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz,
  status       public.announcement_status NOT NULL DEFAULT 'draft',
  published_by uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  updated_by   uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT announcement_window CHECK (ends_at IS NULL OR ends_at > starts_at),
  CONSTRAINT announcement_publication_fields
    CHECK (status <> 'published' OR (published_by IS NOT NULL AND published_at IS NOT NULL))
);
CREATE INDEX announcements_status_starts ON public.announcements (status, starts_at);

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------
CREATE TABLE public.feedback_submissions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category           public.feedback_category NOT NULL,
  message            text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 2000),
  rating             smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  customer_group     public.customer_group,
  -- name and contact depend on O-5 (anonymous feedback).
  name               text CHECK (name IS NULL OR char_length(name) BETWEEN 1 AND 100),
  contact            text CHECK (contact IS NULL OR char_length(contact) BETWEEN 3 AND 120),
  consent_to_contact boolean NOT NULL DEFAULT false,
  status             public.feedback_status NOT NULL DEFAULT 'new',
  internal_note      text CHECK (internal_note IS NULL OR char_length(internal_note) <= 2000),
  handled_by         uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         uuid REFERENCES public.staff_profiles (id) ON DELETE RESTRICT,
  CONSTRAINT contact_needs_consent CHECK (contact IS NULL OR consent_to_contact)
);
CREATE INDEX feedback_inbox ON public.feedback_submissions (status, created_at DESC);
CREATE INDEX feedback_created ON public.feedback_submissions (created_at);

CREATE TABLE public.feedback_rate_limits (
  client_key   text NOT NULL CHECK (client_key ~ '^[0-9a-f]{64}$'),
  window_start timestamptz NOT NULL,
  hits         integer NOT NULL CHECK (hits >= 1),
  PRIMARY KEY (client_key, window_start)
);

-- ---------------------------------------------------------------------------
-- Audit log (application-level append-only; not tamper-proof)
-- ---------------------------------------------------------------------------
CREATE TABLE public.audit_log (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  table_name      text NOT NULL,
  record_key      text NOT NULL,
  action          public.audit_action NOT NULL,
  actor_id        uuid,  -- no FK: history outlives staff changes
  actor_role      text NOT NULL,
  changed_columns text[],
  old_values      jsonb,
  new_values      jsonb,
  tx_id           bigint NOT NULL DEFAULT txid_current()
);
CREATE INDEX audit_by_record ON public.audit_log (table_name, record_key, occurred_at DESC);
CREATE INDEX audit_by_time ON public.audit_log (occurred_at);
