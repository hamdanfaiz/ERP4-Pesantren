BEGIN;

ALTER TABLE public.academic_report_templates
  ADD COLUMN show_score_summary boolean NOT NULL DEFAULT true,
  ADD COLUMN signature_roles text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT academic_report_template_signature_roles_check CHECK (
    signature_roles <@ ARRAY['homeroom','guardian','principal']::text[]
    AND array_position(signature_roles, NULL) IS NULL
    AND cardinality(signature_roles) =
      ('homeroom' = ANY(signature_roles))::integer + ('guardian' = ANY(signature_roles))::integer
      + ('principal' = ANY(signature_roles))::integer
  );

-- Revisions remain immutable and use the same lock as the earlier template RPC.
CREATE FUNCTION public.save_academic_report_template_layout(
  t uuid, a uuid, expected_role text, expected_version integer, request_id uuid,
  template_title text, template_footer text, show_follow_up boolean,
  show_score_summary boolean, signature_roles text[]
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
    OR template_footer ~ '[[:cntrl:]]' OR show_follow_up IS NULL OR show_score_summary IS NULL
    OR signature_roles IS NULL OR NOT (signature_roles <@ ARRAY['homeroom','guardian','principal']::text[])
    OR array_position(signature_roles, NULL) IS NOT NULL
    OR cardinality(signature_roles) <>
      ('homeroom' = ANY(signature_roles))::integer + ('guardian' = ANY(signature_roles))::integer
      + ('principal' = ANY(signature_roles))::integer THEN
    RAISE EXCEPTION 'Templat rapor tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text || ':academic-report-template', 0));
  SELECT * INTO prior FROM public.academic_report_templates x
    WHERE x.tenant_id=t AND x.request_id=save_academic_report_template_layout.request_id;
  IF FOUND THEN
    IF prior.created_by <> a OR prior.title <> btrim(template_title) OR prior.footer <> template_footer
      OR prior.show_follow_up <> show_follow_up OR prior.show_score_summary <> show_score_summary
      OR prior.signature_roles <> signature_roles OR prior.version <> expected_version + 1 THEN
      RAISE EXCEPTION 'Permintaan templat bertentangan' USING ERRCODE = '23505';
    END IF;
    saved := prior;
  ELSE
    SELECT coalesce(max(x.version), 1) INTO current_version FROM public.academic_report_templates x WHERE x.tenant_id=t;
    IF current_version <> expected_version THEN
      RAISE EXCEPTION 'Versi templat berubah. Muat ulang pengaturan' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.academic_report_templates
      (tenant_id,version,title,footer,show_follow_up,show_score_summary,signature_roles,created_by,request_id)
      VALUES(t,current_version+1,btrim(template_title),template_footer,show_follow_up,
        save_academic_report_template_layout.show_score_summary,save_academic_report_template_layout.signature_roles,a,
        save_academic_report_template_layout.request_id)
      RETURNING * INTO saved;
  END IF;
  RETURN jsonb_build_object('success',true,'version',saved.version,'title',saved.title,
    'footer',saved.footer,'showFollowUp',saved.show_follow_up,'showScoreSummary',saved.show_score_summary,
    'signatureRoles',to_jsonb(saved.signature_roles));
END;
$$;
REVOKE ALL ON FUNCTION public.save_academic_report_template_layout(uuid,uuid,text,integer,uuid,text,text,boolean,boolean,text[])
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_academic_report_template_layout(uuid,uuid,text,integer,uuid,text,text,boolean,boolean,text[])
  TO service_role;

-- Capture layout choices only when a new report is published.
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
      'footer',coalesce(template.footer,''),'showFollowUp',coalesce(template.show_follow_up,true),
      'showScoreSummary',coalesce(template.show_score_summary,true),'signatureRoles',coalesce(to_jsonb(template.signature_roles),'[]'::jsonb)),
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
