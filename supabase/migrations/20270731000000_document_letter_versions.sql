BEGIN;

CREATE TABLE public.document_letter_versions (
  tenant_id UUID NOT NULL,
  document_id UUID NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  client_request_id UUID NOT NULL,
  template_code TEXT NOT NULL CHECK (template_code IN ('custom', 'notification', 'invitation', 'assignment')),
  body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 12000),
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, document_id, version),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, document_id) REFERENCES public.document_records(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT,
  CHECK (translate(body, chr(10) || chr(13) || chr(9), '') !~ '[[:cntrl:]]')
);
ALTER TABLE public.document_letter_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_letter_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_letter_versions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.document_letter_versions TO service_role;

CREATE FUNCTION public.read_tenant_document_letter(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT, p_document_id UUID
) RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  d public.document_records%ROWTYPE;
  v public.document_letter_versions%ROWTYPE;
BEGIN
  PERFORM public.assert_tenant_document_actor(p_tenant_id, p_actor_user_id, p_expected_role);
  SELECT * INTO d FROM public.document_records
    WHERE tenant_id = p_tenant_id AND id = p_document_id AND direction = 'outgoing';
  IF NOT FOUND THEN RAISE EXCEPTION 'Surat keluar tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO v FROM public.document_letter_versions
    WHERE tenant_id = p_tenant_id AND document_id = p_document_id ORDER BY version DESC LIMIT 1;
  RETURN jsonb_build_object('documentId', d.id, 'number', d.document_number, 'subject', d.subject,
    'date', d.document_date, 'sender', d.sender_name, 'recipient', d.recipient_name, 'status', d.status,
    'version', coalesce(v.version, 0), 'template', v.template_code, 'body', v.body);
END;
$$;

CREATE FUNCTION public.save_tenant_document_letter(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT, p_document_id UUID,
  p_request_id UUID, p_expected_version INTEGER, p_template TEXT, p_body TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  d public.document_records%ROWTYPE;
  previous public.document_letter_versions%ROWTYPE;
  latest INTEGER;
  clean_body TEXT := btrim(p_body);
BEGIN
  PERFORM public.assert_tenant_document_actor(p_tenant_id, p_actor_user_id, p_expected_role);
  IF p_request_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0
    OR p_template IS NULL OR p_template NOT IN ('custom', 'notification', 'invitation', 'assignment')
    OR clean_body IS NULL OR length(clean_body) NOT BETWEEN 1 AND 12000
    OR translate(clean_body, chr(10) || chr(13) || chr(9), '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Isi atau templat surat tidak valid' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO d FROM public.document_records
    WHERE tenant_id = p_tenant_id AND id = p_document_id AND direction = 'outgoing' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Surat keluar tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO previous FROM public.document_letter_versions
    WHERE tenant_id = p_tenant_id AND client_request_id = p_request_id;
  IF FOUND THEN
    IF previous.document_id <> p_document_id OR previous.created_by_user_id <> p_actor_user_id
      OR previous.template_code <> p_template OR previous.body <> clean_body
      OR previous.version <> p_expected_version + 1 THEN
      RAISE EXCEPTION 'Permintaan surat bertentangan' USING ERRCODE = '23514';
    END IF;
    RETURN jsonb_build_object('version', previous.version, 'alreadyApplied', true);
  END IF;
  IF d.status NOT IN ('registered', 'rejected') THEN
    RAISE EXCEPTION 'Isi surat yang sedang ditelaah atau terbit tidak dapat diubah' USING ERRCODE = '23514';
  END IF;
  SELECT coalesce(max(version), 0) INTO latest FROM public.document_letter_versions
    WHERE tenant_id = p_tenant_id AND document_id = p_document_id;
  IF latest <> p_expected_version THEN
    RAISE EXCEPTION 'Versi surat telah berubah' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.document_letter_versions
    (tenant_id, document_id, version, client_request_id, template_code, body, created_by_user_id)
    VALUES (p_tenant_id, p_document_id, latest + 1, p_request_id, p_template, clean_body, p_actor_user_id);
  RETURN jsonb_build_object('version', latest + 1, 'alreadyApplied', false);
END;
$$;

REVOKE ALL ON FUNCTION public.read_tenant_document_letter(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_tenant_document_letter(UUID, UUID, TEXT, UUID, UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_tenant_document_letter(UUID, UUID, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_tenant_document_letter(UUID, UUID, TEXT, UUID, UUID, INTEGER, TEXT, TEXT) TO service_role;
COMMIT;
