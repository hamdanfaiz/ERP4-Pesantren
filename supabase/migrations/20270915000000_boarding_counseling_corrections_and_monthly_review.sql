-- Append-only encrypted counseling corrections and metadata-only monthly access reviews.
BEGIN;

CREATE TABLE public.boarding_counseling_session_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  session_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  correction_ciphertext TEXT NOT NULL CHECK (
    correction_ciphertext ~ '^v1:[0-9a-f]+$'
    AND length(correction_ciphertext) BETWEEN 61 AND 12059
  ),
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, session_id)
    REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX boarding_counseling_session_corrections_case_idx
  ON public.boarding_counseling_session_corrections (tenant_id, session_id, created_at, id);
ALTER TABLE public.boarding_counseling_session_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_session_corrections FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_session_corrections FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_session_corrections TO service_role;

CREATE TABLE public.boarding_counseling_monthly_access_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  reviewer_user_id UUID NOT NULL,
  review_month DATE NOT NULL CHECK (EXTRACT(DAY FROM review_month) = 1),
  event_counts JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(event_counts) = 'object'),
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, reviewer_user_id, review_month),
  FOREIGN KEY (tenant_id, reviewer_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX boarding_counseling_monthly_access_reviews_recent_idx
  ON public.boarding_counseling_monthly_access_reviews (tenant_id, review_month DESC, reviewed_at DESC);
ALTER TABLE public.boarding_counseling_monthly_access_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_monthly_access_reviews FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_monthly_access_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_monthly_access_reviews TO service_role;

CREATE FUNCTION public.reject_boarding_counseling_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'Catatan koreksi dan tinjauan akses bersifat append-only' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER boarding_counseling_corrections_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_counseling_session_corrections
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_counseling_append_only_mutation();
CREATE TRIGGER boarding_counseling_access_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.boarding_counseling_monthly_access_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_boarding_counseling_append_only_mutation();

ALTER TABLE public.boarding_counseling_events
  DROP CONSTRAINT boarding_counseling_events_event_type_check;
ALTER TABLE public.boarding_counseling_events
  ADD CONSTRAINT boarding_counseling_events_event_type_check
  CHECK (event_type IN (
    'session_recorded', 'session_read', 'counselor_assigned', 'counselor_revoked',
    'case_output_policy_changed', 'session_print_requested', 'session_export_requested',
    'case_attachment_policy_changed', 'session_attachment_uploaded', 'session_attachment_download_requested',
    'session_correction_recorded', 'session_correction_read'
  ));

CREATE FUNCTION public.record_boarding_counseling_session_correction(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_correction_ciphertext TEXT, p_payload_fingerprint TEXT, p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_existing public.boarding_counseling_session_corrections%ROWTYPE;
  v_correction_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR p_correction_ciphertext IS NULL OR p_correction_ciphertext !~ '^v1:[0-9a-f]+$'
    OR length(p_correction_ciphertext) NOT BETWEEN 61 AND 12059
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Data koreksi konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, ''))
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.correct-counseling', 'false') <> 'true'
    OR NOT public.boarding_counseling_actor_can_read_case(p_tenant_id, p_session_id, p_actor_user_id, p_expected_role) THEN
    RAISE EXCEPTION 'Akses koreksi kasus konseling ditolak' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-correction:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT correction.* INTO v_existing
  FROM public.boarding_counseling_session_corrections correction
  WHERE correction.tenant_id = p_tenant_id AND correction.client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_existing.session_id IS DISTINCT FROM p_session_id
      OR v_existing.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'ID permintaan koreksi sudah dipakai untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true, 'correctionId', v_existing.id);
  END IF;

  INSERT INTO public.boarding_counseling_session_corrections (
    tenant_id, session_id, actor_user_id, client_request_id, correction_ciphertext, payload_fingerprint
  ) VALUES (
    p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, p_correction_ciphertext, p_payload_fingerprint
  ) RETURNING id INTO v_correction_id;
  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type
  ) VALUES (p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, 'session_correction_recorded');
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'correctionId', v_correction_id);
END;
$$;

CREATE FUNCTION public.list_boarding_counseling_session_corrections(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (correction_id UUID, actor_user_id UUID, actor_name TEXT, correction_ciphertext TEXT, created_at TIMESTAMPTZ)
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_permissions JSONB;
  v_correction_id UUID;
BEGIN
  SELECT profile.module_permissions INTO v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active'
    AND lower(btrim(profile.role)) = lower(COALESCE(p_expected_role, ''));
  IF v_permissions IS NULL
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true'
    OR NOT public.boarding_counseling_actor_can_read_case(p_tenant_id, p_session_id, p_actor_user_id, p_expected_role) THEN
    RAISE EXCEPTION 'Akses riwayat koreksi kasus konseling ditolak' USING ERRCODE = '42501';
  END IF;
  FOR v_correction_id IN
    SELECT correction.id FROM public.boarding_counseling_session_corrections correction
    WHERE correction.tenant_id = p_tenant_id AND correction.session_id = p_session_id
    ORDER BY correction.created_at, correction.id
  LOOP
    INSERT INTO public.boarding_counseling_events (
      tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata
    ) VALUES (p_tenant_id, p_session_id, p_actor_user_id, gen_random_uuid(), 'session_correction_read',
      jsonb_build_object('correctionId', v_correction_id));
  END LOOP;
  RETURN QUERY
  SELECT correction.id, correction.actor_user_id, profile.display_name::TEXT,
    correction.correction_ciphertext, correction.created_at
  FROM public.boarding_counseling_session_corrections correction
  JOIN public.profiles profile ON profile.tenant_id = correction.tenant_id AND profile.user_id = correction.actor_user_id
  WHERE correction.tenant_id = p_tenant_id AND correction.session_id = p_session_id
  ORDER BY correction.created_at, correction.id;
END;
$$;

CREATE FUNCTION public.list_boarding_counseling_monthly_access_reviews(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (review_month DATE, reviewer_user_id UUID, reviewer_name TEXT, event_counts JSONB, reviewed_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, '')) OR v_role NOT IN ('admin', 'super_admin')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.review-counseling-access', 'false') <> 'true'
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active') THEN
    RAISE EXCEPTION 'Izin tinjauan akses konseling ditolak' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT review.review_month, review.reviewer_user_id, profile.display_name::TEXT,
    review.event_counts, review.reviewed_at
  FROM public.boarding_counseling_monthly_access_reviews review
  JOIN public.profiles profile ON profile.tenant_id = review.tenant_id AND profile.user_id = review.reviewer_user_id
  WHERE review.tenant_id = p_tenant_id
  ORDER BY review.review_month DESC, review.reviewed_at DESC, review.id DESC
  LIMIT 24;
END;
$$;

CREATE FUNCTION public.list_boarding_counseling_access_events(
  p_tenant_id UUID, p_review_month DATE, p_actor_user_id UUID, p_expected_role TEXT,
  p_offset INTEGER DEFAULT 0, p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_total BIGINT; v_events JSONB;
BEGIN
  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, '')) OR v_role NOT IN ('admin', 'super_admin')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.review-counseling-access', 'false') <> 'true'
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active')
    OR p_review_month IS NULL OR EXTRACT(DAY FROM p_review_month) <> 1
    OR p_review_month >= date_trunc('month', CURRENT_DATE)::DATE
    OR p_offset IS NULL OR p_offset < 0 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Permintaan tinjauan akses tidak valid atau tidak diizinkan' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO v_total
  FROM public.boarding_counseling_events event
  WHERE event.tenant_id = p_tenant_id
    AND event.created_at >= p_review_month::TIMESTAMPTZ
    AND event.created_at < (p_review_month + INTERVAL '1 month')::TIMESTAMPTZ;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', page.event_id, 'eventType', page.event_type,
    'actorName', page.actor_name, 'createdAt', page.created_at
  ) ORDER BY page.created_at DESC, page.event_id DESC), '[]'::JSONB)
  INTO v_events
  FROM (
    SELECT event.id AS event_id, event.event_type, profile.display_name::TEXT AS actor_name, event.created_at
    FROM public.boarding_counseling_events event
    JOIN public.profiles profile ON profile.tenant_id = event.tenant_id AND profile.user_id = event.actor_user_id
    WHERE event.tenant_id = p_tenant_id
      AND event.created_at >= p_review_month::TIMESTAMPTZ
      AND event.created_at < (p_review_month + INTERVAL '1 month')::TIMESTAMPTZ
    ORDER BY event.created_at DESC, event.id DESC
    LIMIT p_limit OFFSET p_offset
  ) page;
  RETURN jsonb_build_object('totalCount', v_total, 'events', v_events);
END;
$$;

CREATE FUNCTION public.record_boarding_counseling_monthly_access_review(
  p_tenant_id UUID, p_review_month DATE, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_counts JSONB;
  v_existing public.boarding_counseling_monthly_access_reviews%ROWTYPE;
  v_review_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_review_month IS NULL
    OR EXTRACT(DAY FROM p_review_month) <> 1
    OR p_review_month >= date_trunc('month', CURRENT_DATE)::DATE THEN
    RAISE EXCEPTION 'Pilih bulan kalender yang sudah berakhir untuk ditinjau' USING ERRCODE = '22023';
  END IF;
  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, '')) OR v_role NOT IN ('admin', 'super_admin')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.review-counseling-access', 'false') <> 'true'
    OR NOT EXISTS (SELECT 1 FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active') THEN
    RAISE EXCEPTION 'Izin tinjauan akses konseling ditolak' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-access-review:' || p_tenant_id::TEXT || ':' || p_actor_user_id::TEXT || ':' || p_review_month::TEXT, 0
  ));
  SELECT jsonb_object_agg(counts.event_type, counts.event_count ORDER BY counts.event_type)
  INTO v_counts
  FROM (
    SELECT event.event_type, count(*)::INTEGER AS event_count
    FROM public.boarding_counseling_events event
    WHERE event.tenant_id = p_tenant_id
      AND event.created_at >= p_review_month::TIMESTAMPTZ
      AND event.created_at < (p_review_month + INTERVAL '1 month')::TIMESTAMPTZ
    GROUP BY event.event_type
  ) counts;
  v_counts := COALESCE(v_counts, '{}'::JSONB);
  SELECT review.* INTO v_existing FROM public.boarding_counseling_monthly_access_reviews review
  WHERE review.tenant_id = p_tenant_id AND review.reviewer_user_id = p_actor_user_id
    AND review.review_month = p_review_month;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true, 'reviewId', v_existing.id,
      'reviewMonth', v_existing.review_month, 'eventCounts', v_existing.event_counts, 'reviewedAt', v_existing.reviewed_at);
  END IF;
  INSERT INTO public.boarding_counseling_monthly_access_reviews (
    tenant_id, reviewer_user_id, review_month, event_counts
  ) VALUES (p_tenant_id, p_actor_user_id, p_review_month, v_counts)
  RETURNING id INTO v_review_id;
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false, 'reviewId', v_review_id,
    'reviewMonth', p_review_month, 'eventCounts', v_counts, 'reviewedAt', now());
END;
$$;

REVOKE ALL ON FUNCTION public.reject_boarding_counseling_append_only_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_boarding_counseling_session_correction(UUID, UUID, UUID, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_session_corrections(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_monthly_access_reviews(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_access_events(UUID, DATE, UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_boarding_counseling_monthly_access_review(UUID, DATE, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_boarding_counseling_session_correction(UUID, UUID, UUID, TEXT, TEXT, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_session_corrections(UUID, UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_monthly_access_reviews(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_access_events(UUID, DATE, UUID, TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_boarding_counseling_monthly_access_review(UUID, DATE, UUID, TEXT) TO service_role;

COMMENT ON TABLE public.boarding_counseling_session_corrections IS
  'Append-only corrections to confidential counseling notes; reason and replacement text are encrypted by the trusted application server.';
COMMENT ON TABLE public.boarding_counseling_monthly_access_reviews IS
  'Append-only metadata snapshots confirming monthly review of counseling access events; contains event counts only, no note content or session identifiers.';
COMMENT ON FUNCTION public.record_boarding_counseling_session_correction(UUID, UUID, UUID, TEXT, TEXT, TEXT, UUID) IS
  'Adds an encrypted correction without changing the original counseling note; only an authorized tenant Admin/SuperAdmin or explicit case counselor may append.';
COMMENT ON FUNCTION public.record_boarding_counseling_monthly_access_review(UUID, DATE, UUID, TEXT) IS
  'Captures counts of tenant counseling audit event types for one closed calendar month; Admin/SuperAdmin only.';

COMMIT;
