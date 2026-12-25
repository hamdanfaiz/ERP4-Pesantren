-- Assigned counselors may choose whether a counseling note is restricted to
-- its recording counselor or visible to other counselors assigned to the student.
-- Existing rows stay restricted; student/guardian access is intentionally unchanged.
BEGIN;

ALTER TABLE public.boarding_counseling_sessions
  ADD COLUMN case_visibility TEXT NOT NULL DEFAULT 'restricted'
    CHECK (case_visibility IN ('restricted', 'assigned_counselors'));

COMMENT ON COLUMN public.boarding_counseling_sessions.case_visibility IS
  'restricted: recording counselor plus tenant Admin/SuperAdmin; assigned_counselors: any Ustadz with an active boarding assignment to the student plus tenant Admin/SuperAdmin. This never grants student or guardian access.';

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_sessions_with_scope(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT
)
RETURNS TABLE (
  session_id UUID,
  student_id UUID,
  student_name TEXT,
  counselor_user_id UUID,
  counselor_name TEXT,
  session_on DATE,
  topic_code TEXT,
  note_ciphertext TEXT,
  follow_up_on DATE,
  created_at TIMESTAMPTZ,
  case_visibility TEXT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_session_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Permintaan catatan konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)) INTO v_role
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca catatan konseling pada tenant ini' USING ERRCODE = '42501';
  END IF;

  FOR v_session_id IN
    SELECT c.id
    FROM public.boarding_counseling_sessions c
    WHERE c.tenant_id = p_tenant_id
      AND (
        v_role IN ('admin', 'super_admin')
        OR (
          v_role = 'ustadz'
          AND public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, c.student_id)
          AND (c.case_visibility = 'assigned_counselors' OR c.counselor_user_id = p_actor_user_id)
        )
      )
  LOOP
    INSERT INTO public.boarding_counseling_events (
      tenant_id, session_id, actor_user_id, client_request_id, event_type
    ) VALUES (p_tenant_id, v_session_id, p_actor_user_id, gen_random_uuid(), 'session_read');
  END LOOP;

  RETURN QUERY
  SELECT c.id, c.student_id, s.name::TEXT, c.counselor_user_id, p.display_name::TEXT,
    c.session_on, c.topic_code, c.note_ciphertext, c.follow_up_on, c.created_at, c.case_visibility
  FROM public.boarding_counseling_sessions c
  JOIN public.students s ON s.tenant_id = c.tenant_id AND s.id = c.student_id
  JOIN public.profiles p ON p.tenant_id = c.tenant_id AND p.user_id = c.counselor_user_id
  WHERE c.tenant_id = p_tenant_id
    AND (
      v_role IN ('admin', 'super_admin')
      OR (
        v_role = 'ustadz'
        AND public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, c.student_id)
        AND (c.case_visibility = 'assigned_counselors' OR c.counselor_user_id = p_actor_user_id)
      )
    )
  ORDER BY c.session_on DESC, c.created_at DESC, c.id DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_session_with_scope(
  p_tenant_id UUID,
  p_student_id UUID,
  p_session_on DATE,
  p_topic_code TEXT,
  p_note_ciphertext TEXT,
  p_follow_up_on DATE,
  p_payload_fingerprint TEXT,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_client_request_id UUID,
  p_case_visibility TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_existing public.boarding_counseling_sessions%ROWTYPE;
  v_session_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_student_id IS NULL OR p_actor_user_id IS NULL
    OR p_session_on IS NULL OR p_client_request_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz')
    OR p_topic_code IS NULL
    OR p_topic_code NOT IN ('academic', 'adaptation', 'social', 'behavior', 'family', 'wellbeing', 'other')
    OR p_note_ciphertext IS NULL OR p_note_ciphertext !~ '^v1:[0-9a-f]+$'
    OR length(p_note_ciphertext) NOT BETWEEN 61 AND 10059
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$'
    OR p_case_visibility IS NULL OR p_case_visibility NOT IN ('restricted', 'assigned_counselors')
    OR (p_follow_up_on IS NOT NULL AND p_follow_up_on < p_session_on) THEN
    RAISE EXCEPTION 'Data sesi konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)) INTO v_role
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat mencatat sesi konseling pada tenant ini' USING ERRCODE = '42501';
  END IF;
  IF v_role <> 'ustadz' AND p_case_visibility <> 'restricted' THEN
    RAISE EXCEPTION 'Hanya konselor yang ditugaskan dapat membuka cakupan catatan untuk konselor lain' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.students
    WHERE tenant_id = p_tenant_id AND id = p_student_id AND lower(COALESCE(status, '')) <> 'archived'
  ) THEN
    RAISE EXCEPTION 'Santri tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002';
  END IF;
  IF v_role = 'ustadz'
    AND NOT public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, p_student_id) THEN
    RAISE EXCEPTION 'Santri berada di luar penugasan petugas' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-create:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing
  FROM public.boarding_counseling_sessions
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.counselor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.student_id IS DISTINCT FROM p_student_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint
      OR v_existing.case_visibility IS DISTINCT FROM p_case_visibility THEN
      RAISE EXCEPTION 'Kunci permintaan konseling telah digunakan untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true, 'sessionId', v_existing.id);
  END IF;

  INSERT INTO public.boarding_counseling_sessions (
    tenant_id, student_id, counselor_user_id, session_on, topic_code, note_ciphertext,
    follow_up_on, client_request_id, payload_fingerprint, case_visibility
  ) VALUES (
    p_tenant_id, p_student_id, p_actor_user_id, p_session_on, p_topic_code, p_note_ciphertext,
    p_follow_up_on, p_client_request_id, p_payload_fingerprint, p_case_visibility
  ) RETURNING id INTO v_session_id;

  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type
  ) VALUES (p_tenant_id, v_session_id, p_actor_user_id, p_client_request_id, 'session_recorded');

  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'sessionId', v_session_id);
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_sessions_with_scope(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_boarding_counseling_session_with_scope(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_sessions_with_scope(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_session_with_scope(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID, TEXT)
  TO service_role;

COMMIT;
