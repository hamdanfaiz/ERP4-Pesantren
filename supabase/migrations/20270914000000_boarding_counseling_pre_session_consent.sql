-- Require explicit, case-scoped Santri and selected Wali consent before a
-- confidential counseling note can be recorded. Consent rows contain metadata
-- only; no counseling content is stored before both approvals exist.
BEGIN;

CREATE TABLE public.boarding_counseling_consent_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  requester_user_id UUID NOT NULL,
  selected_guardian_user_id UUID NOT NULL,
  session_on DATE NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  topic_code TEXT NOT NULL CHECK (topic_code IN (
    'academic', 'adaptation', 'social', 'behavior', 'family', 'wellbeing', 'other'
  )),
  follow_up_on DATE,
  case_visibility TEXT NOT NULL DEFAULT 'restricted'
    CHECK (case_visibility IN ('restricted', 'assigned_counselors')),
  assigned_counselor_user_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  session_client_request_id UUID NOT NULL,
  consent_text_version TEXT NOT NULL CHECK (consent_text_version ~ '^[a-zA-Z0-9._-]{1,40}$'),
  student_decision TEXT NOT NULL DEFAULT 'pending'
    CHECK (student_decision IN ('pending', 'approved', 'declined', 'withdrawn')),
  guardian_decision TEXT NOT NULL DEFAULT 'pending'
    CHECK (guardian_decision IN ('pending', 'approved', 'declined', 'withdrawn')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined', 'consumed')),
  consumed_session_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, session_client_request_id),
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, requester_user_id) REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, consumed_session_id) REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT,
  CHECK (follow_up_on IS NULL OR follow_up_on >= session_on),
  CHECK ((status = 'consumed') = (consumed_session_id IS NOT NULL)),
  CHECK (
    (case_visibility = 'restricted' AND cardinality(assigned_counselor_user_ids) = 0)
    OR (case_visibility = 'assigned_counselors' AND cardinality(assigned_counselor_user_ids) BETWEEN 1 AND 20)
  )
);

CREATE INDEX boarding_counseling_consent_requests_student_status_idx
  ON public.boarding_counseling_consent_requests (tenant_id, student_id, status, session_on, created_at DESC);
CREATE INDEX boarding_counseling_consent_requests_guardian_status_idx
  ON public.boarding_counseling_consent_requests (tenant_id, selected_guardian_user_id, status, session_on, created_at DESC);
CREATE INDEX boarding_counseling_consent_requests_requester_status_idx
  ON public.boarding_counseling_consent_requests (tenant_id, requester_user_id, status, created_at DESC);

CREATE TABLE public.boarding_counseling_consent_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  request_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  party TEXT NOT NULL CHECK (party IN ('student', 'guardian')),
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'declined', 'withdrawn')),
  consent_text_version TEXT NOT NULL CHECK (consent_text_version ~ '^[a-zA-Z0-9._-]{1,40}$'),
  client_request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, request_id)
    REFERENCES public.boarding_counseling_consent_requests (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX boarding_counseling_consent_events_request_idx
  ON public.boarding_counseling_consent_events (tenant_id, request_id, created_at, id);

CREATE OR REPLACE FUNCTION public.reject_boarding_counseling_consent_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'Riwayat persetujuan konseling bersifat append-only' USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER boarding_counseling_consent_events_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_counseling_consent_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_counseling_consent_event_mutation();

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_guardian_candidates(
  p_tenant_id UUID, p_student_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (guardian_user_id UUID, guardian_name TEXT)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
BEGIN
  SELECT lower(btrim(profile.role)), profile.module_permissions
    INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, ''))
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz')
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active')
    OR NOT EXISTS (SELECT 1 FROM public.students student WHERE student.tenant_id = p_tenant_id
      AND student.id = p_student_id AND lower(COALESCE(student.status, '')) <> 'archived')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.record-counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true'
    OR (v_role = 'ustadz' AND NOT public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, p_student_id)) THEN
    RAISE EXCEPTION 'Akun tidak berhak memilih Wali untuk persetujuan konseling' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT account.user_id, profile.display_name::TEXT
  FROM public.guardian_user_accounts account
  JOIN public.guardians guardian ON guardian.tenant_id = account.tenant_id AND guardian.id = account.guardian_id
  JOIN public.guardian_students relation ON relation.tenant_id = guardian.tenant_id
    AND relation.guardian_id = guardian.id AND relation.student_id = p_student_id
  JOIN public.profiles profile ON profile.tenant_id = account.tenant_id AND profile.user_id = account.user_id
  WHERE account.tenant_id = p_tenant_id AND account.status = 'active'
    AND lower(btrim(COALESCE(guardian.status, ''))) IN ('active', 'aktif')
    AND profile.status = 'active' AND profile.role = 'wali_santri'
  ORDER BY profile.display_name, account.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_consent_request(
  p_tenant_id UUID, p_student_id UUID, p_guardian_user_id UUID, p_session_on DATE, p_scheduled_at TIMESTAMPTZ,
  p_topic_code TEXT, p_follow_up_on DATE, p_actor_user_id UUID, p_expected_role TEXT,
  p_session_client_request_id UUID, p_case_visibility TEXT, p_assigned_counselor_user_ids UUID[],
  p_consent_text_version TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_ids UUID[];
  v_existing public.boarding_counseling_consent_requests%ROWTYPE;
  v_valid_count INTEGER;
  v_student_linked BOOLEAN;
  v_tenant_time_zone TEXT;
BEGIN
  SELECT COALESCE(array_agg(items.user_id ORDER BY items.user_id), ARRAY[]::UUID[])
    INTO v_ids
  FROM (SELECT DISTINCT input.user_id FROM unnest(COALESCE(p_assigned_counselor_user_ids, ARRAY[]::UUID[])) input(user_id)) items;

  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  SELECT tenant.time_zone INTO v_tenant_time_zone
  FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active';

  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, ''))
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz')
    OR p_tenant_id IS NULL OR p_student_id IS NULL OR p_guardian_user_id IS NULL
    OR p_session_on IS NULL OR p_scheduled_at IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names zone WHERE zone.name = v_tenant_time_zone)
    OR (p_scheduled_at AT TIME ZONE COALESCE(v_tenant_time_zone, 'UTC'))::DATE IS DISTINCT FROM p_session_on
    OR p_session_client_request_id IS NULL
    OR p_topic_code IS NULL OR p_topic_code NOT IN ('academic', 'adaptation', 'social', 'behavior', 'family', 'wellbeing', 'other')
    OR p_case_visibility IS NULL OR p_case_visibility NOT IN ('restricted', 'assigned_counselors')
    OR p_consent_text_version IS DISTINCT FROM 'v2'
    OR cardinality(v_ids) <> cardinality(COALESCE(p_assigned_counselor_user_ids, ARRAY[]::UUID[]))
    OR cardinality(v_ids) > 20 OR array_position(COALESCE(p_assigned_counselor_user_ids, ARRAY[]::UUID[]), NULL::UUID) IS NOT NULL
    OR (p_follow_up_on IS NOT NULL AND p_follow_up_on < p_session_on)
    OR (p_case_visibility = 'restricted' AND cardinality(v_ids) <> 0)
    OR (p_case_visibility = 'assigned_counselors' AND (v_role <> 'ustadz' OR cardinality(v_ids) = 0))
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active')
    OR NOT EXISTS (SELECT 1 FROM public.students student WHERE student.tenant_id = p_tenant_id
      AND student.id = p_student_id AND lower(COALESCE(student.status, '')) <> 'archived')
    OR NOT public.guardian_can_access_student(p_tenant_id, p_guardian_user_id, p_student_id)
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.record-counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true'
    OR (v_role = 'ustadz' AND NOT public.boarding_user_can_access_student(p_tenant_id, p_actor_user_id, p_student_id)) THEN
    RAISE EXCEPTION 'Permintaan persetujuan konseling tidak valid atau tidak diizinkan' USING ERRCODE = '42501';
  END IF;

  IF cardinality(v_ids) > 0 THEN
    SELECT count(*)::INTEGER INTO v_valid_count
    FROM unnest(v_ids) requested(user_id)
    JOIN public.profiles candidate ON candidate.tenant_id = p_tenant_id AND candidate.user_id = requested.user_id
    WHERE candidate.status = 'active' AND candidate.role = 'ustadz'
      AND COALESCE(candidate.module_permissions ->> 'boarding', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
      AND COALESCE(candidate.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
      AND candidate.user_id <> p_actor_user_id;
    IF v_valid_count <> cardinality(v_ids)
      OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-assignees', 'false') <> 'true' THEN
      RAISE EXCEPTION 'Konselor yang dipilih tidak aktif atau tidak memiliki izin rinci' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-consent-request:' || p_tenant_id::TEXT || ':' || p_session_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing FROM public.boarding_counseling_consent_requests request
  WHERE request.tenant_id = p_tenant_id AND request.session_client_request_id = p_session_client_request_id;
  IF FOUND THEN
    IF v_existing.student_id IS DISTINCT FROM p_student_id
      OR v_existing.requester_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.selected_guardian_user_id IS DISTINCT FROM p_guardian_user_id
      OR v_existing.session_on IS DISTINCT FROM p_session_on
      OR v_existing.scheduled_at IS DISTINCT FROM p_scheduled_at
      OR v_existing.topic_code IS DISTINCT FROM p_topic_code
      OR v_existing.follow_up_on IS DISTINCT FROM p_follow_up_on
      OR v_existing.case_visibility IS DISTINCT FROM p_case_visibility
      OR v_existing.assigned_counselor_user_ids IS DISTINCT FROM v_ids
      OR v_existing.consent_text_version IS DISTINCT FROM p_consent_text_version THEN
      RAISE EXCEPTION 'ID permintaan persetujuan telah dipakai untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true, 'requestId', v_existing.id,
      'status', v_existing.status);
  END IF;
  IF p_session_on < (clock_timestamp() AT TIME ZONE v_tenant_time_zone)::DATE
    OR p_scheduled_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'Waktu sesi harus dijadwalkan pada waktu mendatang' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.boarding_counseling_consent_requests (
    tenant_id, student_id, requester_user_id, selected_guardian_user_id, session_on, scheduled_at,
    topic_code, follow_up_on, case_visibility, assigned_counselor_user_ids,
    session_client_request_id, consent_text_version
  ) VALUES (
    p_tenant_id, p_student_id, p_actor_user_id, p_guardian_user_id, p_session_on, p_scheduled_at,
    p_topic_code, p_follow_up_on, p_case_visibility, v_ids,
    p_session_client_request_id, p_consent_text_version
  ) RETURNING id INTO v_existing.id;
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'requestId', v_existing.id, 'status', 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_consent_requests(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (
  request_id UUID, student_id UUID, student_name TEXT, requester_user_id UUID, requester_name TEXT,
  selected_guardian_user_id UUID, selected_guardian_name TEXT, session_on DATE, topic_code TEXT,
  scheduled_at TIMESTAMPTZ, follow_up_on DATE, case_visibility TEXT, assigned_counselor_user_ids UUID[],
  assigned_counselor_names TEXT[], session_client_request_id UUID, consent_text_version TEXT,
  student_decision TEXT, guardian_decision TEXT, request_status TEXT,
  created_at TIMESTAMPTZ, consumed_session_id UUID
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_linked_student_id UUID;
BEGIN
  SELECT lower(btrim(profile.role)), profile.module_permissions,
    CASE WHEN profile.linked_santri_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      THEN profile.linked_santri_id::UUID ELSE NULL END
  INTO v_role, v_permissions, v_linked_student_id
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, ''))
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca permintaan persetujuan konseling' USING ERRCODE = '42501';
  END IF;
  IF v_role IN ('admin', 'super_admin', 'ustadz') THEN
    IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
      OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
      OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
      OR (v_role = 'ustadz' AND COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true') THEN
      RAISE EXCEPTION 'Izin konseling tidak aktif' USING ERRCODE = '42501';
    END IF;
  ELSIF v_role IN ('santri', 'wali_santri') THEN
    IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
      OR COALESCE(v_permissions ->> 'boarding.tab.counseling-consent', 'false') <> 'true' THEN
      RAISE EXCEPTION 'Izin portal persetujuan konseling tidak aktif' USING ERRCODE = '42501';
    END IF;
    IF v_role = 'santri' AND v_linked_student_id IS NULL THEN
      RAISE EXCEPTION 'Akun Santri belum terhubung ke data induk' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'Role ini tidak dapat membaca permintaan persetujuan konseling' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT request.id, request.student_id, student.name::TEXT, request.requester_user_id,
    requester.display_name::TEXT, request.selected_guardian_user_id, guardian_profile.display_name::TEXT,
    request.session_on, request.topic_code, request.scheduled_at, request.follow_up_on, request.case_visibility,
    request.assigned_counselor_user_ids,
    COALESCE((
      SELECT array_agg(assigned_profile.display_name::TEXT ORDER BY assigned_profile.display_name, assigned_profile.user_id)
      FROM unnest(request.assigned_counselor_user_ids) selected(user_id)
      JOIN public.profiles assigned_profile ON assigned_profile.tenant_id = request.tenant_id
        AND assigned_profile.user_id = selected.user_id AND assigned_profile.role = 'ustadz'
    ), ARRAY[]::TEXT[]),
    request.session_client_request_id, request.consent_text_version,
    request.student_decision, request.guardian_decision, request.status, request.created_at,
    request.consumed_session_id
  FROM public.boarding_counseling_consent_requests request
  JOIN public.students student ON student.tenant_id = request.tenant_id AND student.id = request.student_id
  JOIN public.profiles requester ON requester.tenant_id = request.tenant_id AND requester.user_id = request.requester_user_id
  JOIN public.profiles guardian_profile ON guardian_profile.tenant_id = request.tenant_id
    AND guardian_profile.user_id = request.selected_guardian_user_id
  WHERE request.tenant_id = p_tenant_id
    AND CASE
      WHEN v_role = 'admin' OR v_role = 'super_admin' THEN true
      WHEN v_role = 'ustadz' THEN request.requester_user_id = p_actor_user_id
      WHEN v_role = 'santri' THEN (
        request.student_id = v_linked_student_id OR EXISTS (
          SELECT 1 FROM public.students linked_student
          WHERE linked_student.tenant_id = request.tenant_id AND linked_student.id = request.student_id
            AND linked_student.source_record_id = (SELECT profile.linked_santri_id FROM public.profiles profile
              WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id)
        )
      )
      WHEN v_role = 'wali_santri' THEN request.selected_guardian_user_id = p_actor_user_id
      ELSE false
    END
  ORDER BY request.session_on DESC, request.created_at DESC, request.id DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_boarding_counseling_consent_request(
  p_tenant_id UUID, p_request_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_decision TEXT, p_consent_text_version TEXT, p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_request public.boarding_counseling_consent_requests%ROWTYPE;
  v_party TEXT;
  v_current_decision TEXT;
BEGIN
  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, ''))
    OR v_role NOT IN ('santri', 'wali_santri')
    OR p_decision NOT IN ('approved', 'declined', 'withdrawn')
    OR p_client_request_id IS NULL OR p_consent_text_version IS NULL
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling-consent', 'false') <> 'true'
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active') THEN
    RAISE EXCEPTION 'Keputusan persetujuan konseling tidak valid atau tidak diizinkan' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_request FROM public.boarding_counseling_consent_requests request
  WHERE request.tenant_id = p_tenant_id AND request.id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permintaan persetujuan tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  IF v_request.status IN ('consumed', 'declined') THEN
    RAISE EXCEPTION 'Permintaan tidak lagi dapat diubah' USING ERRCODE = '42501';
  END IF;
  IF p_consent_text_version IS DISTINCT FROM v_request.consent_text_version THEN
    RAISE EXCEPTION 'Versi teks persetujuan sudah berubah; muat ulang permintaan' USING ERRCODE = '40001';
  END IF;

  IF v_role = 'santri' THEN
    v_party := 'student';
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles profile
      JOIN public.students student ON student.tenant_id = profile.tenant_id
        AND (profile.linked_santri_id = student.id::TEXT OR profile.linked_santri_id = student.source_record_id)
      WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id
        AND profile.role = 'santri' AND profile.status = 'active' AND student.id = v_request.student_id
    ) THEN RAISE EXCEPTION 'Permintaan bukan milik akun Santri ini' USING ERRCODE = '42501'; END IF;
  ELSE
    v_party := 'guardian';
    IF v_request.selected_guardian_user_id <> p_actor_user_id
      OR NOT public.guardian_can_access_student(p_tenant_id, p_actor_user_id, v_request.student_id) THEN
      RAISE EXCEPTION 'Permintaan bukan milik Wali yang dipilih untuk kasus ini' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.boarding_counseling_consent_events event
    WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id) THEN
    IF EXISTS (SELECT 1 FROM public.boarding_counseling_consent_events event
      WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id
        AND event.request_id = p_request_id AND event.actor_user_id = p_actor_user_id
        AND event.party = v_party AND event.decision = p_decision
        AND event.consent_text_version = p_consent_text_version) THEN
      RETURN jsonb_build_object('success', true, 'alreadyApplied', true, 'status', v_request.status);
    END IF;
    RAISE EXCEPTION 'ID keputusan persetujuan sudah dipakai untuk data berbeda' USING ERRCODE = '23505';
  END IF;

  IF clock_timestamp() >= v_request.scheduled_at THEN
    RAISE EXCEPTION 'Permintaan persetujuan tidak dapat diubah setelah waktu mulai yang dijadwalkan' USING ERRCODE = '42501';
  END IF;

  v_current_decision := CASE WHEN v_party = 'student' THEN v_request.student_decision ELSE v_request.guardian_decision END;
  IF p_decision = 'withdrawn' AND v_current_decision <> 'approved' THEN
    RAISE EXCEPTION 'Hanya persetujuan yang dapat ditarik' USING ERRCODE = '22023';
  ELSIF p_decision <> 'withdrawn' AND v_current_decision NOT IN ('pending', 'withdrawn') THEN
    RAISE EXCEPTION 'Persetujuan sudah diberikan atau ditolak' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.boarding_counseling_consent_events (
    tenant_id, request_id, actor_user_id, party, decision, consent_text_version, client_request_id, created_at
  ) VALUES (p_tenant_id, p_request_id, p_actor_user_id, v_party, p_decision,
    p_consent_text_version, p_client_request_id, clock_timestamp());

  IF v_party = 'student' THEN UPDATE public.boarding_counseling_consent_requests
    SET student_decision = p_decision, updated_at = now() WHERE tenant_id = p_tenant_id AND id = p_request_id;
  ELSE UPDATE public.boarding_counseling_consent_requests
    SET guardian_decision = p_decision, updated_at = now() WHERE tenant_id = p_tenant_id AND id = p_request_id;
  END IF;
  UPDATE public.boarding_counseling_consent_requests request
  SET status = CASE
      WHEN request.student_decision = 'declined' OR request.guardian_decision = 'declined' THEN 'declined'
      WHEN request.student_decision = 'approved' AND request.guardian_decision = 'approved' THEN 'approved'
      ELSE 'pending'
    END,
    updated_at = now()
  WHERE request.tenant_id = p_tenant_id AND request.id = p_request_id;
  SELECT request.status INTO v_request.status FROM public.boarding_counseling_consent_requests request
    WHERE request.tenant_id = p_tenant_id AND request.id = p_request_id;
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'status', v_request.status);
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_boarding_counseling_pre_session_consent()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_request public.boarding_counseling_consent_requests%ROWTYPE;
  v_assigned_ids UUID[];
BEGIN
  SELECT * INTO v_request FROM public.boarding_counseling_consent_requests request
  WHERE request.tenant_id = NEW.tenant_id AND request.session_client_request_id = NEW.client_request_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'approved' OR v_request.consent_text_version <> 'v2'
    OR v_request.student_decision <> 'approved' OR v_request.guardian_decision <> 'approved'
    OR v_request.scheduled_at IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM public.boarding_counseling_consent_events event
      WHERE event.tenant_id = NEW.tenant_id AND event.request_id = v_request.id
        AND event.party = 'student' AND event.decision = 'approved'
        AND event.created_at < v_request.scheduled_at
        AND NOT EXISTS (
          SELECT 1 FROM public.boarding_counseling_consent_events newer
          WHERE newer.tenant_id = event.tenant_id AND newer.request_id = event.request_id
            AND newer.party = event.party AND newer.created_at > event.created_at
        )
    )
    OR NOT EXISTS (
      SELECT 1 FROM public.boarding_counseling_consent_events event
      WHERE event.tenant_id = NEW.tenant_id AND event.request_id = v_request.id
        AND event.party = 'guardian' AND event.decision = 'approved'
        AND event.created_at < v_request.scheduled_at
        AND NOT EXISTS (
          SELECT 1 FROM public.boarding_counseling_consent_events newer
          WHERE newer.tenant_id = event.tenant_id AND newer.request_id = event.request_id
            AND newer.party = event.party AND newer.created_at > event.created_at
        )
    ) THEN
    RAISE EXCEPTION 'Persetujuan Santri dan Wali harus aktif sebelum waktu sesi yang dijadwalkan' USING ERRCODE = '42501';
  END IF;
  IF v_request.student_id IS DISTINCT FROM NEW.student_id
    OR v_request.requester_user_id IS DISTINCT FROM NEW.counselor_user_id
    OR v_request.session_on IS DISTINCT FROM NEW.session_on
    OR v_request.topic_code IS DISTINCT FROM NEW.topic_code
    OR v_request.follow_up_on IS DISTINCT FROM NEW.follow_up_on
    OR v_request.case_visibility IS DISTINCT FROM NEW.case_visibility THEN
    RAISE EXCEPTION 'Isi sesi tidak cocok dengan permintaan yang disetujui' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(array_agg(assigned.counselor_user_id ORDER BY assigned.counselor_user_id), ARRAY[]::UUID[])
    INTO v_assigned_ids
  FROM public.boarding_counseling_case_counselors assigned
  WHERE assigned.tenant_id = NEW.tenant_id AND assigned.session_id = NEW.id AND assigned.status = 'active';
  IF v_assigned_ids IS DISTINCT FROM v_request.assigned_counselor_user_ids THEN
    RAISE EXCEPTION 'Daftar konselor tidak cocok dengan permintaan yang disetujui' USING ERRCODE = '42501';
  END IF;
  UPDATE public.boarding_counseling_consent_requests
  SET status = 'consumed', consumed_session_id = NEW.id, updated_at = now()
  WHERE tenant_id = NEW.tenant_id AND id = v_request.id AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Permintaan persetujuan sudah digunakan' USING ERRCODE = '23505'; END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER boarding_counseling_sessions_require_pre_session_consent
  AFTER INSERT ON public.boarding_counseling_sessions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.enforce_boarding_counseling_pre_session_consent();

ALTER TABLE public.boarding_counseling_consent_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_consent_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_consent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_consent_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_consent_requests,
  public.boarding_counseling_consent_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_consent_requests TO service_role;
GRANT UPDATE (student_decision, guardian_decision, status, consumed_session_id, updated_at)
  ON TABLE public.boarding_counseling_consent_requests TO service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_consent_events TO service_role;

REVOKE ALL ON FUNCTION public.reject_boarding_counseling_consent_event_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_guardian_candidates(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_boarding_counseling_consent_request(UUID, UUID, UUID, DATE, TIMESTAMPTZ, TEXT, DATE, UUID, TEXT, UUID, TEXT, UUID[], TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_consent_requests(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.respond_boarding_counseling_consent_request(UUID, UUID, UUID, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_guardian_candidates(UUID, UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_consent_request(UUID, UUID, UUID, DATE, TIMESTAMPTZ, TEXT, DATE, UUID, TEXT, UUID, TEXT, UUID[], TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_consent_requests(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.respond_boarding_counseling_consent_request(UUID, UUID, UUID, TEXT, TEXT, TEXT, UUID) TO service_role;

COMMENT ON TABLE public.boarding_counseling_consent_requests IS
  'Metadata-only request; the session trigger requires both Santri and selected Wali approvals before an encrypted note can be inserted.';
COMMENT ON TABLE public.boarding_counseling_consent_events IS
  'Append-only consent decisions with actor, party, version, and time; never contains counseling note content.';

COMMIT;
