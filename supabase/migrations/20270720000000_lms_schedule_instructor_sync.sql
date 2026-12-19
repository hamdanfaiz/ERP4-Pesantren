-- Opt-in, one schedule per course. Preserve manual course ownership on conflicts.
BEGIN;
CREATE TABLE public.lms_schedule_instructor_links (
  tenant_id uuid NOT NULL,
  course_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  last_teacher_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('active','review')),
  configured_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,course_id),
  FOREIGN KEY (tenant_id,course_id) REFERENCES public.lms_courses(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,schedule_id) REFERENCES public.academic_records(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,last_teacher_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,configured_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX lms_schedule_instructor_source_idx ON public.lms_schedule_instructor_links(tenant_id,schedule_id)
  WHERE state='active';
CREATE INDEX lms_schedule_instructor_teacher_idx ON public.lms_schedule_instructor_links(tenant_id,last_teacher_id);
CREATE INDEX lms_schedule_instructor_actor_idx ON public.lms_schedule_instructor_links(tenant_id,configured_by);
ALTER TABLE public.lms_schedule_instructor_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lms_schedule_instructor_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.lms_schedule_instructor_links FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.lms_schedule_instructor_links TO service_role;

CREATE FUNCTION public.manage_lms_schedule_instructor(t uuid,a uuid,c uuid,s uuid,operation text,expected timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE schedule public.academic_records%ROWTYPE; link public.lms_schedule_instructor_links%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=t AND status='active')
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active'
      AND role IN ('admin','super_admin') AND (NOT(module_permissions ? 'lms') OR module_permissions->>'lms'='true')
      AND (NOT(module_permissions ? 'academic') OR module_permissions->>'academic'='true')) THEN
    RAISE EXCEPTION 'Akses pengaturan pengajar ditolak.' USING ERRCODE='42501';
  END IF;
  IF operation NOT IN ('inspect','enable','disable') OR operation IS NULL OR c IS NULL THEN
    RAISE EXCEPTION 'Pilihan pengaturan tidak valid.' USING ERRCODE='22023';
  END IF;
  IF operation='enable' THEN
    SELECT * INTO schedule FROM public.academic_records WHERE tenant_id=t AND id=s
      AND kind='schedule' AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND OR schedule.teacher_user_id IS NULL OR schedule.updated_at IS DISTINCT FROM expected
      OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=schedule.teacher_user_id
        AND role='ustadz' AND status='active') THEN
      RAISE EXCEPTION 'Jadwal berubah atau pengajar tidak aktif. Tinjau kembali.' USING ERRCODE='23514';
    END IF;
  END IF;
  PERFORM 1 FROM public.lms_courses WHERE tenant_id=t AND id=c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kursus tidak ditemukan.' USING ERRCODE='P0002'; END IF;
  IF operation='enable' THEN
    UPDATE public.lms_courses SET instructor_user_id=schedule.teacher_user_id,updated_by=a,updated_at=now()
      WHERE tenant_id=t AND id=c;
    INSERT INTO public.lms_schedule_instructor_links(tenant_id,course_id,schedule_id,last_teacher_id,state,configured_by)
      VALUES(t,c,s,schedule.teacher_user_id,'active',a)
      ON CONFLICT(tenant_id,course_id) DO UPDATE SET schedule_id=EXCLUDED.schedule_id,
        last_teacher_id=EXCLUDED.last_teacher_id,state='active',configured_by=a,updated_at=now();
  ELSIF operation='disable' THEN
    DELETE FROM public.lms_schedule_instructor_links WHERE tenant_id=t AND course_id=c;
  END IF;
  SELECT * INTO link FROM public.lms_schedule_instructor_links WHERE tenant_id=t AND course_id=c;
  RETURN jsonb_build_object('link',CASE WHEN FOUND THEN to_jsonb(link) ELSE NULL END);
END $$;

CREATE FUNCTION public.sync_lms_schedule_instructor()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE link public.lms_schedule_instructor_links%ROWTYPE; teacher uuid;
BEGIN
  IF NEW.kind<>'schedule' THEN RETURN NEW; END IF;
  FOR link IN SELECT * FROM public.lms_schedule_instructor_links
    WHERE tenant_id=NEW.tenant_id AND schedule_id=NEW.id AND state='active' ORDER BY course_id
  LOOP
    SELECT instructor_user_id INTO teacher FROM public.lms_courses
      WHERE tenant_id=link.tenant_id AND id=link.course_id FOR UPDATE;
    -- Course edits and unlinking take the course lock first. Recheck after acquiring it.
    SELECT * INTO link FROM public.lms_schedule_instructor_links
      WHERE tenant_id=NEW.tenant_id AND course_id=link.course_id AND schedule_id=NEW.id AND state='active' FOR UPDATE;
    IF NOT FOUND THEN CONTINUE; END IF;
    IF NEW.deleted_at IS NOT NULL OR NEW.teacher_user_id IS NULL OR teacher IS DISTINCT FROM link.last_teacher_id
      OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=NEW.tenant_id
        AND user_id=NEW.teacher_user_id AND role='ustadz' AND status='active') THEN
      UPDATE public.lms_schedule_instructor_links SET state='review',updated_at=now()
        WHERE tenant_id=link.tenant_id AND course_id=link.course_id;
    ELSIF NEW.teacher_user_id IS DISTINCT FROM link.last_teacher_id THEN
      UPDATE public.lms_schedule_instructor_links SET last_teacher_id=NEW.teacher_user_id,updated_at=now()
        WHERE tenant_id=link.tenant_id AND course_id=link.course_id;
      UPDATE public.lms_courses SET instructor_user_id=NEW.teacher_user_id,updated_by=NEW.updated_by,updated_at=now()
        WHERE tenant_id=link.tenant_id AND id=link.course_id;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER lms_sync_schedule_instructor AFTER UPDATE OF teacher_user_id,deleted_at ON public.academic_records
  FOR EACH ROW WHEN (OLD.teacher_user_id IS DISTINCT FROM NEW.teacher_user_id OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
  EXECUTE FUNCTION public.sync_lms_schedule_instructor();

CREATE FUNCTION public.review_lms_manual_instructor()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  UPDATE public.lms_schedule_instructor_links SET state='review',updated_at=now()
    WHERE tenant_id=NEW.tenant_id AND course_id=NEW.id AND state='active' AND last_teacher_id IS DISTINCT FROM NEW.instructor_user_id;
  RETURN NEW;
END $$;
CREATE TRIGGER lms_review_manual_instructor AFTER UPDATE OF instructor_user_id ON public.lms_courses
  FOR EACH ROW WHEN (OLD.instructor_user_id IS DISTINCT FROM NEW.instructor_user_id)
  EXECUTE FUNCTION public.review_lms_manual_instructor();
REVOKE ALL ON FUNCTION public.manage_lms_schedule_instructor(uuid,uuid,uuid,uuid,text,timestamptz),
  public.sync_lms_schedule_instructor(),public.review_lms_manual_instructor() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_lms_schedule_instructor(uuid,uuid,uuid,uuid,text,timestamptz),
  public.sync_lms_schedule_instructor(),public.review_lms_manual_instructor() TO service_role;
COMMIT;
