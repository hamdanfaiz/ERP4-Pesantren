-- Replace room-wide counselor visibility with explicit, per-case counselor assignments.
-- Room/building assignments do not grant note access and do not limit explicit case selection.
BEGIN;

CREATE TABLE public.boarding_counseling_case_counselors (
  tenant_id UUID NOT NULL,
  session_id UUID NOT NULL,
  counselor_user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  assigned_by_user_id UUID NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_by_user_id UUID,
  revoked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, session_id, counselor_user_id),
  FOREIGN KEY (tenant_id, session_id)
    REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, counselor_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, assigned_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, revoked_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK ((status = 'active' AND revoked_at IS NULL AND revoked_by_user_id IS NULL)
    OR (status = 'revoked' AND revoked_at IS NOT NULL AND revoked_by_user_id IS NOT NULL))
);

CREATE INDEX boarding_counseling_case_counselors_active_idx
  ON public.boarding_counseling_case_counselors (tenant_id, counselor_user_id, session_id)
  WHERE status = 'active';
CREATE TRIGGER boarding_counseling_case_counselors_set_updated_at
  BEFORE UPDATE ON public.boarding_counseling_case_counselors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.boarding_counseling_case_counselors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_case_counselors FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_case_counselors FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.boarding_counseling_case_counselors TO service_role;
-- The trusted RPC may only update the visibility column after the author changes
-- the explicit counselor list. Keep all other session fields immutable.
GRANT UPDATE (case_visibility) ON TABLE public.boarding_counseling_sessions TO service_role;

ALTER TABLE public.boarding_counseling_events
  ADD COLUMN subject_user_id UUID;
ALTER TABLE public.boarding_counseling_events
  ADD CONSTRAINT boarding_counseling_events_subject_profile_fk
    FOREIGN KEY (tenant_id, subject_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT;
ALTER TABLE public.boarding_counseling_events
  DROP CONSTRAINT IF EXISTS boarding_counseling_events_event_type_check;
ALTER TABLE public.boarding_counseling_events
  ADD CONSTRAINT boarding_counseling_events_event_type_check
    CHECK (event_type IN ('session_recorded', 'session_read', 'counselor_assigned', 'counselor_revoked'));
ALTER TABLE public.boarding_counseling_events
  DROP CONSTRAINT IF EXISTS boarding_counseling_events_tenant_id_client_request_id_key;
CREATE UNIQUE INDEX boarding_counseling_events_request_subject_uq
  ON public.boarding_counseling_events (
    tenant_id, client_request_id, event_type,
    COALESCE(subject_user_id, '00000000-0000-0000-0000-000000000000'::UUID)
  );

COMMENT ON TABLE public.boarding_counseling_case_counselors IS
  'Explicit per-session counselor access. Room/building assignments never grant note access; an active case assignment and current counseling-note permission are both required.';
COMMENT ON COLUMN public.boarding_counseling_sessions.case_visibility IS
  'restricted: session author plus tenant Admin/SuperAdmin; assigned_counselors: session author, explicitly selected active Ustadz counselors, and tenant Admin/SuperAdmin. A room/building assignment alone never grants note access.';
COMMENT ON COLUMN public.boarding_counseling_events.subject_user_id IS
  'Optional counselor account affected by an assignment/revocation audit event; never contains note content.';

-- Previous draft rows used a room-wide shared scope. No explicit case-level
-- assignees existed for those rows, so keep them restricted until the author
-- explicitly assigns counselors under this model.
UPDATE public.boarding_counseling_sessions
SET case_visibility = 'restricted'
WHERE case_visibility = 'assigned_counselors';

-- Counselor access is governed by a counseling-specific permission and the
-- explicit case assignment. A room roster must neither grant nor limit it.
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
  v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Permintaan daftar santri konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)), module_permissions INTO v_role, v_permissions
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca daftar santri konseling' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.record-counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin mencatat sesi konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT student.id, student.name::TEXT
  FROM public.students student
  WHERE student.tenant_id = p_tenant_id
    AND lower(COALESCE(student.status, '')) <> 'archived'
  ORDER BY student.name, student.id;
END;
$$;
COMMENT ON FUNCTION public.list_boarding_counseling_students(UUID, UUID, TEXT) IS
  'Lists active tenant students only for actors with explicit counseling record permission; room assignments do not determine counseling access.';

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_counselor_candidates(
  p_tenant_id UUID,
  p_student_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_session_id UUID DEFAULT NULL
)
RETURNS TABLE (counselor_user_id UUID, counselor_name TEXT)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_student_id IS NULL OR p_actor_user_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Permintaan daftar konselor tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)), module_permissions INTO v_role, v_permissions
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat melihat kandidat konselor pada tenant ini' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-assignees', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.students student
    WHERE student.tenant_id = p_tenant_id AND student.id = p_student_id
      AND lower(COALESCE(student.status, '')) <> 'archived'
  ) THEN
    RAISE EXCEPTION 'Santri tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002';
  END IF;
  IF p_session_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.boarding_counseling_sessions c
    WHERE c.tenant_id = p_tenant_id AND c.id = p_session_id
      AND c.student_id = p_student_id
      AND (v_role IN ('admin', 'super_admin') OR c.counselor_user_id = p_actor_user_id)
  ) THEN
    RAISE EXCEPTION 'Kasus konseling tidak ditemukan untuk akun ini' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT candidate.user_id, candidate.display_name::TEXT
  FROM public.profiles candidate
  WHERE candidate.tenant_id = p_tenant_id AND candidate.status = 'active'
    AND candidate.role = 'ustadz' AND candidate.user_id <> p_actor_user_id
    AND COALESCE(candidate.module_permissions ->> 'boarding', 'false') = 'true'
    AND COALESCE(candidate.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
    AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
    AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
  ORDER BY candidate.display_name, candidate.user_id;
END;
$$;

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
  v_permissions JSONB;
  v_session_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Permintaan catatan konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)), module_permissions INTO v_role, v_permissions
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca catatan konseling pada tenant ini' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;

  FOR v_session_id IN
    SELECT c.id FROM public.boarding_counseling_sessions c
    WHERE c.tenant_id = p_tenant_id AND (
      v_role IN ('admin', 'super_admin')
      OR (v_role = 'ustadz' AND (
        c.counselor_user_id = p_actor_user_id
        OR EXISTS (
          SELECT 1
          FROM public.boarding_counseling_case_counselors assigned
          JOIN public.profiles recipient
            ON recipient.tenant_id = assigned.tenant_id AND recipient.user_id = assigned.counselor_user_id
          WHERE assigned.tenant_id = c.tenant_id AND assigned.session_id = c.id
            AND assigned.counselor_user_id = p_actor_user_id AND assigned.status = 'active'
            AND recipient.status = 'active' AND recipient.role = 'ustadz'
            AND COALESCE(recipient.module_permissions ->> 'boarding', 'false') = 'true'
            AND COALESCE(recipient.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
            AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
        )
      ))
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
  WHERE c.tenant_id = p_tenant_id AND (
    v_role IN ('admin', 'super_admin')
    OR (v_role = 'ustadz' AND (
      c.counselor_user_id = p_actor_user_id
      OR EXISTS (
        SELECT 1
        FROM public.boarding_counseling_case_counselors assigned
        JOIN public.profiles recipient
          ON recipient.tenant_id = assigned.tenant_id AND recipient.user_id = assigned.counselor_user_id
        WHERE assigned.tenant_id = c.tenant_id AND assigned.session_id = c.id
          AND assigned.counselor_user_id = p_actor_user_id AND assigned.status = 'active'
          AND recipient.status = 'active' AND recipient.role = 'ustadz'
          AND COALESCE(recipient.module_permissions ->> 'boarding', 'false') = 'true'
          AND COALESCE(recipient.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
          AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
      )
    ))
  )
  ORDER BY c.session_on DESC, c.created_at DESC, c.id DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_case_counselors(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT
)
RETURNS TABLE (session_id UUID, counselor_user_id UUID, counselor_name TEXT)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Permintaan daftar penugasan konselor tidak valid' USING ERRCODE = '22023';
  END IF;
  SELECT lower(btrim(role)), module_permissions INTO v_role, v_permissions FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca penugasan konselor' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT assigned.session_id, assigned.counselor_user_id, counselor.display_name::TEXT
  FROM public.boarding_counseling_case_counselors assigned
  JOIN public.boarding_counseling_sessions c
    ON c.tenant_id = assigned.tenant_id AND c.id = assigned.session_id
  JOIN public.profiles counselor
    ON counselor.tenant_id = assigned.tenant_id AND counselor.user_id = assigned.counselor_user_id
  WHERE assigned.tenant_id = p_tenant_id AND assigned.status = 'active'
    AND counselor.status = 'active' AND counselor.role = 'ustadz'
    AND COALESCE(counselor.module_permissions ->> 'boarding', 'false') = 'true'
    AND COALESCE(counselor.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
    AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
    AND (v_role IN ('admin', 'super_admin') OR c.counselor_user_id = p_actor_user_id
      OR EXISTS (
        SELECT 1 FROM public.boarding_counseling_case_counselors self_assignment
        WHERE self_assignment.tenant_id = c.tenant_id AND self_assignment.session_id = c.id
          AND self_assignment.counselor_user_id = p_actor_user_id AND self_assignment.status = 'active'
      ))
  ORDER BY assigned.session_id, counselor.display_name, assigned.counselor_user_id;
END;
$$;

CREATE FUNCTION public.create_boarding_counseling_session_with_selected_counselors(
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
  p_case_visibility TEXT,
  p_assigned_counselor_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_existing public.boarding_counseling_sessions%ROWTYPE;
  v_session_id UUID;
  v_requested_ids UUID[];
  v_existing_ids UUID[];
  v_valid_count INTEGER;
BEGIN
  SELECT COALESCE(array_agg(distinct_ids.user_id ORDER BY distinct_ids.user_id), ARRAY[]::UUID[])
  INTO v_requested_ids
  FROM (SELECT DISTINCT requested.user_id FROM unnest(COALESCE(p_assigned_counselor_ids, ARRAY[]::UUID[])) AS requested(user_id)) distinct_ids;

  IF p_tenant_id IS NULL OR p_student_id IS NULL OR p_actor_user_id IS NULL
    OR p_session_on IS NULL OR p_client_request_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz')
    OR p_topic_code IS NULL
    OR p_topic_code NOT IN ('academic', 'adaptation', 'social', 'behavior', 'family', 'wellbeing', 'other')
    OR p_note_ciphertext IS NULL OR p_note_ciphertext !~ '^v1:[0-9a-f]+$'
    OR length(p_note_ciphertext) NOT BETWEEN 61 AND 10059
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$'
    OR p_case_visibility IS NULL OR p_case_visibility NOT IN ('restricted', 'assigned_counselors')
    OR (p_follow_up_on IS NOT NULL AND p_follow_up_on < p_session_on)
    OR array_position(COALESCE(p_assigned_counselor_ids, ARRAY[]::UUID[]), NULL::UUID) IS NOT NULL
    OR cardinality(v_requested_ids) <> cardinality(COALESCE(p_assigned_counselor_ids, ARRAY[]::UUID[]))
    OR (p_case_visibility = 'restricted' AND cardinality(v_requested_ids) <> 0)
    OR (p_case_visibility = 'assigned_counselors' AND (cardinality(v_requested_ids) = 0 OR cardinality(v_requested_ids) > 20)) THEN
    RAISE EXCEPTION 'Data sesi konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role)), module_permissions INTO v_role, v_permissions
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat mencatat sesi konseling pada tenant ini' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.record-counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  IF v_role <> 'ustadz' AND cardinality(v_requested_ids) <> 0 THEN
    RAISE EXCEPTION 'Hanya konselor Ustadz yang dapat memilih rekan konselor' USING ERRCODE = '42501';
  END IF;
  IF cardinality(v_requested_ids) > 0
    AND COALESCE(v_permissions ->> 'boarding.action.manage-counseling-assignees', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin mengelola konselor kasus tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.students
    WHERE tenant_id = p_tenant_id AND id = p_student_id AND lower(COALESCE(status, '')) <> 'archived'
  ) THEN
    RAISE EXCEPTION 'Santri tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002';
  END IF;
  IF cardinality(v_requested_ids) > 0 THEN
    SELECT count(*)::INTEGER INTO v_valid_count
    FROM unnest(v_requested_ids) requested(user_id)
    JOIN public.profiles candidate
      ON candidate.tenant_id = p_tenant_id AND candidate.user_id = requested.user_id
    WHERE candidate.status = 'active' AND candidate.role = 'ustadz'
      AND COALESCE(candidate.module_permissions ->> 'boarding', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
      AND candidate.user_id <> p_actor_user_id;
    IF v_valid_count <> cardinality(v_requested_ids) THEN
      RAISE EXCEPTION 'Salah satu konselor tidak aktif atau tidak memiliki izin rinci konseling' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-create:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing FROM public.boarding_counseling_sessions
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    SELECT COALESCE(array_agg(assigned.counselor_user_id ORDER BY assigned.counselor_user_id), ARRAY[]::UUID[])
    INTO v_existing_ids FROM public.boarding_counseling_case_counselors assigned
    WHERE assigned.tenant_id = p_tenant_id AND assigned.session_id = v_existing.id AND assigned.status = 'active';
    IF v_existing.counselor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.student_id IS DISTINCT FROM p_student_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint
      OR v_existing.case_visibility IS DISTINCT FROM p_case_visibility
      OR v_existing_ids IS DISTINCT FROM v_requested_ids THEN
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

  INSERT INTO public.boarding_counseling_case_counselors (
    tenant_id, session_id, counselor_user_id, assigned_by_user_id
  ) SELECT p_tenant_id, v_session_id, requested.user_id, p_actor_user_id
    FROM unnest(v_requested_ids) requested(user_id);

  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type
  ) VALUES (p_tenant_id, v_session_id, p_actor_user_id, p_client_request_id, 'session_recorded');
  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type, subject_user_id
  ) SELECT p_tenant_id, v_session_id, p_actor_user_id, p_client_request_id, 'counselor_assigned', requested.user_id
    FROM unnest(v_requested_ids) requested(user_id);

  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'sessionId', v_session_id);
END;
$$;

CREATE FUNCTION public.set_boarding_counseling_case_counselors(
  p_tenant_id UUID,
  p_session_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_counselor_user_ids UUID[],
  p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_student_id UUID;
  v_author_user_id UUID;
  v_requested_ids UUID[];
  v_current_ids UUID[];
  v_valid_count INTEGER;
  v_counselor_user_id UUID;
BEGIN
  SELECT COALESCE(array_agg(distinct_ids.user_id ORDER BY distinct_ids.user_id), ARRAY[]::UUID[])
  INTO v_requested_ids
  FROM (SELECT DISTINCT requested.user_id FROM unnest(COALESCE(p_counselor_user_ids, ARRAY[]::UUID[])) AS requested(user_id)) distinct_ids;
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) <> 'ustadz'
    OR cardinality(v_requested_ids) <> cardinality(COALESCE(p_counselor_user_ids, ARRAY[]::UUID[]))
    OR array_position(COALESCE(p_counselor_user_ids, ARRAY[]::UUID[]), NULL::UUID) IS NOT NULL
    OR cardinality(v_requested_ids) > 20 THEN
    RAISE EXCEPTION 'Data penugasan konselor tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role <> 'ustadz' THEN
    RAISE EXCEPTION 'Hanya konselor Ustadz yang dapat mengubah penugasan kasus' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-assignees', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci mengelola konselor kasus tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT c.student_id, c.counselor_user_id INTO v_student_id, v_author_user_id
  FROM public.boarding_counseling_sessions c
  WHERE c.tenant_id = p_tenant_id AND c.id = p_session_id;
  IF NOT FOUND OR v_author_user_id <> p_actor_user_id THEN
    RAISE EXCEPTION 'Kasus konseling tidak ditemukan untuk akun ini' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-assignees:' || p_tenant_id::TEXT || ':' || p_session_id::TEXT, 0
  ));
  IF EXISTS (
    SELECT 1 FROM public.boarding_counseling_events event
    WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id
      AND event.event_type IN ('counselor_assigned', 'counselor_revoked')
      AND (event.session_id <> p_session_id OR event.actor_user_id <> p_actor_user_id)
  ) THEN
    RAISE EXCEPTION 'Kunci permintaan penugasan telah digunakan untuk data berbeda' USING ERRCODE = '23505';
  END IF;
  SELECT COALESCE(array_agg(assigned.counselor_user_id ORDER BY assigned.counselor_user_id), ARRAY[]::UUID[])
  INTO v_current_ids FROM public.boarding_counseling_case_counselors assigned
  WHERE assigned.tenant_id = p_tenant_id AND assigned.session_id = p_session_id AND assigned.status = 'active';
  IF EXISTS (
    SELECT 1 FROM public.boarding_counseling_events event
    WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id
      AND event.event_type IN ('counselor_assigned', 'counselor_revoked')
  ) THEN
    IF v_current_ids IS DISTINCT FROM v_requested_ids THEN
      RAISE EXCEPTION 'Kunci permintaan penugasan telah digunakan untuk daftar konselor berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true);
  END IF;
  IF v_current_ids IS NOT DISTINCT FROM v_requested_ids THEN
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true);
  END IF;

  IF cardinality(v_requested_ids) > 0 THEN
    SELECT count(*)::INTEGER INTO v_valid_count
    FROM unnest(v_requested_ids) requested(user_id)
    JOIN public.profiles candidate
      ON candidate.tenant_id = p_tenant_id AND candidate.user_id = requested.user_id
    WHERE candidate.status = 'active' AND candidate.role = 'ustadz'
      AND COALESCE(candidate.module_permissions ->> 'boarding', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
      AND candidate.user_id <> p_actor_user_id;
    IF v_valid_count <> cardinality(v_requested_ids) THEN
      RAISE EXCEPTION 'Salah satu konselor tidak aktif atau tidak memiliki izin rinci konseling' USING ERRCODE = '42501';
    END IF;
  END IF;

  FOREACH v_counselor_user_id IN ARRAY v_current_ids LOOP
    IF NOT (v_counselor_user_id = ANY(v_requested_ids)) THEN
      UPDATE public.boarding_counseling_case_counselors
      SET status = 'revoked', revoked_by_user_id = p_actor_user_id, revoked_at = now()
      WHERE tenant_id = p_tenant_id AND session_id = p_session_id
        AND counselor_user_id = v_counselor_user_id AND status = 'active';
      INSERT INTO public.boarding_counseling_events (
        tenant_id, session_id, actor_user_id, client_request_id, event_type, subject_user_id
      ) VALUES (p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, 'counselor_revoked', v_counselor_user_id);
    END IF;
  END LOOP;
  FOREACH v_counselor_user_id IN ARRAY v_requested_ids LOOP
    IF NOT (v_counselor_user_id = ANY(v_current_ids)) THEN
      INSERT INTO public.boarding_counseling_case_counselors (
        tenant_id, session_id, counselor_user_id, status, assigned_by_user_id,
        assigned_at, revoked_by_user_id, revoked_at
      ) VALUES (p_tenant_id, p_session_id, v_counselor_user_id, 'active', p_actor_user_id, now(), NULL, NULL)
      ON CONFLICT (tenant_id, session_id, counselor_user_id)
      DO UPDATE SET status = 'active', assigned_by_user_id = EXCLUDED.assigned_by_user_id,
        assigned_at = now(), revoked_by_user_id = NULL, revoked_at = NULL
      WHERE public.boarding_counseling_case_counselors.status = 'revoked';
      INSERT INTO public.boarding_counseling_events (
        tenant_id, session_id, actor_user_id, client_request_id, event_type, subject_user_id
      ) VALUES (p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, 'counselor_assigned', v_counselor_user_id);
    END IF;
  END LOOP;
  UPDATE public.boarding_counseling_sessions
  SET case_visibility = CASE WHEN cardinality(v_requested_ids) > 0 THEN 'assigned_counselors' ELSE 'restricted' END
  WHERE tenant_id = p_tenant_id AND id = p_session_id;
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_session_with_scope(
  p_tenant_id UUID, p_student_id UUID, p_session_on DATE, p_topic_code TEXT,
  p_note_ciphertext TEXT, p_follow_up_on DATE, p_payload_fingerprint TEXT,
  p_actor_user_id UUID, p_expected_role TEXT, p_client_request_id UUID, p_case_visibility TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_case_visibility IS DISTINCT FROM 'restricted' THEN
    RAISE EXCEPTION 'Cakupan bersama harus memakai daftar konselor per kasus' USING ERRCODE = '42501';
  END IF;
  RETURN public.create_boarding_counseling_session_with_selected_counselors(
    p_tenant_id, p_student_id, p_session_on, p_topic_code, p_note_ciphertext,
    p_follow_up_on, p_payload_fingerprint, p_actor_user_id, p_expected_role,
    p_client_request_id, 'restricted', ARRAY[]::UUID[]
  );
END;
$$;

-- Keep the earlier RPC signatures available to existing trusted-server consumers,
-- but route them through the new strict case-scope checks. The legacy create RPC
-- can only create a restricted case; shared access must use explicit counselor IDs.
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
BEGIN
  RETURN QUERY
  SELECT scoped.session_id, scoped.student_id, scoped.student_name,
    scoped.counselor_user_id, scoped.counselor_name, scoped.session_on,
    scoped.topic_code, scoped.note_ciphertext, scoped.follow_up_on, scoped.created_at
  FROM public.list_boarding_counseling_sessions_with_scope(
    p_tenant_id, p_actor_user_id, p_expected_role
  ) scoped;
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
BEGIN
  RETURN public.create_boarding_counseling_session_with_scope(
    p_tenant_id, p_student_id, p_session_on, p_topic_code, p_note_ciphertext,
    p_follow_up_on, p_payload_fingerprint, p_actor_user_id, p_expected_role,
    p_client_request_id, 'restricted'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_sessions_with_scope(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_counselor_candidates(UUID, UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_case_counselors(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_boarding_counseling_session_with_selected_counselors(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID, TEXT, UUID[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_boarding_counseling_case_counselors(UUID, UUID, UUID, TEXT, UUID[], UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_boarding_counseling_session(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_sessions(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_sessions_with_scope(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_counselor_candidates(UUID, UUID, UUID, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_case_counselors(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_session_with_selected_counselors(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID, TEXT, UUID[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_boarding_counseling_case_counselors(UUID, UUID, UUID, TEXT, UUID[], UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_session_with_scope(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_session(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_sessions(UUID, UUID, TEXT) TO service_role;

COMMIT;
