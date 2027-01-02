-- Admin-only aggregate counselor workload. No student identifiers or case text
-- are returned; counts are scoped to the active tenant and a bounded date range.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_workload(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_from_date DATE,
  p_to_date DATE
)
RETURNS TABLE (
  counselor_user_id UUID,
  counselor_name TEXT,
  counselor_active BOOLEAN,
  individual_sessions BIGINT,
  active_cases BIGINT,
  classical_sessions BIGINT,
  classical_service_hours NUMERIC(10,2),
  group_sessions BIGINT,
  students_handled BIGINT,
  active_referrals BIGINT,
  scheduled_appointments BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_time_zone TEXT;
  v_from_at TIMESTAMPTZ;
  v_until_at TIMESTAMPTZ;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_from_date IS NULL OR p_to_date IS NULL
    OR p_to_date < p_from_date OR p_to_date > p_from_date + 365 THEN
    RAISE EXCEPTION 'Invalid counseling workload range' USING ERRCODE = '22023';
  END IF;

  SELECT lower(btrim(p.role)), p.module_permissions
    INTO v_role, v_permissions
  FROM public.profiles p
  WHERE p.tenant_id = p_tenant_id AND p.user_id = p_actor_user_id AND p.status = 'active';

  IF v_role IS NULL OR v_role <> lower(coalesce(p_expected_role, ''))
    OR v_role NOT IN ('admin', 'super_admin')
    OR coalesce(v_permissions->>'boarding.tab.counseling-workload', 'false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.read-counseling-workload', 'false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-workload', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Counseling workload access denied' USING ERRCODE = '42501';
  END IF;

  SELECT t.time_zone INTO v_time_zone FROM public.tenants t
  WHERE t.id = p_tenant_id AND t.status = 'active';
  IF v_time_zone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names z WHERE z.name = v_time_zone) THEN
    RAISE EXCEPTION 'Counseling workload tenant timezone is unavailable' USING ERRCODE = '42501';
  END IF;
  v_from_at := p_from_date::TIMESTAMP AT TIME ZONE v_time_zone;
  v_until_at := (p_to_date + 1)::TIMESTAMP AT TIME ZONE v_time_zone;

  RETURN QUERY
  WITH counselor_scope AS (
    SELECT p.user_id, p.display_name::TEXT AS display_name, (p.status = 'active') AS is_active
    FROM public.profiles p
    WHERE p.tenant_id = p_tenant_id
      AND lower(btrim(p.role)) = 'ustadz'
      AND (
        coalesce(p.module_permissions->>'boarding.tab.counseling', 'false') = 'true'
        OR EXISTS (SELECT 1 FROM public.boarding_counseling_sessions s
          WHERE s.tenant_id = p_tenant_id AND s.counselor_user_id = p.user_id)
        OR EXISTS (SELECT 1 FROM public.boarding_counseling_case_counselors cc
          WHERE cc.tenant_id = p_tenant_id AND cc.counselor_user_id = p.user_id)
        OR EXISTS (SELECT 1 FROM public.boarding_counseling_service_sessions ss
          WHERE ss.tenant_id = p_tenant_id AND ss.facilitator_user_id = p.user_id)
        OR EXISTS (SELECT 1 FROM public.boarding_counseling_referral_requests rr
          WHERE rr.tenant_id = p_tenant_id AND rr.assigned_counselor_user_id = p.user_id)
        OR EXISTS (SELECT 1 FROM public.boarding_counseling_appointment_requests ar
          WHERE ar.tenant_id = p_tenant_id AND ar.assigned_counselor_user_id = p.user_id)
      )
  ),
  assigned_sessions AS (
    SELECT s.tenant_id, s.id AS session_id, s.counselor_user_id
    FROM public.boarding_counseling_sessions s
    WHERE s.tenant_id = p_tenant_id
    UNION
    SELECT cc.tenant_id, cc.session_id, cc.counselor_user_id
    FROM public.boarding_counseling_case_counselors cc
    WHERE cc.tenant_id = p_tenant_id
  ),
  individual_counts AS (
    SELECT a.counselor_user_id, count(*)::BIGINT AS session_count
    FROM assigned_sessions a
    JOIN public.boarding_counseling_sessions s
      ON s.tenant_id = a.tenant_id AND s.id = a.session_id
    WHERE s.session_on BETWEEN p_from_date AND p_to_date
    GROUP BY a.counselor_user_id
  ),
  case_counts AS (
    SELECT a.counselor_user_id, count(*)::BIGINT AS case_count
    FROM assigned_sessions a
    JOIN public.boarding_counseling_sessions s
      ON s.tenant_id = a.tenant_id AND s.id = a.session_id
    WHERE s.case_status IN ('open', 'in_progress', 'monitoring', 'referred')
    GROUP BY a.counselor_user_id
  ),
  classical_counts AS (
    SELECT ss.facilitator_user_id AS counselor_user_id,
      count(*)::BIGINT AS session_count,
      round(sum(extract(epoch FROM (ss.ends_at - ss.starts_at)) / 3600)::NUMERIC, 2) AS service_hours
    FROM public.boarding_counseling_service_sessions ss
    WHERE ss.tenant_id = p_tenant_id AND ss.status = 'completed' AND ss.service_kind = 'classical'
      AND ss.starts_at >= v_from_at AND ss.starts_at < v_until_at
    GROUP BY ss.facilitator_user_id
  ),
  group_counts AS (
    SELECT ss.facilitator_user_id AS counselor_user_id, count(*)::BIGINT AS session_count
    FROM public.boarding_counseling_service_sessions ss
    WHERE ss.tenant_id = p_tenant_id AND ss.status = 'completed' AND ss.service_kind IN ('group','cross_class')
      AND ss.starts_at >= v_from_at AND ss.starts_at < v_until_at
    GROUP BY ss.facilitator_user_id
  ),
  handled_students AS (
    SELECT a.counselor_user_id, s.student_id
    FROM assigned_sessions a
    JOIN public.boarding_counseling_sessions s
      ON s.tenant_id = a.tenant_id AND s.id = a.session_id
    WHERE s.session_on BETWEEN p_from_date AND p_to_date
    UNION
    SELECT ss.facilitator_user_id AS counselor_user_id, attendance.student_id
    FROM public.boarding_counseling_service_sessions ss
    JOIN public.boarding_counseling_service_attendance attendance
      ON attendance.tenant_id = ss.tenant_id AND attendance.service_session_id = ss.id
    WHERE ss.tenant_id = p_tenant_id AND ss.status = 'completed'
      AND attendance.status IN ('present','late')
      AND ss.starts_at >= v_from_at AND ss.starts_at < v_until_at
  ),
  handled_counts AS (
    SELECT hs.counselor_user_id, count(DISTINCT hs.student_id)::BIGINT AS student_count
    FROM handled_students hs
    GROUP BY hs.counselor_user_id
  ),
  referral_counts AS (
    SELECT rr.assigned_counselor_user_id AS counselor_user_id, count(*)::BIGINT AS referral_count
    FROM public.boarding_counseling_referral_requests rr
    WHERE rr.tenant_id = p_tenant_id AND rr.assigned_counselor_user_id IS NOT NULL
      AND rr.status IN ('assigned', 'accepted', 'in_progress', 'monitoring', 'referred_external')
    GROUP BY rr.assigned_counselor_user_id
  ),
  appointment_counts AS (
    SELECT ar.assigned_counselor_user_id AS counselor_user_id, count(*)::BIGINT AS appointment_count
    FROM public.boarding_counseling_appointment_requests ar
    WHERE ar.tenant_id = p_tenant_id AND ar.status = 'accepted'
      AND ar.assigned_counselor_user_id IS NOT NULL AND ar.scheduled_start_at >= v_from_at AND ar.scheduled_start_at < v_until_at
    GROUP BY ar.assigned_counselor_user_id
  )
  SELECT c.user_id, c.display_name, c.is_active,
    coalesce(i.session_count, 0), coalesce(cs.case_count, 0),
    coalesce(cl.session_count, 0), coalesce(cl.service_hours, 0),
    coalesce(g.session_count, 0), coalesce(h.student_count, 0),
    coalesce(r.referral_count, 0), coalesce(a.appointment_count, 0)
  FROM counselor_scope c
  LEFT JOIN individual_counts i ON i.counselor_user_id = c.user_id
  LEFT JOIN case_counts cs ON cs.counselor_user_id = c.user_id
  LEFT JOIN classical_counts cl ON cl.counselor_user_id = c.user_id
  LEFT JOIN group_counts g ON g.counselor_user_id = c.user_id
  LEFT JOIN handled_counts h ON h.counselor_user_id = c.user_id
  LEFT JOIN referral_counts r ON r.counselor_user_id = c.user_id
  LEFT JOIN appointment_counts a ON a.counselor_user_id = c.user_id
  ORDER BY c.display_name, c.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_workload(UUID, UUID, TEXT, DATE, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_workload(UUID, UUID, TEXT, DATE, DATE) TO service_role;

COMMIT;
