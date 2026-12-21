BEGIN;

CREATE TABLE public.document_letter_template_versions (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  template_id UUID NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  request_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
  body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 12000
    AND translate(body, chr(10) || chr(13) || chr(9), '') !~ '[[:cntrl:]]'),
  active BOOLEAN NOT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, template_id, version),
  UNIQUE (tenant_id, request_id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES public.profiles(tenant_id, user_id)
);
CREATE TABLE public.document_letter_template_links (
  tenant_id UUID NOT NULL,
  document_id UUID NOT NULL,
  letter_version INTEGER NOT NULL,
  template_id UUID NOT NULL,
  template_version INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, document_id, letter_version),
  FOREIGN KEY (tenant_id, document_id, letter_version)
    REFERENCES public.document_letter_versions(tenant_id, document_id, version),
  FOREIGN KEY (tenant_id, template_id, template_version)
    REFERENCES public.document_letter_template_versions(tenant_id, template_id, version)
);
ALTER TABLE public.document_letter_template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_letter_template_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.document_letter_template_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_letter_template_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_letter_template_versions, public.document_letter_template_links FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.document_letter_template_versions, public.document_letter_template_links TO service_role;

CREATE FUNCTION public.list_tenant_letter_templates(p_tenant_id UUID, p_actor_id UUID, p_role TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE v_result JSONB;
BEGIN
  PERFORM public.assert_tenant_document_actor(p_tenant_id, p_actor_id, p_role);
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.name, t.id), '[]'::jsonb) INTO v_result FROM (
    SELECT DISTINCT ON (template_id) template_id AS id, version, name, body, active, created_at AS "createdAt"
    FROM public.document_letter_template_versions WHERE tenant_id = p_tenant_id
    ORDER BY template_id, version DESC
  ) t;
  RETURN v_result;
END;
$$;

CREATE FUNCTION public.save_tenant_letter_template(
  p_tenant_id UUID, p_actor_id UUID, p_role TEXT, p_template_id UUID, p_request_id UUID,
  p_expected_version INTEGER, p_name TEXT, p_body TEXT, p_active BOOLEAN
) RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_previous public.document_letter_template_versions%ROWTYPE;
  v_latest INTEGER;
BEGIN
  PERFORM public.assert_tenant_document_actor(p_tenant_id, p_actor_id, p_role);
  IF p_template_id IS NULL OR p_request_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0
    OR p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 2 AND 120 OR p_body IS NULL
    OR length(btrim(p_body)) NOT BETWEEN 1 AND 12000 OR p_active IS NULL
    OR p_name ~ '[[:cntrl:]]' OR translate(p_body, chr(10) || chr(13) || chr(9), '') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Templat surat tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || p_template_id::text, 0));
  SELECT * INTO v_previous FROM public.document_letter_template_versions
    WHERE tenant_id = p_tenant_id AND request_id = p_request_id;
  IF FOUND THEN
    IF v_previous.template_id <> p_template_id OR v_previous.version <> p_expected_version + 1
      OR v_previous.created_by <> p_actor_id OR v_previous.name <> btrim(p_name)
      OR v_previous.body <> btrim(p_body) OR v_previous.active <> p_active THEN
      RAISE EXCEPTION 'Permintaan templat bertentangan' USING ERRCODE = '23514';
    END IF;
    RETURN jsonb_build_object('version', v_previous.version, 'alreadyApplied', true);
  END IF;
  SELECT coalesce(max(version), 0) INTO v_latest FROM public.document_letter_template_versions
    WHERE tenant_id = p_tenant_id AND template_id = p_template_id;
  IF v_latest <> p_expected_version THEN RAISE EXCEPTION 'Versi templat telah berubah' USING ERRCODE = '23514'; END IF;
  INSERT INTO public.document_letter_template_versions
    (tenant_id, template_id, version, request_id, name, body, active, created_by)
    VALUES (p_tenant_id, p_template_id, v_latest + 1, p_request_id, btrim(p_name), btrim(p_body), p_active, p_actor_id);
  RETURN jsonb_build_object('version', v_latest + 1, 'alreadyApplied', false);
END;
$$;

CREATE FUNCTION public.save_tenant_letter_from_template(
  p_tenant_id UUID, p_actor_id UUID, p_role TEXT, p_document_id UUID, p_request_id UUID,
  p_expected_version INTEGER, p_body TEXT, p_template_id UUID, p_template_version INTEGER
) RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_result JSONB;
  v_link public.document_letter_template_links%ROWTYPE;
  v_active BOOLEAN;
BEGIN
  PERFORM public.assert_tenant_document_actor(p_tenant_id, p_actor_id, p_role);
  IF p_template_id IS NULL OR p_template_version IS NULL OR p_template_version < 1 THEN
    RAISE EXCEPTION 'Referensi templat tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || p_template_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.document_letter_template_versions
    WHERE tenant_id = p_tenant_id AND template_id = p_template_id AND version = p_template_version AND active) THEN
    RAISE EXCEPTION 'Templat tidak ditemukan' USING ERRCODE = 'P0002';
  END IF;
  SELECT active INTO v_active FROM public.document_letter_template_versions
    WHERE tenant_id = p_tenant_id AND template_id = p_template_id ORDER BY version DESC LIMIT 1;
  IF NOT v_active AND NOT EXISTS (SELECT 1 FROM public.document_letter_versions
    WHERE tenant_id = p_tenant_id AND client_request_id = p_request_id) THEN
    RAISE EXCEPTION 'Templat sudah nonaktif' USING ERRCODE = '23514';
  END IF;
  v_result := public.save_tenant_document_letter(p_tenant_id, p_actor_id, p_role, p_document_id,
    p_request_id, p_expected_version, 'custom', p_body);
  IF (v_result->>'alreadyApplied')::boolean THEN
    SELECT * INTO v_link FROM public.document_letter_template_links WHERE tenant_id = p_tenant_id
      AND document_id = p_document_id AND letter_version = (v_result->>'version')::integer;
    IF NOT FOUND OR v_link.template_id <> p_template_id OR v_link.template_version <> p_template_version THEN
      RAISE EXCEPTION 'Referensi templat bertentangan' USING ERRCODE = '23514';
    END IF;
  ELSE
    INSERT INTO public.document_letter_template_links VALUES
      (p_tenant_id, p_document_id, (v_result->>'version')::integer, p_template_id, p_template_version);
  END IF;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.list_tenant_letter_templates(UUID,UUID,TEXT),
  public.save_tenant_letter_template(UUID,UUID,TEXT,UUID,UUID,INTEGER,TEXT,TEXT,BOOLEAN),
  public.save_tenant_letter_from_template(UUID,UUID,TEXT,UUID,UUID,INTEGER,TEXT,UUID,INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_tenant_letter_templates(UUID,UUID,TEXT),
  public.save_tenant_letter_template(UUID,UUID,TEXT,UUID,UUID,INTEGER,TEXT,TEXT,BOOLEAN),
  public.save_tenant_letter_from_template(UUID,UUID,TEXT,UUID,UUID,INTEGER,TEXT,UUID,INTEGER) TO service_role;
COMMIT;
