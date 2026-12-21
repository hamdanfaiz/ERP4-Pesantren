BEGIN;

CREATE TABLE public.document_letter_unit_letterheads (
  tenant_id UUID NOT NULL,
  document_id UUID NOT NULL,
  letter_version INTEGER NOT NULL,
  unit_id UUID NOT NULL,
  unit_name TEXT NOT NULL CHECK (length(btrim(unit_name)) BETWEEN 2 AND 120 AND unit_name !~ '[[:cntrl:]]'),
  unit_location TEXT NOT NULL CHECK (length(unit_location) <= 240 AND unit_location !~ '[[:cntrl:]]'),
  PRIMARY KEY (tenant_id, document_id, letter_version),
  FOREIGN KEY (tenant_id, document_id, letter_version)
    REFERENCES public.document_letter_versions(tenant_id, document_id, version),
  FOREIGN KEY (tenant_id, unit_id) REFERENCES public.organization_units(tenant_id, id)
);
ALTER TABLE public.document_letter_unit_letterheads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_letter_unit_letterheads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_letter_unit_letterheads FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.document_letter_unit_letterheads TO service_role;

CREATE FUNCTION public.list_tenant_letterhead_units(p_tenant_id UUID, p_actor_id UUID, p_role TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE v_unit UUID; v_result JSONB;
BEGIN
  PERFORM public.assert_tenant_document_actor(p_tenant_id, p_actor_id, p_role);
  SELECT organization_unit_id INTO v_unit FROM public.profiles
    WHERE tenant_id = p_tenant_id AND user_id = p_actor_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'location', location)
    ORDER BY lower(name), id), '[]'::jsonb) INTO v_result
    FROM public.organization_units WHERE tenant_id = p_tenant_id AND status = 'active'
      AND (v_unit IS NULL OR id = v_unit);
  RETURN v_result;
END;
$$;

CREATE FUNCTION public.save_tenant_letter_with_letterhead(
  p_tenant_id UUID, p_actor_id UUID, p_role TEXT, p_document_id UUID, p_request_id UUID,
  p_expected_version INTEGER, p_template TEXT, p_body TEXT, p_template_id UUID,
  p_template_version INTEGER, p_unit_id UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE v_result JSONB; v_scope UUID; v_unit public.organization_units%ROWTYPE;
  v_saved_unit UUID; v_version INTEGER;
BEGIN
  PERFORM public.assert_tenant_document_actor(p_tenant_id, p_actor_id, p_role);
  IF (p_template_id IS NULL) <> (p_template_version IS NULL) THEN
    RAISE EXCEPTION 'Referensi templat tidak valid' USING ERRCODE = '22023';
  END IF;
  IF p_template_id IS NULL THEN
    v_result := public.save_tenant_document_letter(p_tenant_id, p_actor_id, p_role, p_document_id,
      p_request_id, p_expected_version, p_template, p_body);
  ELSE
    v_result := public.save_tenant_letter_from_template(p_tenant_id, p_actor_id, p_role, p_document_id,
      p_request_id, p_expected_version, p_body, p_template_id, p_template_version);
  END IF;
  v_version := (v_result->>'version')::integer;
  IF (v_result->>'alreadyApplied')::boolean THEN
    SELECT unit_id INTO v_saved_unit FROM public.document_letter_unit_letterheads
      WHERE tenant_id = p_tenant_id AND document_id = p_document_id AND letter_version = v_version;
    IF v_saved_unit IS DISTINCT FROM p_unit_id THEN
      RAISE EXCEPTION 'Kop surat bertentangan' USING ERRCODE = '23514';
    END IF;
    RETURN v_result;
  END IF;
  IF p_unit_id IS NOT NULL THEN
    SELECT organization_unit_id INTO v_scope FROM public.profiles
      WHERE tenant_id = p_tenant_id AND user_id = p_actor_id;
    SELECT * INTO v_unit FROM public.organization_units
      WHERE tenant_id = p_tenant_id AND id = p_unit_id AND status = 'active' FOR SHARE;
    IF NOT FOUND OR (v_scope IS NOT NULL AND v_scope <> p_unit_id) THEN
      RAISE EXCEPTION 'Kop unit tidak tersedia untuk akun ini' USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.document_letter_unit_letterheads
      VALUES (p_tenant_id, p_document_id, v_version, v_unit.id, v_unit.name, v_unit.location);
  END IF;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.list_tenant_letterhead_units(UUID,UUID,TEXT),
  public.save_tenant_letter_with_letterhead(UUID,UUID,TEXT,UUID,UUID,INTEGER,TEXT,TEXT,UUID,INTEGER,UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_tenant_letterhead_units(UUID,UUID,TEXT),
  public.save_tenant_letter_with_letterhead(UUID,UUID,TEXT,UUID,UUID,INTEGER,TEXT,TEXT,UUID,INTEGER,UUID)
  TO service_role;
COMMIT;
