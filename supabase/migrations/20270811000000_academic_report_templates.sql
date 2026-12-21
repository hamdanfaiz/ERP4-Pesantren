BEGIN;

-- Version 1 is the built-in layout. Each saved revision is immutable.
CREATE TABLE public.academic_report_templates (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version >= 2),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80 AND title !~ '[[:cntrl:]]'),
  footer text NOT NULL DEFAULT '' CHECK (length(footer) <= 500 AND footer !~ '[[:cntrl:]]'),
  show_follow_up boolean NOT NULL,
  created_by uuid NOT NULL,
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, version),
  UNIQUE (tenant_id, request_id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
ALTER TABLE public.academic_report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_report_templates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.academic_report_templates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.academic_report_templates TO service_role;

CREATE FUNCTION public.save_academic_report_template(
  t uuid, a uuid, expected_role text, expected_version integer, request_id uuid,
  template_title text, template_footer text, show_follow_up boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  prior public.academic_report_templates%ROWTYPE;
  saved public.academic_report_templates%ROWTYPE;
  current_version integer;
BEGIN
  PERFORM public.academic_report_authorize(t, a, expected_role, ARRAY['admin','super_admin']);
  IF request_id IS NULL OR expected_version IS NULL OR expected_version < 1
    OR template_title IS NULL OR length(btrim(template_title)) NOT BETWEEN 1 AND 80
    OR template_title ~ '[[:cntrl:]]' OR template_footer IS NULL OR length(template_footer) > 500
    OR template_footer ~ '[[:cntrl:]]' OR show_follow_up IS NULL THEN
    RAISE EXCEPTION 'Templat rapor tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':academic-report-template', 0));
  SELECT * INTO prior FROM public.academic_report_templates AS x WHERE x.tenant_id=t AND x.request_id=save_academic_report_template.request_id;
  IF FOUND THEN
    IF prior.created_by <> a OR prior.title <> btrim(template_title) OR prior.footer <> template_footer
      OR prior.show_follow_up <> save_academic_report_template.show_follow_up OR prior.version <> expected_version + 1 THEN
      RAISE EXCEPTION 'Permintaan templat bertentangan' USING ERRCODE = '23505';
    END IF;
    saved := prior;
  ELSE
    SELECT coalesce(max(x.version), 1) INTO current_version FROM public.academic_report_templates x WHERE x.tenant_id=t;
    IF current_version <> expected_version THEN
      RAISE EXCEPTION 'Versi templat berubah. Muat ulang pengaturan' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.academic_report_templates(tenant_id,version,title,footer,show_follow_up,created_by,request_id)
      VALUES(t,current_version+1,btrim(template_title),template_footer,show_follow_up,a,request_id) RETURNING * INTO saved;
  END IF;
  RETURN jsonb_build_object('success',true,'version',saved.version,'title',saved.title,
    'footer',saved.footer,'showFollowUp',saved.show_follow_up);
END;
$$;
REVOKE ALL ON FUNCTION public.save_academic_report_template(uuid,uuid,text,integer,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_academic_report_template(uuid,uuid,text,integer,uuid,text,text,boolean) TO service_role;

ALTER TABLE public.academic_report_cards DROP CONSTRAINT academic_report_cards_publication_identity_check;
ALTER TABLE public.academic_report_cards ADD CONSTRAINT academic_report_cards_publication_identity_check
  CHECK (publication_identity IS NULL OR ((
    jsonb_typeof(publication_identity)='object' AND publication_identity->>'version' ~ '^[1-9][0-9]*$'
    AND jsonb_typeof(publication_identity->'letterhead')='object'
    AND nullif(btrim(publication_identity #>> '{letterhead,name}'),'') IS NOT NULL
  ) IS TRUE));

CREATE OR REPLACE FUNCTION public.academic_capture_publication_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE identity_snapshot jsonb; template public.academic_report_templates%ROWTYPE;
BEGIN
  IF NEW.status <> 'published' THEN NEW.publication_identity := NULL; RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'published' THEN RETURN NEW; END IF;
  END IF;
  SELECT * INTO template FROM public.academic_report_templates x
    WHERE x.tenant_id=NEW.tenant_id ORDER BY x.version DESC LIMIT 1;
  SELECT jsonb_build_object(
    'version', coalesce(template.version,1), 'studentName', s.name, 'nis', s.nis, 'className', c.name,
    'termName', t.name, 'template', jsonb_build_object('title',coalesce(template.title,'Rapor Akademik'),
      'footer',coalesce(template.footer,''),'showFollowUp',coalesce(template.show_follow_up,true)),
    'letterhead', jsonb_strip_nulls(jsonb_build_object(
      'name', coalesce(nullif(btrim(cfg.settings #>> '{orgInfo,schoolName}'), ''), n.name),
      'address', nullif(btrim(cfg.settings #>> '{orgInfo,address}'), ''),
      'phone', nullif(btrim(cfg.settings #>> '{orgInfo,phone}'), ''),
      'email', nullif(btrim(cfg.settings #>> '{orgInfo,email}'), ''),
      'logoUrl', nullif(btrim(cfg.settings #>> '{orgInfo,logoUrl}'), '')
    ))
  ) INTO identity_snapshot
  FROM public.students s
  JOIN public.academic_terms t ON t.tenant_id=s.tenant_id AND t.id=NEW.term_id
  JOIN public.master_data_records c ON c.tenant_id=s.tenant_id AND c.category='Kelas' AND c.id=NEW.class_id
  JOIN public.tenants n ON n.id=s.tenant_id
  LEFT JOIN public.tenant_settings cfg ON cfg.tenant_id=s.tenant_id
  WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.student_id;
  IF identity_snapshot IS NULL OR nullif(btrim(identity_snapshot #>> '{letterhead,name}'),'') IS NULL THEN
    RAISE EXCEPTION 'Identitas penerbitan rapor belum tersedia' USING ERRCODE='23514';
  END IF;
  NEW.publication_identity := identity_snapshot;
  RETURN NEW;
END;
$$;
COMMIT;
