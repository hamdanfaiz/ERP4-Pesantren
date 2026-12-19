-- Opt-in class rules enroll future class arrivals without rewriting enrollment history.
BEGIN;
CREATE TABLE public.lms_class_enrollment_rules (
  tenant_id uuid NOT NULL,
  course_id uuid NOT NULL,
  class_id text NOT NULL,
  class_category text NOT NULL DEFAULT 'Kelas' CHECK (class_category='Kelas'),
  enabled boolean NOT NULL DEFAULT true,
  configured_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,course_id,class_id),
  FOREIGN KEY (tenant_id,course_id) REFERENCES public.lms_courses(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,class_id,class_category) REFERENCES public.master_data_records(tenant_id,id,category) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,configured_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
ALTER TABLE public.lms_class_enrollment_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lms_class_enrollment_rules FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.lms_class_enrollment_rules FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.lms_class_enrollment_rules TO service_role;

CREATE OR REPLACE FUNCTION public.manage_lms_class_rule(
  p_tenant_id uuid,p_actor_user_id uuid,p_course_id uuid,p_class_id text,p_enabled boolean DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE v_enabled boolean;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_course_id IS NULL
    OR p_class_id IS NULL OR length(btrim(p_class_id)) NOT BETWEEN 1 AND 160 THEN
    RAISE EXCEPTION 'Pilihan kursus atau kelas tidak valid.' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id
      AND status='active' AND role IN ('admin','super_admin')
      AND (NOT (module_permissions ? 'lms') OR module_permissions->>'lms'='true')) THEN
    RAISE EXCEPTION 'Akses aturan kelas ditolak.' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('lms-class-rule:'||p_tenant_id::text||':'||p_class_id,0));
  IF p_enabled IS NOT NULL THEN
    IF p_enabled AND (
      NOT EXISTS (SELECT 1 FROM public.lms_courses WHERE tenant_id=p_tenant_id AND id=p_course_id AND status='published')
      OR NOT EXISTS (SELECT 1 FROM public.master_data_records WHERE tenant_id=p_tenant_id AND category='Kelas' AND id=p_class_id AND lower(status)='active')
    ) THEN
      RAISE EXCEPTION 'Kursus terbit dan kelas aktif diperlukan.' USING ERRCODE='P0002';
    END IF;
    INSERT INTO public.lms_class_enrollment_rules(tenant_id,course_id,class_id,enabled,configured_by)
      VALUES(p_tenant_id,p_course_id,p_class_id,p_enabled,p_actor_user_id)
      ON CONFLICT (tenant_id,course_id,class_id) DO UPDATE SET enabled=EXCLUDED.enabled,
        configured_by=EXCLUDED.configured_by,updated_at=now();
  END IF;
  SELECT enabled INTO v_enabled FROM public.lms_class_enrollment_rules
    WHERE tenant_id=p_tenant_id AND course_id=p_course_id AND class_id=p_class_id;
  RETURN jsonb_build_object('enabled',coalesce(v_enabled,false));
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_lms_class_rule()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.class_id IS NOT DISTINCT FROM OLD.class_id
    AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.class_id IS NULL OR lower(NEW.status) IN ('archived','alumni','graduated','inactive','nonaktif','dikeluarkan') THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('lms-class-rule:'||NEW.tenant_id::text||':'||NEW.class_id,0));
  INSERT INTO public.lms_enrollments(tenant_id,course_id,student_id,enrolled_by)
    SELECT r.tenant_id,r.course_id,NEW.id,r.configured_by
    FROM public.lms_class_enrollment_rules r
    JOIN public.lms_courses c ON c.tenant_id=r.tenant_id AND c.id=r.course_id AND c.status='published'
    JOIN public.master_data_records m ON m.tenant_id=r.tenant_id AND m.category='Kelas'
      AND m.id=r.class_id AND lower(m.status)='active'
    WHERE r.tenant_id=NEW.tenant_id AND r.class_id=NEW.class_id AND r.enabled
    ON CONFLICT (tenant_id,course_id,student_id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER students_apply_lms_class_rule AFTER INSERT OR UPDATE OF class_id,status ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.apply_lms_class_rule();
REVOKE ALL ON FUNCTION public.manage_lms_class_rule(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_lms_class_rule(uuid,uuid,uuid,text,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.apply_lms_class_rule() FROM PUBLIC,anon,authenticated;
COMMIT;
