BEGIN;

-- Capture the approving account's display name with the exact letter version.
-- Historical approvals without an imprint remain unchanged.
CREATE TABLE public.document_letter_approval_imprints (
  tenant_id UUID NOT NULL,
  document_id UUID NOT NULL,
  letter_version INTEGER NOT NULL,
  approved_by UUID NOT NULL,
  approver_name TEXT NOT NULL CHECK (length(btrim(approver_name)) BETWEEN 1 AND 200
    AND approver_name !~ '[[:cntrl:]]'),
  approved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, document_id, letter_version),
  FOREIGN KEY (tenant_id, document_id, letter_version)
    REFERENCES public.document_letter_versions(tenant_id, document_id, version),
  FOREIGN KEY (tenant_id, approved_by) REFERENCES public.profiles(tenant_id, user_id)
);
ALTER TABLE public.document_letter_approval_imprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_letter_approval_imprints FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.document_letter_approval_imprints FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.document_letter_approval_imprints TO service_role;

CREATE FUNCTION public.capture_document_letter_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_version INTEGER;
  v_name TEXT;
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
  INSERT INTO public.document_letter_approval_imprints
    (tenant_id, document_id, letter_version, approved_by, approver_name)
    VALUES (NEW.tenant_id, NEW.id, v_version, NEW.updated_by_user_id, v_name);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.capture_document_letter_approval() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.capture_document_letter_approval() TO service_role;
CREATE TRIGGER document_letter_approval_imprint
  AFTER UPDATE OF status ON public.document_records
  FOR EACH ROW WHEN (NEW.status = 'approved')
  EXECUTE FUNCTION public.capture_document_letter_approval();
COMMIT;
