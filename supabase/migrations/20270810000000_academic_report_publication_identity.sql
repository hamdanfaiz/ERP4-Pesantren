-- Freeze the print identity when a report is published. Existing reports remain unchanged.
BEGIN;

ALTER TABLE public.academic_report_cards ADD COLUMN publication_identity jsonb
  CHECK (publication_identity IS NULL OR ((
    jsonb_typeof(publication_identity) = 'object'
    AND publication_identity->>'version' = '1'
    AND jsonb_typeof(publication_identity->'letterhead') = 'object'
    AND nullif(btrim(publication_identity #>> '{letterhead,name}'), '') IS NOT NULL
  ) IS TRUE));

CREATE FUNCTION public.academic_capture_publication_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public AS $$
DECLARE
  identity_snapshot jsonb;
BEGIN
  IF NEW.status <> 'published' THEN
    NEW.publication_identity := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'published' THEN
      RETURN NEW; -- The existing published-card trigger rejects updates.
    END IF;
  END IF;
  SELECT jsonb_build_object(
    'version', 1, 'studentName', s.name, 'nis', s.nis, 'className', c.name,
    'termName', t.name, 'letterhead', jsonb_strip_nulls(jsonb_build_object(
      'name', coalesce(nullif(btrim(cfg.settings #>> '{orgInfo,schoolName}'), ''), n.name),
      'address', nullif(btrim(cfg.settings #>> '{orgInfo,address}'), ''),
      'phone', nullif(btrim(cfg.settings #>> '{orgInfo,phone}'), ''),
      'email', nullif(btrim(cfg.settings #>> '{orgInfo,email}'), ''),
      'logoUrl', nullif(btrim(cfg.settings #>> '{orgInfo,logoUrl}'), '')
    ))
  ) INTO identity_snapshot
  FROM public.students s
  JOIN public.academic_terms t ON t.tenant_id = s.tenant_id AND t.id = NEW.term_id
  JOIN public.master_data_records c ON c.tenant_id = s.tenant_id
    AND c.category = 'Kelas' AND c.id = NEW.class_id
  JOIN public.tenants n ON n.id = s.tenant_id
  LEFT JOIN public.tenant_settings cfg ON cfg.tenant_id = s.tenant_id
  WHERE s.tenant_id = NEW.tenant_id AND s.id = NEW.student_id;
  IF identity_snapshot IS NULL OR nullif(btrim(identity_snapshot #>> '{letterhead,name}'), '') IS NULL THEN
    RAISE EXCEPTION 'Identitas penerbitan rapor belum tersedia' USING ERRCODE = '23514';
  END IF;
  NEW.publication_identity := identity_snapshot;
  RETURN NEW;
END;
$$;

CREATE TRIGGER academic_report_cards_capture_identity
  BEFORE INSERT OR UPDATE ON public.academic_report_cards
  FOR EACH ROW EXECUTE FUNCTION public.academic_capture_publication_identity();
REVOKE ALL ON FUNCTION public.academic_capture_publication_identity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.academic_capture_publication_identity() TO service_role;
COMMENT ON COLUMN public.academic_report_cards.publication_identity IS
  'Versioned print identity captured at publication. Older published cards may have no snapshot.';
COMMIT;
