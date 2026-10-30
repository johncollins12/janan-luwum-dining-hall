-- Monitoring check: returns t when the active-Administrator counter matches reality and at
-- least one Administrator is active. Alert on f.
SELECT public.check_staff_invariants()
   AND (SELECT active_admins FROM public.staff_invariants WHERE id = 1) >= 1 AS healthy;
