-- Cross-student mediation BAP. Reuses each student's already-consented,
-- encrypted mediation session; raw BAP text remains separately encrypted.
BEGIN;

CREATE TABLE public.boarding_counseling_mediation_baps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  recorded_by_user_id UUID NOT NULL,
  session_on DATE NOT NULL,
  outcome_code TEXT NOT NULL CHECK (outcome_code IN ('agreement', 'follow_up', 'referred', 'unresolved')),
  follow_up_on DATE,
  note_ciphertext TEXT NOT NULL CHECK (
    note_ciphertext ~ '^v1:[0-9a-f]+$' AND length(note_ciphertext) BETWEEN 61 AND 10059
  ),
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, recorded_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK (follow_up_on IS NULL OR follow_up_on >= session_on)
);

CREATE TABLE public.boarding_counseling_mediation_bap_participants (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  mediation_bap_id UUID NOT NULL,
  session_id UUID NOT NULL,
  student_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, mediation_bap_id, session_id),
  UNIQUE (tenant_id, session_id),
  UNIQUE (tenant_id, mediation_bap_id, student_id),
  FOREIGN KEY (tenant_id, mediation_bap_id)
    REFERENCES public.boarding_counseling_mediation_baps (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, session_id)
    REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, student_id)
    REFERENCES public.students (tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX boarding_counseling_mediation_baps_tenant_date_idx
  ON public.boarding_counseling_mediation_baps (tenant_id, session_on DESC, created_at DESC);
CREATE INDEX boarding_counseling_mediation_bap_participants_student_idx
  ON public.boarding_counseling_mediation_bap_participants (tenant_id, student_id, created_at DESC);

ALTER TABLE public.boarding_counseling_mediation_baps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_mediation_baps FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_mediation_bap_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_mediation_bap_participants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_mediation_baps,
  public.boarding_counseling_mediation_bap_participants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_mediation_baps,
  public.boarding_counseling_mediation_bap_participants TO service_role;

CREATE TRIGGER boarding_counseling_mediation_baps_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_counseling_mediation_baps
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_counseling_append_only_mutation();
CREATE TRIGGER boarding_counseling_mediation_bap_participants_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_counseling_mediation_bap_participants
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_counseling_append_only_mutation();

ALTER TABLE public.boarding_counseling_events
  DROP CONSTRAINT boarding_counseling_events_event_type_check;
ALTER TABLE public.boarding_counseling_events
  ADD CONSTRAINT boarding_counseling_events_event_type_check
  CHECK (event_type IN (
    'session_recorded', 'session_read', 'counselor_assigned', 'counselor_revoked',
    'case_output_policy_changed', 'session_print_requested', 'session_export_requested',
    'case_attachment_policy_changed', 'session_attachment_uploaded', 'session_attachment_download_requested',
    'session_correction_recorded', 'session_correction_read',
    'counseling_summary_published', 'counseling_summary_revoked', 'counseling_summary_read',
    'mediation_bap_recorded', 'mediation_bap_read'
  ));

CREATE FUNCTION public.create_boarding_counseling_mediation_bap(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_session_ids UUID[],
  p_session_on DATE,
  p_outcome_code TEXT,
  p_follow_up_on DATE,
  p_note_ciphertext TEXT,
  p_payload_fingerprint TEXT,
  p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_session_count INTEGER;
  v_student_count INTEGER;
  v_existing public.boarding_counseling_mediation_baps%ROWTYPE;
  v_bap_id UUID;
  v_session_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_session_on IS NULL
    OR p_client_request_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz')
    OR p_session_ids IS NULL OR cardinality(p_session_ids) NOT BETWEEN 2 AND 12
    OR array_position(p_session_ids, NULL::UUID) IS NOT NULL
    OR (SELECT count(DISTINCT item.session_id) FROM unnest(p_session_ids) item(session_id)) <> cardinality(p_session_ids)
    OR p_outcome_code IS NULL OR p_outcome_code NOT IN ('agreement', 'follow_up', 'referred', 'unresolved')
    OR (p_follow_up_on IS NOT NULL AND p_follow_up_on < p_session_on)
    OR p_note_ciphertext IS NULL OR p_note_ciphertext !~ '^v1:[0-9a-f]+$'
    OR length(p_note_ciphertext) NOT BETWEEN 61 AND 10059
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Data berita acara mediasi tidak valid' USING ERRCODE = '22023';
  END IF;

  SELECT lower(btrim(profile.role)), profile.module_permissions
    INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz')
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.record-counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Akun tidak diizinkan mencatat berita acara mediasi' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-mediation-bap:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing
  FROM public.boarding_counseling_mediation_baps bap
  WHERE bap.tenant_id = p_tenant_id AND bap.client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.recorded_by_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'ID permintaan berita acara telah digunakan untuk isi berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true, 'mediationBapId', v_existing.id);
  END IF;

  SELECT count(*)::INTEGER, count(DISTINCT session.student_id)::INTEGER
    INTO v_session_count, v_student_count
  FROM unnest(p_session_ids) requested(session_id)
  JOIN public.boarding_counseling_sessions session
    ON session.tenant_id = p_tenant_id AND session.id = requested.session_id
  JOIN public.boarding_counseling_service_kind_links kind
    ON kind.tenant_id = session.tenant_id AND kind.session_id = session.id AND kind.service_kind = 'mediation'
  JOIN public.boarding_counseling_consent_requests consent
    ON consent.tenant_id = session.tenant_id AND consent.id = kind.consent_request_id
    AND consent.consumed_session_id = session.id AND consent.status = 'consumed'
    AND consent.student_decision = 'approved' AND consent.guardian_decision = 'approved'
  WHERE session.session_on = p_session_on
    AND (
      v_role IN ('admin', 'super_admin')
      OR session.counselor_user_id = p_actor_user_id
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
    );
  IF v_session_count <> cardinality(p_session_ids) OR v_student_count <> cardinality(p_session_ids) THEN
    RAISE EXCEPTION 'Pilih sesi mediasi berbeda pada tanggal yang sama dan hanya untuk kasus yang dapat dibaca akun ini' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.boarding_counseling_mediation_bap_participants participant
    WHERE participant.tenant_id = p_tenant_id AND participant.session_id = ANY(p_session_ids)
  ) THEN
    RAISE EXCEPTION 'Sesi mediasi sudah terhubung ke berita acara lain' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.boarding_counseling_mediation_baps (
    tenant_id, recorded_by_user_id, session_on, outcome_code, follow_up_on,
    note_ciphertext, client_request_id, payload_fingerprint
  ) VALUES (
    p_tenant_id, p_actor_user_id, p_session_on, p_outcome_code, p_follow_up_on,
    p_note_ciphertext, p_client_request_id, p_payload_fingerprint
  ) RETURNING id INTO v_bap_id;

  INSERT INTO public.boarding_counseling_mediation_bap_participants (
    tenant_id, mediation_bap_id, session_id, student_id
  )
  SELECT p_tenant_id, v_bap_id, session.id, session.student_id
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id AND session.id = ANY(p_session_ids);

  FOREACH v_session_id IN ARRAY p_session_ids LOOP
    INSERT INTO public.boarding_counseling_events (
      tenant_id, session_id, actor_user_id, client_request_id, event_type
    ) VALUES (p_tenant_id, v_session_id, p_actor_user_id, gen_random_uuid(), 'mediation_bap_recorded');
  END LOOP;
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'mediationBapId', v_bap_id);
END;
$$;

CREATE FUNCTION public.list_boarding_counseling_mediation_baps(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (
  mediation_bap_id UUID,
  recorded_by_user_id UUID,
  recorded_by_name TEXT,
  session_on DATE,
  outcome_code TEXT,
  follow_up_on DATE,
  note_ciphertext TEXT,
  created_at TIMESTAMPTZ,
  participants JSONB
)
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_bap_id UUID;
  v_session_id UUID;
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
    RAISE EXCEPTION 'Akun tidak dapat membaca berita acara mediasi' USING ERRCODE = '42501';
  END IF;

  FOR v_session_id IN
    SELECT participant.session_id
    FROM public.boarding_counseling_mediation_bap_participants participant
    JOIN public.boarding_counseling_mediation_baps bap
      ON bap.tenant_id = participant.tenant_id AND bap.id = participant.mediation_bap_id
    JOIN public.boarding_counseling_sessions session
      ON session.tenant_id = participant.tenant_id AND session.id = participant.session_id
    WHERE participant.tenant_id = p_tenant_id
      AND (v_role IN ('admin', 'super_admin') OR NOT EXISTS (
        SELECT 1
        FROM public.boarding_counseling_mediation_bap_participants hidden_participant
        JOIN public.boarding_counseling_sessions hidden_session
          ON hidden_session.tenant_id = hidden_participant.tenant_id
          AND hidden_session.id = hidden_participant.session_id
        WHERE hidden_participant.tenant_id = bap.tenant_id
          AND hidden_participant.mediation_bap_id = bap.id
          AND hidden_session.counselor_user_id <> p_actor_user_id
          AND NOT EXISTS (
            SELECT 1 FROM public.boarding_counseling_case_counselors assignment
            JOIN public.profiles counselor
              ON counselor.tenant_id = assignment.tenant_id AND counselor.user_id = assignment.counselor_user_id
            WHERE assignment.tenant_id = p_tenant_id AND assignment.session_id = hidden_session.id
              AND assignment.counselor_user_id = p_actor_user_id AND assignment.status = 'active'
              AND counselor.status = 'active' AND lower(btrim(counselor.role)) = 'ustadz'
              AND COALESCE(counselor.module_permissions ->> 'boarding', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
          )
      ))
  LOOP
    INSERT INTO public.boarding_counseling_events (
      tenant_id, session_id, actor_user_id, client_request_id, event_type
    ) VALUES (p_tenant_id, v_session_id, p_actor_user_id, gen_random_uuid(), 'mediation_bap_read');
  END LOOP;

  RETURN QUERY
  SELECT bap.id, bap.recorded_by_user_id, recorder.display_name::TEXT, bap.session_on,
    bap.outcome_code, bap.follow_up_on, bap.note_ciphertext, bap.created_at,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'sessionId', participant.session_id,
        'studentId', participant.student_id,
        'studentName', student.name
      ) ORDER BY student.name, participant.student_id)
      FROM public.boarding_counseling_mediation_bap_participants participant
      JOIN public.students student
        ON student.tenant_id = participant.tenant_id AND student.id = participant.student_id
      WHERE participant.tenant_id = bap.tenant_id AND participant.mediation_bap_id = bap.id
    ), '[]'::JSONB)
  FROM public.boarding_counseling_mediation_baps bap
  JOIN public.profiles recorder
    ON recorder.tenant_id = bap.tenant_id AND recorder.user_id = bap.recorded_by_user_id
  WHERE bap.tenant_id = p_tenant_id
    AND (v_role IN ('admin', 'super_admin') OR NOT EXISTS (
        SELECT 1
        FROM public.boarding_counseling_mediation_bap_participants participant
        JOIN public.boarding_counseling_sessions session
          ON session.tenant_id = participant.tenant_id AND session.id = participant.session_id
        WHERE participant.tenant_id = bap.tenant_id AND participant.mediation_bap_id = bap.id
          AND session.counselor_user_id <> p_actor_user_id
          AND NOT EXISTS (
            SELECT 1 FROM public.boarding_counseling_case_counselors assignment
            JOIN public.profiles counselor
              ON counselor.tenant_id = assignment.tenant_id AND counselor.user_id = assignment.counselor_user_id
            WHERE assignment.tenant_id = p_tenant_id AND assignment.session_id = session.id
              AND assignment.counselor_user_id = p_actor_user_id AND assignment.status = 'active'
              AND counselor.status = 'active' AND lower(btrim(counselor.role)) = 'ustadz'
              AND COALESCE(counselor.module_permissions ->> 'boarding', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
              AND COALESCE(counselor.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
          )
      ))
  ORDER BY bap.session_on DESC, bap.created_at DESC, bap.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.create_boarding_counseling_mediation_bap(UUID, UUID, TEXT, UUID[], DATE, TEXT, DATE, TEXT, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_mediation_baps(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_mediation_bap(UUID, UUID, TEXT, UUID[], DATE, TEXT, DATE, TEXT, TEXT, UUID)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_mediation_baps(UUID, UUID, TEXT)
  TO service_role;

COMMENT ON TABLE public.boarding_counseling_mediation_baps IS
  'Append-only encrypted cross-student mediation record. Each participant links to a separately consented and encrypted mediation session; direct browser access is denied.';
COMMENT ON TABLE public.boarding_counseling_mediation_bap_participants IS
  'Participant links only; access is exposed by the authorized BAP RPC, never as a direct table grant.';

COMMIT;
