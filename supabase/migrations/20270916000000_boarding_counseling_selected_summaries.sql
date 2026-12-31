-- Counselor-authored summaries may be shared with the linked Santri and/or
-- the explicitly selected Wali. They are distinct from confidential notes.
BEGIN;

CREATE TABLE public.boarding_counseling_case_summary_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  session_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  event_type TEXT NOT NULL CHECK (event_type IN ('published', 'revoked')),
  student_summary_ciphertext TEXT,
  guardian_summary_ciphertext TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, session_id)
    REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK (student_summary_ciphertext IS NULL OR (
    student_summary_ciphertext ~ '^v1:[0-9a-f]+$'
    AND length(student_summary_ciphertext) BETWEEN 61 AND 4059
  )),
  CHECK (guardian_summary_ciphertext IS NULL OR (
    guardian_summary_ciphertext ~ '^v1:[0-9a-f]+$'
    AND length(guardian_summary_ciphertext) BETWEEN 61 AND 4059
  )),
  CHECK (
    (event_type = 'published' AND (student_summary_ciphertext IS NOT NULL OR guardian_summary_ciphertext IS NOT NULL))
    OR (event_type = 'revoked' AND student_summary_ciphertext IS NULL AND guardian_summary_ciphertext IS NULL)
  )
);
CREATE INDEX boarding_counseling_case_summary_events_latest_idx
  ON public.boarding_counseling_case_summary_events (tenant_id, session_id, created_at DESC, id DESC);
ALTER TABLE public.boarding_counseling_case_summary_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_case_summary_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_case_summary_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_case_summary_events TO service_role;
CREATE TRIGGER boarding_counseling_case_summaries_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_counseling_case_summary_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_counseling_append_only_mutation();
COMMENT ON TABLE public.boarding_counseling_case_summary_events IS
  'Append-only encrypted, counselor-authored summaries. Never contains or derives from the confidential session note.';

ALTER TABLE public.boarding_counseling_events
  DROP CONSTRAINT boarding_counseling_events_event_type_check;
ALTER TABLE public.boarding_counseling_events
  ADD CONSTRAINT boarding_counseling_events_event_type_check
  CHECK (event_type IN (
    'session_recorded', 'session_read', 'counselor_assigned', 'counselor_revoked',
    'case_output_policy_changed', 'session_print_requested', 'session_export_requested',
    'case_attachment_policy_changed', 'session_attachment_uploaded', 'session_attachment_download_requested',
    'session_correction_recorded', 'session_correction_read',
    'counseling_summary_published', 'counseling_summary_revoked', 'counseling_summary_read'
  ));

CREATE FUNCTION public.list_boarding_counseling_case_summaries(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (
  session_id UUID, student_summary_ciphertext TEXT, guardian_summary_ciphertext TEXT, published_at TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY INVOKER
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
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca ringkasan kasus konseling' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT latest.session_id, latest.student_summary_ciphertext,
    latest.guardian_summary_ciphertext, latest.created_at
  FROM (
    SELECT DISTINCT ON (event.session_id) event.session_id, event.event_type,
      event.student_summary_ciphertext, event.guardian_summary_ciphertext, event.created_at
    FROM public.boarding_counseling_case_summary_events event
    WHERE event.tenant_id = p_tenant_id
    ORDER BY event.session_id, event.created_at DESC, event.id DESC
  ) latest
  JOIN public.boarding_counseling_sessions session
    ON session.tenant_id = p_tenant_id AND session.id = latest.session_id
  WHERE latest.event_type = 'published'
    AND (
      v_role IN ('admin', 'super_admin')
      OR (
        v_role = 'ustadz'
        AND (
          session.counselor_user_id = p_actor_user_id
          OR EXISTS (
            SELECT 1
            FROM public.boarding_counseling_case_counselors assignment
            JOIN public.profiles counselor
              ON counselor.tenant_id = assignment.tenant_id AND counselor.user_id = assignment.counselor_user_id
            WHERE assignment.tenant_id = p_tenant_id AND assignment.session_id = session.id
              AND assignment.counselor_user_id = p_actor_user_id AND assignment.status = 'active'
              AND counselor.status = 'active' AND counselor.role = 'ustadz'
              AND COALESCE(counselor.module_permissions ->> 'boarding', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
          )
        )
      )
    );
END;
$$;

CREATE FUNCTION public.set_boarding_counseling_case_summary(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_student_summary_ciphertext TEXT, p_guardian_summary_ciphertext TEXT,
  p_payload_fingerprint TEXT, p_revoke BOOLEAN, p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_author_user_id UUID;
  v_existing public.boarding_counseling_case_summary_events%ROWTYPE;
  v_event_type TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL
    OR p_client_request_id IS NULL OR p_revoke IS NULL
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$'
    OR lower(COALESCE(p_expected_role, '')) <> 'ustadz'
    OR (p_student_summary_ciphertext IS NOT NULL AND (
      p_student_summary_ciphertext !~ '^v1:[0-9a-f]+$'
      OR length(p_student_summary_ciphertext) NOT BETWEEN 61 AND 4059
    ))
    OR (p_guardian_summary_ciphertext IS NOT NULL AND (
      p_guardian_summary_ciphertext !~ '^v1:[0-9a-f]+$'
      OR length(p_guardian_summary_ciphertext) NOT BETWEEN 61 AND 4059
    ))
    OR (p_revoke AND (p_student_summary_ciphertext IS NOT NULL OR p_guardian_summary_ciphertext IS NOT NULL))
    OR (NOT p_revoke AND p_student_summary_ciphertext IS NULL AND p_guardian_summary_ciphertext IS NULL) THEN
    RAISE EXCEPTION 'Ringkasan konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(profile.role)), profile.module_permissions
    INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role <> 'ustadz'
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.publish-counseling-summary', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin menerbitkan ringkasan konseling tidak aktif' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-summary:' || p_tenant_id::TEXT || ':' || p_session_id::TEXT, 0
  ));
  SELECT session.counselor_user_id INTO v_author_user_id
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id AND session.id = p_session_id
    AND (
      session.counselor_user_id = p_actor_user_id
      OR EXISTS (
        SELECT 1
        FROM public.boarding_counseling_case_counselors assignment
        JOIN public.profiles counselor
          ON counselor.tenant_id = assignment.tenant_id AND counselor.user_id = assignment.counselor_user_id
        WHERE assignment.tenant_id = p_tenant_id AND assignment.session_id = p_session_id
          AND assignment.counselor_user_id = p_actor_user_id AND assignment.status = 'active'
          AND counselor.status = 'active' AND counselor.role = 'ustadz'
          AND COALESCE(counselor.module_permissions ->> 'boarding', 'false') = 'true'
          AND COALESCE(counselor.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
          AND COALESCE(counselor.module_permissions ->> 'boarding.action.publish-counseling-summary', 'false') = 'true'
          AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
          AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
      )
    )
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kasus tidak ditemukan untuk konselor yang ditugaskan' USING ERRCODE = '42501';
  END IF;

  v_event_type := CASE WHEN p_revoke THEN 'revoked' ELSE 'published' END;
  SELECT event.* INTO v_existing
  FROM public.boarding_counseling_case_summary_events event
  WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.session_id <> p_session_id OR v_existing.actor_user_id <> p_actor_user_id
      OR v_existing.event_type <> v_event_type
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'ID permintaan ringkasan telah dipakai untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true);
  END IF;

  INSERT INTO public.boarding_counseling_case_summary_events (
    tenant_id, session_id, actor_user_id, client_request_id, payload_fingerprint, event_type,
    student_summary_ciphertext, guardian_summary_ciphertext
  ) VALUES (
    p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, p_payload_fingerprint, v_event_type,
    p_student_summary_ciphertext, p_guardian_summary_ciphertext
  );
  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata
  ) VALUES (
    p_tenant_id, p_session_id, p_actor_user_id, gen_random_uuid(),
    CASE WHEN p_revoke THEN 'counseling_summary_revoked' ELSE 'counseling_summary_published' END,
    jsonb_build_object(
      'studentVisible', p_student_summary_ciphertext IS NOT NULL,
      'guardianVisible', p_guardian_summary_ciphertext IS NOT NULL
    )
  );
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false);
END;
$$;

CREATE FUNCTION public.list_boarding_counseling_shared_summaries(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (
  session_id UUID, student_name TEXT, counselor_name TEXT, session_on DATE,
  topic_code TEXT, summary_ciphertext TEXT, published_at TIMESTAMPTZ
)
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_linked_student_id UUID;
  v_audience TEXT;
  v_session_id UUID;
BEGIN
  SELECT lower(btrim(profile.role)), profile.module_permissions,
    CASE WHEN profile.linked_santri_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      THEN profile.linked_santri_id::UUID ELSE NULL END
    INTO v_role, v_permissions, v_linked_student_id
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, ''))
    OR v_role NOT IN ('santri', 'wali_santri')
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling-consent', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.read-counseling-summary', 'false') <> 'true'
    OR (v_role = 'santri' AND v_linked_student_id IS NULL) THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca ringkasan konseling' USING ERRCODE = '42501';
  END IF;
  v_audience := CASE WHEN v_role = 'santri' THEN 'student' ELSE 'guardian' END;

  FOR v_session_id IN
    SELECT latest.session_id
    FROM (
      SELECT DISTINCT ON (event.session_id) event.session_id, event.event_type,
        event.student_summary_ciphertext, event.guardian_summary_ciphertext
      FROM public.boarding_counseling_case_summary_events event
      WHERE event.tenant_id = p_tenant_id
      ORDER BY event.session_id, event.created_at DESC, event.id DESC
    ) latest
    JOIN public.boarding_counseling_sessions session
      ON session.tenant_id = p_tenant_id AND session.id = latest.session_id
    WHERE latest.event_type = 'published'
      AND CASE v_audience WHEN 'student' THEN latest.student_summary_ciphertext IS NOT NULL
        ELSE latest.guardian_summary_ciphertext IS NOT NULL END
      AND CASE v_role
        WHEN 'santri' THEN session.student_id = v_linked_student_id
          AND EXISTS (SELECT 1 FROM public.students student
            WHERE student.tenant_id = p_tenant_id AND student.id = session.student_id)
        ELSE public.guardian_can_access_student(p_tenant_id, p_actor_user_id, session.student_id)
          AND EXISTS (
            SELECT 1 FROM public.boarding_counseling_consent_requests consent
            WHERE consent.tenant_id = p_tenant_id AND consent.consumed_session_id = session.id
              AND consent.selected_guardian_user_id = p_actor_user_id AND consent.status = 'consumed'
          )
      END
  LOOP
    INSERT INTO public.boarding_counseling_events (
      tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata
    ) VALUES (
      p_tenant_id, v_session_id, p_actor_user_id, gen_random_uuid(), 'counseling_summary_read',
      jsonb_build_object('audience', v_audience)
    );
  END LOOP;

  RETURN QUERY
  SELECT session.id, student.name::TEXT, counselor.display_name::TEXT,
    session.session_on, session.topic_code,
    CASE v_audience WHEN 'student' THEN latest.student_summary_ciphertext
      ELSE latest.guardian_summary_ciphertext END,
    latest.created_at
  FROM (
    SELECT DISTINCT ON (event.session_id) event.session_id, event.event_type,
      event.student_summary_ciphertext, event.guardian_summary_ciphertext, event.created_at
    FROM public.boarding_counseling_case_summary_events event
    WHERE event.tenant_id = p_tenant_id
    ORDER BY event.session_id, event.created_at DESC, event.id DESC
  ) latest
  JOIN public.boarding_counseling_sessions session
    ON session.tenant_id = p_tenant_id AND session.id = latest.session_id
  JOIN public.students student ON student.tenant_id = session.tenant_id AND student.id = session.student_id
  JOIN public.profiles counselor ON counselor.tenant_id = session.tenant_id AND counselor.user_id = session.counselor_user_id
  WHERE latest.event_type = 'published'
    AND CASE v_audience WHEN 'student' THEN latest.student_summary_ciphertext IS NOT NULL
      ELSE latest.guardian_summary_ciphertext IS NOT NULL END
    AND CASE v_role
      WHEN 'santri' THEN session.student_id = v_linked_student_id
      ELSE public.guardian_can_access_student(p_tenant_id, p_actor_user_id, session.student_id)
        AND EXISTS (
          SELECT 1 FROM public.boarding_counseling_consent_requests consent
          WHERE consent.tenant_id = p_tenant_id AND consent.consumed_session_id = session.id
            AND consent.selected_guardian_user_id = p_actor_user_id AND consent.status = 'consumed'
        )
    END
  ORDER BY session.session_on DESC, latest.created_at DESC, session.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_case_summaries(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_boarding_counseling_case_summary(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_shared_summaries(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_case_summaries(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_boarding_counseling_case_summary(UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_shared_summaries(UUID, UUID, TEXT) TO service_role;

COMMIT;
