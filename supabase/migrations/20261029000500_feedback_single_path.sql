-- Janan Luwum Dining Hall: migration 5 — decision A-13 (finding F-2).
-- Before: submit_feedback was SECURITY INVOKER, so feedback_writer also needed INSERT on
-- feedback_submissions and could insert directly, skipping the per-client rate limit.
-- After: submit_feedback is SECURITY DEFINER with a fixed body; feedback_writer holds
-- only EXECUTE on it and no table privileges at all.

DROP FUNCTION public.submit_feedback(text, public.feedback_category, text, smallint,
                                     public.customer_group, text, text, boolean);

-- PROVISIONAL (A-11): 10 submissions per client key per 10-minute window.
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
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  -- Staff fields are not parameters; the insert guard trigger also forces them.
  INSERT INTO public.feedback_submissions
    (category, message, rating, customer_group, name, contact, consent_to_contact)
  VALUES
    (p_category, p_message, p_rating, p_customer_group, nullif(btrim(p_name), ''),
     nullif(btrim(p_contact), ''), coalesce(p_consent, false));
END $$;

REVOKE ALL ON FUNCTION public.submit_feedback(text, public.feedback_category, text, smallint,
  public.customer_group, text, text, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_feedback(text, public.feedback_category, text, smallint,
  public.customer_group, text, text, boolean) TO feedback_writer;

-- feedback_writer keeps no table privileges; its policies are no longer needed.
REVOKE ALL ON public.feedback_submissions FROM feedback_writer;
REVOKE ALL ON public.feedback_rate_limits FROM feedback_writer;
DROP POLICY fb_writer_insert ON public.feedback_submissions;
DROP POLICY rate_limits_writer ON public.feedback_rate_limits;
