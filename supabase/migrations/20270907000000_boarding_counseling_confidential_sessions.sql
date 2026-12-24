-- Confidential, tenant-scoped counseling session notes.
-- Notes are encrypted by the trusted application server before they reach Postgres.
BEGIN;

CREATE TABLE public.boarding_counseling_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  counselor_user_id UUID NOT NULL,
  session_on DATE NOT NULL,
  topic_code TEXT NOT NULL CHECK (topic_code IN (
    'academic', 'adaptation', 'social', 'behavior', 'family', 'wellbeing', 'other'
  )),
  note_ciphertext TEXT NOT NULL CHECK (
    note_ciphertext ~ '^v1:[0-9a-f]+$'
    AND length(note_ciphertext) BETWEEN 61 AND 10059
  ),
  follow_up_on DATE,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, counselor_user_id) REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK (follow_up_on IS NULL OR follow_up_on >= session_on)
);

CREATE INDEX boarding_counseling_sessions_student_date_idx
  ON public.boarding_counseling_sessions (tenant_id, student_id, session_on DESC, created_at DESC);
CREATE INDEX boarding_counseling_sessions_counselor_date_idx
  ON public.boarding_counseling_sessions (tenant_id, counselor_user_id, session_on DESC, created_at DESC);

CREATE TABLE public.boarding_counseling_events (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('session_recorded', 'session_read')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, session_id) REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX boarding_counseling_events_session_date_idx
  ON public.boarding_counseling_events (tenant_id, session_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_students(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT
)
RETURNS TABLE (student_id UUID, student_name TEXT)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Permintaan daftar santri konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca daftar santri konseling' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT s.id, s.name::TEXT
  FROM public.students s
  WHERE s.tenant_id = p_tenant_id
    AND lower(COALESCE(s.status, '')) <> 'archived'
    AND (v_role IN ('admin', 'super_admin') OR public.boarding_user_can_access_student(
      p_tenant_id, p_actor_user_id, s.id
    ))
  ORDER BY s.name, s.id;
END;
$$;

ALTER TABLE public.boarding_counseling_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_sessions, public.boarding_counseling_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.boarding_counseling_sessions, public.boarding_counseling_events FROM service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_sessions TO service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_events TO service_role;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_sessions(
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
  created_at TIMESTAMPTZ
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
  SELECT lower(btrim(role)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role) OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca catatan konseling pada tenant ini' USING ERRCODE = '42501';
  END IF;

  -- Record the actor and session IDs only; never copy encrypted note content
  -- into the access ledger. One event is written for each session returned.
  FOR v_session_id IN
    SELECT c.id
    FROM public.boarding_counseling_sessions c
    WHERE c.tenant_id = p_tenant_id
      AND (v_role IN ('admin', 'super_admin') OR (
        c.counselor_user_id = p_actor_user_id
        AND public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, c.student_id)
      ))
  LOOP
    INSERT INTO public.boarding_counseling_events (
      tenant_id, session_id, actor_user_id, client_request_id, event_type
    ) VALUES (p_tenant_id, v_session_id, p_actor_user_id, gen_random_uuid(), 'session_read');
  END LOOP;

  RETURN QUERY
  SELECT c.id, c.student_id, s.name::TEXT, c.counselor_user_id, p.display_name::TEXT,
    c.session_on, c.topic_code, c.note_ciphertext, c.follow_up_on, c.created_at
  FROM public.boarding_counseling_sessions c
  JOIN public.students s ON s.tenant_id = c.tenant_id AND s.id = c.student_id
  JOIN public.profiles p ON p.tenant_id = c.tenant_id AND p.user_id = c.counselor_user_id
  WHERE c.tenant_id = p_tenant_id
    AND (v_role IN ('admin', 'super_admin') OR (
      c.counselor_user_id = p_actor_user_id
      AND public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, c.student_id)
    ))
  ORDER BY c.session_on DESC, c.created_at DESC, c.id DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_session(
  p_tenant_id UUID,
  p_student_id UUID,
  p_session_on DATE,
  p_topic_code TEXT,
  p_note_ciphertext TEXT,
  p_follow_up_on DATE,
  p_payload_fingerprint TEXT,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_client_request_id UUID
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
    OR (p_follow_up_on IS NOT NULL AND p_follow_up_on < p_session_on) THEN
    RAISE EXCEPTION 'Data sesi konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role) OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat mencatat sesi konseling pada tenant ini' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE tenant_id = p_tenant_id AND id = p_student_id
    AND lower(COALESCE(status, '')) <> 'archived') THEN
    RAISE EXCEPTION 'Santri tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002';
  END IF;
  IF v_role = 'ustadz' AND NOT public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, p_student_id) THEN
    RAISE EXCEPTION 'Santri berada di luar penugasan petugas' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-create:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing FROM public.boarding_counseling_sessions
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.counselor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.student_id IS DISTINCT FROM p_student_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Kunci permintaan konseling telah digunakan untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true, 'sessionId', v_existing.id);
  END IF;

  INSERT INTO public.boarding_counseling_sessions (
    tenant_id, student_id, counselor_user_id, session_on, topic_code, note_ciphertext,
    follow_up_on, client_request_id, payload_fingerprint
  ) VALUES (
    p_tenant_id, p_student_id, p_actor_user_id, p_session_on, p_topic_code, p_note_ciphertext,
    p_follow_up_on, p_client_request_id, p_payload_fingerprint
  ) RETURNING id INTO v_session_id;

  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type
  ) VALUES (p_tenant_id, v_session_id, p_actor_user_id, p_client_request_id, 'session_recorded');

  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'sessionId', v_session_id);
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_sessions(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_students(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_boarding_counseling_session(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_sessions(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_students(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_session(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID)
  TO service_role;

COMMENT ON TABLE public.boarding_counseling_sessions IS
  'Confidential counseling notes encrypted by the trusted application server; read access is scoped by tenant and active boarding assignments.';
COMMENT ON TABLE public.boarding_counseling_events IS
  'Append-only audit metadata for confidential counseling sessions; note content is never copied into the audit table.';
COMMENT ON FUNCTION public.list_boarding_counseling_students(UUID, UUID, TEXT) IS
  'Returns only active tenant students visible to the verified counselor role and current boarding assignment.';

COMMIT;
