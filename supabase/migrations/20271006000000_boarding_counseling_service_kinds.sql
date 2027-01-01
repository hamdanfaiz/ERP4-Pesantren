-- Preserve the existing single-student consent and encrypted-session flows while
-- classifying individual counseling, mediation notes, and home visits.
BEGIN;

CREATE TABLE public.boarding_counseling_service_kind_links (
  tenant_id UUID NOT NULL,
  consent_request_id UUID NOT NULL,
  session_id UUID,
  service_kind TEXT NOT NULL CHECK (service_kind IN ('individual', 'mediation', 'home_visit')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, consent_request_id),
  UNIQUE (tenant_id, session_id),
  FOREIGN KEY (tenant_id, consent_request_id)
    REFERENCES public.boarding_counseling_consent_requests (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, session_id)
    REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX boarding_counseling_service_kind_links_session_idx
  ON public.boarding_counseling_service_kind_links (tenant_id, session_id)
  WHERE session_id IS NOT NULL;
CREATE TRIGGER boarding_counseling_service_kind_links_set_updated_at
  BEFORE UPDATE ON public.boarding_counseling_service_kind_links
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.boarding_counseling_service_kind_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_service_kind_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_service_kind_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.boarding_counseling_service_kind_links TO service_role;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_typed_consent_request(
  p_tenant_id UUID, p_student_id UUID, p_guardian_user_id UUID, p_session_on DATE, p_scheduled_at TIMESTAMPTZ,
  p_topic_code TEXT, p_follow_up_on DATE, p_actor_user_id UUID, p_expected_role TEXT,
  p_session_client_request_id UUID, p_case_visibility TEXT, p_assigned_counselor_user_ids UUID[],
  p_consent_text_version TEXT, p_service_kind TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_result JSONB;
  v_request_id UUID;
  v_existing_kind TEXT;
  v_already_applied BOOLEAN;
  v_has_link BOOLEAN := false;
BEGIN
  IF p_service_kind IS NULL OR p_service_kind NOT IN ('individual', 'mediation', 'home_visit') THEN
    RAISE EXCEPTION 'Jenis layanan konseling tidak valid' USING ERRCODE = '22023';
  END IF;

  v_result := public.create_boarding_counseling_consent_request(
    p_tenant_id, p_student_id, p_guardian_user_id, p_session_on, p_scheduled_at,
    p_topic_code, p_follow_up_on, p_actor_user_id, p_expected_role,
    p_session_client_request_id, p_case_visibility, p_assigned_counselor_user_ids,
    p_consent_text_version
  );
  IF v_result IS NULL OR v_result->>'success' IS DISTINCT FROM 'true' THEN
    RETURN v_result;
  END IF;

  v_request_id := NULLIF(v_result->>'requestId', '')::UUID;
  v_already_applied := COALESCE((v_result->>'alreadyApplied')::BOOLEAN, false);
  IF v_request_id IS NULL THEN
    RAISE EXCEPTION 'ID permintaan persetujuan tidak tersedia' USING ERRCODE = 'P0001';
  END IF;

  SELECT link.service_kind INTO v_existing_kind
  FROM public.boarding_counseling_service_kind_links link
  WHERE link.tenant_id = p_tenant_id AND link.consent_request_id = v_request_id;
  v_has_link := FOUND;
  IF v_has_link THEN
    IF v_existing_kind IS DISTINCT FROM p_service_kind THEN
      RAISE EXCEPTION 'ID permintaan persetujuan sudah digunakan untuk jenis layanan berbeda' USING ERRCODE = '23505';
    END IF;
  ELSE
    IF v_already_applied AND p_service_kind <> 'individual' THEN
      RAISE EXCEPTION 'Permintaan lama tanpa jenis layanan tidak dapat dipakai untuk mediasi atau kunjungan rumah; buat permintaan baru' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.boarding_counseling_service_kind_links (tenant_id, consent_request_id, service_kind)
    VALUES (p_tenant_id, v_request_id, p_service_kind);
  END IF;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_typed_session(
  p_tenant_id UUID, p_student_id UUID, p_session_on DATE, p_topic_code TEXT,
  p_note_ciphertext TEXT, p_follow_up_on DATE, p_payload_fingerprint TEXT,
  p_actor_user_id UUID, p_expected_role TEXT, p_client_request_id UUID,
  p_case_visibility TEXT, p_assigned_counselor_ids UUID[], p_service_kind TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_request_id UUID;
  v_session_id UUID;
  v_result JSONB;
  v_existing_kind TEXT;
  v_has_link BOOLEAN := false;
BEGIN
  IF p_service_kind IS NULL OR p_service_kind NOT IN ('individual', 'mediation', 'home_visit') THEN
    RAISE EXCEPTION 'Jenis layanan konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  SELECT request.id INTO v_request_id
  FROM public.boarding_counseling_consent_requests request
  WHERE request.tenant_id = p_tenant_id
    AND request.session_client_request_id = p_client_request_id
  FOR UPDATE;
  IF v_request_id IS NULL THEN
    RAISE EXCEPTION 'Permintaan persetujuan untuk sesi tidak ditemukan' USING ERRCODE = '42501';
  END IF;

  SELECT link.service_kind INTO v_existing_kind
  FROM public.boarding_counseling_service_kind_links link
  WHERE link.tenant_id = p_tenant_id AND link.consent_request_id = v_request_id;
  v_has_link := FOUND;
  IF v_has_link AND v_existing_kind IS DISTINCT FROM p_service_kind THEN
    RAISE EXCEPTION 'Jenis layanan sesi berbeda dari permintaan yang disetujui' USING ERRCODE = '23514';
  ELSIF NOT v_has_link AND p_service_kind <> 'individual' THEN
    RAISE EXCEPTION 'Permintaan lama tanpa jenis layanan tidak dapat dipakai untuk mediasi atau kunjungan rumah' USING ERRCODE = '23514';
  END IF;

  v_result := public.create_boarding_counseling_session_with_selected_counselors(
    p_tenant_id, p_student_id, p_session_on, p_topic_code, p_note_ciphertext,
    p_follow_up_on, p_payload_fingerprint, p_actor_user_id, p_expected_role,
    p_client_request_id, p_case_visibility, p_assigned_counselor_ids
  );
  IF v_result IS NULL OR v_result->>'success' IS DISTINCT FROM 'true' THEN
    RETURN v_result;
  END IF;
  v_session_id := NULLIF(v_result->>'sessionId', '')::UUID;
  IF v_session_id IS NULL THEN
    RAISE EXCEPTION 'ID sesi konseling tidak tersedia' USING ERRCODE = 'P0001';
  END IF;

  IF v_has_link THEN
    UPDATE public.boarding_counseling_service_kind_links link
    SET session_id = v_session_id
    WHERE link.tenant_id = p_tenant_id AND link.consent_request_id = v_request_id
      AND link.service_kind = p_service_kind
      AND (link.session_id IS NULL OR link.session_id = v_session_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sesi sudah tertaut pada permintaan berbeda' USING ERRCODE = '23505';
    END IF;
  ELSE
    INSERT INTO public.boarding_counseling_service_kind_links (
      tenant_id, consent_request_id, session_id, service_kind
    ) VALUES (p_tenant_id, v_request_id, v_session_id, 'individual');
  END IF;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_request_service_kinds(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (request_id UUID, service_kind TEXT)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN QUERY
  SELECT link.consent_request_id, link.service_kind
  FROM public.boarding_counseling_service_kind_links link
  JOIN public.list_boarding_counseling_consent_requests(
    p_tenant_id, p_actor_user_id, p_expected_role
  ) allowed ON allowed.request_id = link.consent_request_id
  WHERE link.tenant_id = p_tenant_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_session_service_kinds(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (session_id UUID, service_kind TEXT)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN QUERY
  SELECT link.session_id, link.service_kind
  FROM public.boarding_counseling_service_kind_links link
  JOIN public.list_boarding_counseling_sessions(
    p_tenant_id, p_actor_user_id, p_expected_role
  ) allowed ON allowed.session_id = link.session_id
  WHERE link.tenant_id = p_tenant_id AND link.session_id IS NOT NULL;
END;
$$;

COMMENT ON TABLE public.boarding_counseling_service_kind_links IS
  'Server-only service-kind metadata linked to the existing per-student consent and encrypted counseling-session workflow. Mediation notes are per student; this table does not create group access.';
COMMENT ON COLUMN public.boarding_counseling_service_kind_links.service_kind IS
  'individual, mediation, or home_visit; visibility remains governed by the linked consent request and session policies.';

REVOKE ALL ON FUNCTION public.create_boarding_counseling_typed_consent_request(UUID, UUID, UUID, DATE, TIMESTAMPTZ, TEXT, DATE, UUID, TEXT, UUID, TEXT, UUID[], TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_boarding_counseling_typed_session(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID, TEXT, UUID[], TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_request_service_kinds(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_session_service_kinds(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_typed_consent_request(UUID, UUID, UUID, DATE, TIMESTAMPTZ, TEXT, DATE, UUID, TEXT, UUID, TEXT, UUID[], TEXT, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_typed_session(UUID, UUID, DATE, TEXT, TEXT, DATE, TEXT, UUID, TEXT, UUID, TEXT, UUID[], TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_request_service_kinds(UUID, UUID, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_session_service_kinds(UUID, UUID, TEXT)
  TO service_role;

COMMIT;
