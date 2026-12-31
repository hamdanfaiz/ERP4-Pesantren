-- Keep attachment download retries within service_role's least-privilege grants,
-- and order append-only summary events by a generated sequence rather than a
-- transaction timestamp plus random UUID.
BEGIN;

ALTER TABLE public.boarding_counseling_case_summary_events
  ADD COLUMN event_sequence BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE;
DROP INDEX public.boarding_counseling_case_summary_events_latest_idx;
CREATE INDEX boarding_counseling_case_summary_events_latest_idx
  ON public.boarding_counseling_case_summary_events (tenant_id, session_id, event_sequence DESC);

CREATE OR REPLACE FUNCTION public.read_boarding_counseling_attachment(
  p_tenant_id UUID, p_session_id UUID, p_attachment_id UUID, p_actor_user_id UUID,
  p_expected_role TEXT, p_client_request_id UUID
)
RETURNS TABLE (content_type TEXT, file_size INTEGER, ciphertext_size INTEGER,
  ciphertext_sha256 TEXT, storage_path TEXT)
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_permissions JSONB; v_attachment public.boarding_counseling_attachments%ROWTYPE;
  v_existing public.boarding_counseling_events%ROWTYPE;
BEGIN
  IF p_client_request_id IS NULL THEN RAISE EXCEPTION 'ID permintaan unduh tidak valid' USING ERRCODE = '22023'; END IF;
  SELECT profile.module_permissions INTO v_permissions FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active'
    AND lower(btrim(profile.role)) = lower(COALESCE(p_expected_role, ''));
  IF v_permissions IS NULL OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR (COALESCE(v_permissions ->> 'boarding.action.read-counseling-attachments', 'false') <> 'true'
      AND COALESCE(v_permissions ->> 'boarding.action.manage-counseling-attachments', 'false') <> 'true')
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true'
    OR NOT public.boarding_counseling_actor_can_read_case(p_tenant_id, p_session_id, p_actor_user_id, p_expected_role) THEN
    RAISE EXCEPTION 'Akses lampiran konseling ditolak' USING ERRCODE = '42501';
  END IF;
  SELECT attachment.* INTO v_attachment
  FROM public.boarding_counseling_attachments attachment
  JOIN public.boarding_counseling_sessions session
    ON session.tenant_id = attachment.tenant_id AND session.id = attachment.session_id
  WHERE attachment.tenant_id = p_tenant_id AND attachment.session_id = p_session_id
    AND attachment.id = p_attachment_id AND attachment.status = 'available' AND session.attachments_enabled
  FOR UPDATE OF attachment;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lampiran tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-download-audit:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT event.* INTO v_existing
  FROM public.boarding_counseling_events event
  WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.session_id IS DISTINCT FROM p_session_id
      OR v_existing.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.event_type <> 'session_attachment_download_requested'
      OR v_existing.event_metadata ->> 'attachmentId' IS DISTINCT FROM p_attachment_id::TEXT THEN
      RAISE EXCEPTION 'Kunci permintaan unduh digunakan untuk tindakan lain' USING ERRCODE = '23505';
    END IF;
  ELSE
    INSERT INTO public.boarding_counseling_events
      (tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata)
    VALUES (p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, 'session_attachment_download_requested',
      jsonb_build_object('attachmentId', p_attachment_id));
  END IF;
  RETURN QUERY SELECT v_attachment.content_type, v_attachment.file_size, v_attachment.ciphertext_size,
    v_attachment.ciphertext_sha256, v_attachment.storage_path;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_case_summaries(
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
    ORDER BY event.session_id, event.event_sequence DESC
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

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_shared_summaries(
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
      ORDER BY event.session_id, event.event_sequence DESC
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
    ORDER BY event.session_id, event.event_sequence DESC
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

COMMIT;
