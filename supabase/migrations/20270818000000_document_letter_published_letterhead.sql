BEGIN;

-- Existing approvals remain unchanged. New approvals retain the letterhead
-- used at publication, even when the institution profile changes later.
ALTER TABLE public.document_letter_approval_imprints ADD COLUMN letterhead jsonb
  CHECK (letterhead IS NULL OR ((jsonb_typeof(letterhead) = 'object'
    AND length(btrim(letterhead->>'name')) BETWEEN 1 AND 180) IS TRUE));

CREATE OR REPLACE FUNCTION public.capture_document_letter_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_version INTEGER;
  v_name TEXT;
  v_head jsonb;
BEGIN
  IF NEW.direction <> 'outgoing' OR NEW.status <> 'approved' OR OLD.status = 'approved' THEN
    RETURN NEW;
  END IF;
  SELECT max(version) INTO v_version FROM public.document_letter_versions
    WHERE tenant_id = NEW.tenant_id AND document_id = NEW.id;
  IF v_version IS NULL THEN RETURN NEW; END IF;
  SELECT btrim(display_name) INTO v_name FROM public.profiles
    WHERE tenant_id = NEW.tenant_id AND user_id = NEW.updated_by_user_id;
  IF v_name IS NULL OR length(v_name) NOT BETWEEN 1 AND 200 OR v_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Identitas pemberi persetujuan tidak valid' USING ERRCODE = '23514';
  END IF;

  SELECT jsonb_strip_nulls(jsonb_build_object('name', unit_name, 'address', nullif(unit_location, '')))
    INTO v_head FROM public.document_letter_unit_letterheads
    WHERE tenant_id = NEW.tenant_id AND document_id = NEW.id AND letter_version = v_version;
  IF v_head IS NULL THEN
    SELECT jsonb_strip_nulls(jsonb_build_object(
      'name', left(coalesce(nullif(btrim(cfg.settings #>> '{orgInfo,schoolName}'), ''), btrim(t.name)), 180),
      'address', nullif(left(btrim(cfg.settings #>> '{orgInfo,address}'), 500), ''),
      'phone', nullif(left(btrim(cfg.settings #>> '{orgInfo,phone}'), 80), ''),
      'email', nullif(left(btrim(cfg.settings #>> '{orgInfo,email}'), 180), ''),
      'logoUrl', nullif(left(btrim(cfg.settings #>> '{orgInfo,logoUrl}'), 2000), '')
    )) INTO v_head FROM public.tenants t
      LEFT JOIN public.tenant_settings cfg ON cfg.tenant_id = t.id
      WHERE t.id = NEW.tenant_id;
  END IF;
  INSERT INTO public.document_letter_approval_imprints
    (tenant_id, document_id, letter_version, approved_by, approver_name, letterhead)
    VALUES (NEW.tenant_id, NEW.id, v_version, NEW.updated_by_user_id, v_name, v_head);
  RETURN NEW;
END;
$$;
COMMIT;
