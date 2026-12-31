BEGIN;

-- Private counseling attachments remain off for every existing and new case.
ALTER TABLE public.boarding_counseling_sessions
  ADD COLUMN attachments_enabled BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN public.boarding_counseling_sessions.attachments_enabled IS
  'Explicit per-case opt-in for private counselor attachments. Does not grant note access and defaults off.';
GRANT UPDATE (attachments_enabled) ON TABLE public.boarding_counseling_sessions TO service_role;

CREATE TABLE public.boarding_counseling_attachments (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  session_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  created_by_user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'available')),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
  ciphertext_size INTEGER NOT NULL CHECK (ciphertext_size = file_size + 33),
  ciphertext_sha256 TEXT NOT NULL CHECK (ciphertext_sha256 ~ '^[a-f0-9]{64}$'),
  storage_path TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, session_id, client_request_id),
  FOREIGN KEY (tenant_id, session_id)
    REFERENCES public.boarding_counseling_sessions (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK ((status = 'pending' AND completed_at IS NULL) OR (status = 'available' AND completed_at IS NOT NULL))
);
CREATE INDEX boarding_counseling_attachments_case_idx
  ON public.boarding_counseling_attachments (tenant_id, session_id, created_at, id)
  WHERE status = 'available';
ALTER TABLE public.boarding_counseling_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_attachments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_attachments FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.boarding_counseling_attachments TO service_role;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'erp4-private-counseling-attachments' AND public
  ) THEN
    RAISE EXCEPTION 'Counseling attachment bucket must remain private';
  END IF;
END $$;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('erp4-private-counseling-attachments', 'erp4-private-counseling-attachments', FALSE,
  10485803, ARRAY['application/octet-stream'])
ON CONFLICT (id) DO UPDATE
SET public = FALSE, file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

ALTER TABLE public.boarding_counseling_events
  DROP CONSTRAINT boarding_counseling_events_event_type_check;
ALTER TABLE public.boarding_counseling_events
  ADD CONSTRAINT boarding_counseling_events_event_type_check
  CHECK (event_type IN (
    'session_recorded', 'session_read', 'counselor_assigned', 'counselor_revoked',
    'case_output_policy_changed', 'session_print_requested', 'session_export_requested',
    'case_attachment_policy_changed', 'session_attachment_uploaded', 'session_attachment_download_requested'
  ));

-- Shared authorization predicate for attachment RPCs. The caller must still
-- check its action permission before returning metadata or bytes.
CREATE FUNCTION public.boarding_counseling_actor_can_read_case(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenants tenant
    JOIN public.profiles actor
      ON actor.tenant_id = tenant.id AND actor.user_id = p_actor_user_id AND actor.status = 'active'
    JOIN public.boarding_counseling_sessions session
      ON session.tenant_id = tenant.id AND session.id = p_session_id
    WHERE tenant.id = p_tenant_id AND tenant.status = 'active'
      AND lower(btrim(actor.role)) = lower(COALESCE(p_expected_role, ''))
      AND lower(btrim(actor.role)) IN ('admin', 'super_admin', 'ustadz')
      AND COALESCE(actor.module_permissions ->> 'boarding', 'false') = 'true'
      AND COALESCE(actor.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
      AND COALESCE(actor.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
      AND COALESCE(actor.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
      AND (
        lower(btrim(actor.role)) IN ('admin', 'super_admin')
        OR session.counselor_user_id = p_actor_user_id
        OR (
          session.case_visibility = 'assigned_counselors'
          AND EXISTS (
            SELECT 1 FROM public.boarding_counseling_case_counselors assignment
            WHERE assignment.tenant_id = session.tenant_id AND assignment.session_id = session.id
              AND assignment.counselor_user_id = p_actor_user_id AND assignment.status = 'active'
          )
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION public.boarding_counseling_actor_can_read_case(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.boarding_counseling_actor_can_read_case(UUID, UUID, UUID, TEXT) TO service_role;

CREATE FUNCTION public.list_boarding_counseling_case_attachment_policy(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (session_id UUID, attachments_enabled BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(btrim(profile.role)), profile.module_permissions INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(COALESCE(p_expected_role, ''))
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz')
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT session.id, session.attachments_enabled
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id
    AND (COALESCE(v_permissions ->> 'boarding.action.read-counseling-attachments', 'false') = 'true'
      OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-attachments', 'false') = 'true')
    AND public.boarding_counseling_actor_can_read_case(p_tenant_id, session.id, p_actor_user_id, p_expected_role)
  ORDER BY session.session_on DESC, session.created_at DESC, session.id DESC;
END;
$$;

CREATE FUNCTION public.set_boarding_counseling_case_attachments_enabled(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_enabled BOOLEAN, p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_permissions JSONB; v_current BOOLEAN; v_event public.boarding_counseling_events%ROWTYPE;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL
    OR p_client_request_id IS NULL OR p_enabled IS NULL
    OR lower(COALESCE(p_expected_role, '')) <> 'ustadz' THEN
    RAISE EXCEPTION 'Pilihan lampiran kasus tidak valid' USING ERRCODE = '22023';
  END IF;
  SELECT profile.module_permissions INTO v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id
    AND profile.status = 'active' AND lower(btrim(profile.role)) = 'ustadz';
  IF v_permissions IS NULL OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-attachments', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin mengelola lampiran kasus konseling tidak aktif' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-attachment-policy:' || p_tenant_id::TEXT || ':' || p_session_id::TEXT, 0
  ));
  SELECT session.attachments_enabled INTO v_current
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id AND session.id = p_session_id
    AND public.boarding_counseling_actor_can_read_case(p_tenant_id, p_session_id, p_actor_user_id, p_expected_role)
    AND (session.counselor_user_id = p_actor_user_id OR EXISTS (
      SELECT 1 FROM public.boarding_counseling_case_counselors assignment
      WHERE assignment.tenant_id = p_tenant_id AND assignment.session_id = p_session_id
        AND assignment.counselor_user_id = p_actor_user_id AND assignment.status = 'active'
    ))
  FOR UPDATE OF session;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kasus tidak ditemukan untuk konselor yang ditugaskan' USING ERRCODE = '42501';
  END IF;
  SELECT event.* INTO v_event FROM public.boarding_counseling_events event
  WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id
    AND event.event_type = 'case_attachment_policy_changed';
  IF FOUND THEN
    IF v_event.session_id <> p_session_id OR v_event.actor_user_id <> p_actor_user_id
      OR v_event.event_metadata -> 'enabled' IS DISTINCT FROM to_jsonb(p_enabled) THEN
      RAISE EXCEPTION 'Kunci permintaan pilihan lampiran digunakan untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', TRUE, 'alreadyApplied', TRUE);
  END IF;
  IF v_current = p_enabled THEN RETURN jsonb_build_object('success', TRUE, 'alreadyApplied', TRUE); END IF;
  UPDATE public.boarding_counseling_sessions SET attachments_enabled = p_enabled
  WHERE tenant_id = p_tenant_id AND id = p_session_id;
  INSERT INTO public.boarding_counseling_events
    (tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata)
  VALUES (p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id,
    'case_attachment_policy_changed', jsonb_build_object('previous', v_current, 'enabled', p_enabled));
  RETURN jsonb_build_object('success', TRUE, 'alreadyApplied', FALSE);
END;
$$;

CREATE FUNCTION public.reserve_boarding_counseling_attachment_upload(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_client_request_id UUID, p_attachment_id UUID, p_content_type TEXT,
  p_file_size INTEGER, p_ciphertext_size INTEGER, p_ciphertext_sha256 TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_permissions JSONB; v_existing public.boarding_counseling_attachments%ROWTYPE;
  v_path TEXT; v_enabled BOOLEAN;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL
    OR p_client_request_id IS NULL OR p_attachment_id IS NULL OR p_attachment_id <> p_client_request_id OR p_content_type IS NULL
    OR p_file_size IS NULL OR p_ciphertext_size IS NULL OR p_ciphertext_sha256 IS NULL
    OR p_content_type NOT IN ('application/pdf', 'image/png', 'image/jpeg')
    OR p_file_size NOT BETWEEN 1 AND 10485760
    OR p_ciphertext_sha256 !~ '^[a-f0-9]{64}$'
    OR lower(COALESCE(p_expected_role, '')) <> 'ustadz' THEN
    RAISE EXCEPTION 'Permintaan lampiran konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF p_ciphertext_size <> p_file_size + 33 THEN
    RAISE EXCEPTION 'Ukuran lampiran terenkripsi tidak sesuai' USING ERRCODE = '22023';
  END IF;
  SELECT profile.module_permissions INTO v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active'
    AND lower(btrim(profile.role)) = lower(p_expected_role);
  IF v_permissions IS NULL OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-attachments', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true'
    OR NOT public.boarding_counseling_actor_can_read_case(p_tenant_id, p_session_id, p_actor_user_id, p_expected_role) THEN
    RAISE EXCEPTION 'Akses lampiran konseling ditolak' USING ERRCODE = '42501';
  END IF;
  SELECT session.attachments_enabled INTO v_enabled
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id AND session.id = p_session_id FOR UPDATE;
  IF NOT FOUND OR NOT v_enabled THEN
    RAISE EXCEPTION 'Lampiran dinonaktifkan untuk kasus ini atau akses telah dicabut' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-attachment-upload:' || p_tenant_id::TEXT || ':' || p_session_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT attachment.* INTO v_existing FROM public.boarding_counseling_attachments attachment
  WHERE attachment.tenant_id = p_tenant_id AND attachment.session_id = p_session_id
    AND attachment.client_request_id = p_client_request_id FOR UPDATE;
  IF FOUND THEN
    IF v_existing.created_by_user_id <> p_actor_user_id OR v_existing.content_type <> p_content_type
      OR v_existing.file_size <> p_file_size OR v_existing.ciphertext_size <> p_ciphertext_size
      OR v_existing.ciphertext_sha256 <> p_ciphertext_sha256 THEN
      RAISE EXCEPTION 'Kunci upload lampiran digunakan untuk isi yang berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('attachmentId', v_existing.id, 'storagePath', v_existing.storage_path,
      'alreadyCompleted', v_existing.status = 'available');
  END IF;
  v_path := p_tenant_id::TEXT || '/' || p_session_id::TEXT || '/' || p_attachment_id::TEXT || '.enc';
  INSERT INTO public.boarding_counseling_attachments
    (id, tenant_id, session_id, client_request_id, created_by_user_id, content_type,
     file_size, ciphertext_size, ciphertext_sha256, storage_path)
  VALUES (p_attachment_id, p_tenant_id, p_session_id, p_client_request_id, p_actor_user_id,
     p_content_type, p_file_size, p_ciphertext_size, p_ciphertext_sha256, v_path);
  RETURN jsonb_build_object('attachmentId', p_attachment_id, 'storagePath', v_path, 'alreadyCompleted', FALSE);
END;
$$;

CREATE FUNCTION public.finalize_boarding_counseling_attachment_upload(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_client_request_id UUID, p_verified_ciphertext_size INTEGER, p_verified_ciphertext_sha256 TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_attachment public.boarding_counseling_attachments%ROWTYPE; v_permissions JSONB; v_enabled BOOLEAN;
BEGIN
  SELECT profile.module_permissions INTO v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id
    AND profile.status = 'active' AND lower(btrim(profile.role)) = lower(COALESCE(p_expected_role, ''));
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL
    OR p_client_request_id IS NULL OR p_verified_ciphertext_size IS NULL OR p_verified_ciphertext_sha256 IS NULL
    OR p_verified_ciphertext_size < 34 OR p_verified_ciphertext_sha256 !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Metadata berkas verifikasi tidak valid' USING ERRCODE = '22023';
  END IF;
  IF v_permissions IS NULL OR lower(COALESCE(p_expected_role, '')) <> 'ustadz'
    OR COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-attachments', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true'
    OR NOT public.boarding_counseling_actor_can_read_case(p_tenant_id, p_session_id, p_actor_user_id, p_expected_role) THEN
    RAISE EXCEPTION 'Akses lampiran konseling ditolak' USING ERRCODE = '42501';
  END IF;
  SELECT session.attachments_enabled INTO v_enabled FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id AND session.id = p_session_id FOR UPDATE;
  IF NOT FOUND OR NOT v_enabled THEN
    RAISE EXCEPTION 'Lampiran dinonaktifkan untuk kasus ini atau akses telah dicabut' USING ERRCODE = '42501';
  END IF;
  SELECT attachment.* INTO v_attachment FROM public.boarding_counseling_attachments attachment
  WHERE attachment.tenant_id = p_tenant_id AND attachment.session_id = p_session_id
    AND attachment.client_request_id = p_client_request_id FOR UPDATE;
  IF NOT FOUND OR v_attachment.created_by_user_id <> p_actor_user_id THEN
    RAISE EXCEPTION 'Reservasi lampiran tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002';
  END IF;
  IF v_attachment.ciphertext_size IS DISTINCT FROM p_verified_ciphertext_size
    OR v_attachment.ciphertext_sha256 IS DISTINCT FROM p_verified_ciphertext_sha256 THEN
    RAISE EXCEPTION 'Berkas privat tidak cocok dengan reservasi upload' USING ERRCODE = '23514';
  END IF;
  IF v_attachment.status = 'available' THEN
    RETURN jsonb_build_object('success', TRUE, 'alreadyApplied', TRUE, 'attachmentId', v_attachment.id);
  END IF;
  UPDATE public.boarding_counseling_attachments
  SET status = 'available', completed_at = now()
  WHERE tenant_id = p_tenant_id AND id = v_attachment.id;
  INSERT INTO public.boarding_counseling_events
    (tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata)
  VALUES (p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, 'session_attachment_uploaded',
    jsonb_build_object('attachmentId', v_attachment.id));
  RETURN jsonb_build_object('success', TRUE, 'alreadyApplied', FALSE, 'attachmentId', v_attachment.id);
END;
$$;

CREATE FUNCTION public.list_boarding_counseling_attachments(
  p_tenant_id UUID, p_session_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (attachment_id UUID, content_type TEXT, file_size INTEGER, created_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE v_permissions JSONB;
BEGIN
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
  RETURN QUERY
  SELECT attachment.id, attachment.content_type, attachment.file_size, attachment.created_at
  FROM public.boarding_counseling_attachments attachment
  JOIN public.boarding_counseling_sessions session
    ON session.tenant_id = attachment.tenant_id AND session.id = attachment.session_id
  WHERE attachment.tenant_id = p_tenant_id AND attachment.session_id = p_session_id
    AND attachment.status = 'available' AND session.attachments_enabled
  ORDER BY attachment.created_at, attachment.id;
END;
$$;

CREATE FUNCTION public.read_boarding_counseling_attachment(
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
  WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id
  FOR UPDATE;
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

REVOKE ALL ON FUNCTION public.list_boarding_counseling_case_attachment_policy(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_boarding_counseling_case_attachments_enabled(UUID, UUID, UUID, TEXT, BOOLEAN, UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_boarding_counseling_attachment_upload(UUID, UUID, UUID, TEXT, UUID, UUID, TEXT, INTEGER, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_boarding_counseling_attachment_upload(UUID, UUID, UUID, TEXT, UUID, INTEGER, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_attachments(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.read_boarding_counseling_attachment(UUID, UUID, UUID, UUID, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_case_attachment_policy(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_boarding_counseling_case_attachments_enabled(UUID, UUID, UUID, TEXT, BOOLEAN, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_boarding_counseling_attachment_upload(UUID, UUID, UUID, TEXT, UUID, UUID, TEXT, INTEGER, INTEGER, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_boarding_counseling_attachment_upload(UUID, UUID, UUID, TEXT, UUID, INTEGER, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_attachments(UUID, UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.read_boarding_counseling_attachment(UUID, UUID, UUID, UUID, TEXT, UUID) TO service_role;

COMMIT;
