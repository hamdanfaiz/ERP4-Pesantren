-- Status changes require an explicit, audited administrator decision.
BEGIN;
CREATE TABLE public.lms_enrollment_status_events (
  tenant_id uuid NOT NULL, request_id uuid NOT NULL, enrollment_id uuid NOT NULL,
  actor_id uuid NOT NULL, previous_status text NOT NULL, new_status text NOT NULL,
  expected_updated_at timestamptz NOT NULL, reason text NOT NULL,
  transaction_id bigint NOT NULL DEFAULT txid_current(), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,request_id),
  FOREIGN KEY (tenant_id,enrollment_id) REFERENCES public.lms_enrollments(tenant_id,id),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  CHECK ((previous_status='active' AND new_status IN ('withdrawn','completed'))
    OR (previous_status='withdrawn' AND new_status='active'))
);
ALTER TABLE public.lms_enrollment_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lms_enrollment_status_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.lms_enrollment_status_events FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.guard_lms_enrollment_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN OLD; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT EXISTS (
    SELECT 1 FROM public.lms_enrollment_status_events
    WHERE tenant_id=OLD.tenant_id AND enrollment_id=OLD.id AND transaction_id=txid_current()
      AND previous_status=OLD.status AND new_status=NEW.status
  ) THEN
    RAISE EXCEPTION 'Perubahan status memerlukan peninjauan dan alasan.' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_lms_enrollment_status BEFORE UPDATE OF status ON public.lms_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.guard_lms_enrollment_status();

CREATE FUNCTION public.set_lms_enrollment_status(
  t uuid,a uuid,enrollment uuid,target text,expected timestamptz,why text,req uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e public.lms_enrollments%ROWTYPE; prior public.lms_enrollment_status_events%ROWTYPE;
BEGIN
  IF t IS NULL OR a IS NULL OR enrollment IS NULL OR req IS NULL OR expected IS NULL
    OR target IS NULL OR target NOT IN ('active','withdrawn','completed')
    OR why IS NULL OR length(btrim(why)) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Permintaan status tidak valid.' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=t AND status='active')
    OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active'
      AND role IN ('admin','super_admin') AND (NOT (module_permissions ? 'lms') OR module_permissions->>'lms'='true')) THEN
    RAISE EXCEPTION 'Akses pengelolaan pendaftaran ditolak.' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('lms-status:'||t::text||':'||req::text,0));
  SELECT * INTO prior FROM public.lms_enrollment_status_events WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.enrollment_id<>enrollment OR prior.new_status<>target
      OR prior.expected_updated_at<>expected OR prior.reason<>btrim(why) THEN
      RAISE EXCEPTION 'Kode permintaan telah digunakan.' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('id',enrollment,'status',target,'alreadyApplied',true);
  END IF;
  SELECT * INTO e FROM public.lms_enrollments WHERE tenant_id=t AND id=enrollment FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pendaftaran tidak ditemukan.' USING ERRCODE='P0002'; END IF;
  IF e.updated_at IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'Pendaftaran berubah. Muat ulang sebelum menyimpan.' USING ERRCODE='23505';
  END IF;
  IF NOT ((e.status='active' AND target IN ('withdrawn','completed')) OR (e.status='withdrawn' AND target='active')) THEN
    RAISE EXCEPTION 'Perubahan status tidak diizinkan.' USING ERRCODE='55000';
  END IF;
  IF target='active' AND (NOT EXISTS (SELECT 1 FROM public.lms_courses WHERE tenant_id=t AND id=e.course_id AND status='published')
    OR NOT EXISTS (SELECT 1 FROM public.students WHERE tenant_id=t AND id=e.student_id
      AND lower(status) NOT IN ('archived','alumni','graduated','inactive','nonaktif','dikeluarkan'))) THEN
    RAISE EXCEPTION 'Kursus terbit dan santri aktif diperlukan untuk mengaktifkan kembali.' USING ERRCODE='55000';
  END IF;
  INSERT INTO public.lms_enrollment_status_events(tenant_id,request_id,enrollment_id,actor_id,previous_status,
    new_status,expected_updated_at,reason) VALUES(t,req,enrollment,a,e.status,target,expected,btrim(why));
  UPDATE public.lms_enrollments SET status=target,updated_at=clock_timestamp() WHERE tenant_id=t AND id=enrollment;
  RETURN jsonb_build_object('id',enrollment,'status',target,'alreadyApplied',false);
END $$;
REVOKE ALL ON FUNCTION public.guard_lms_enrollment_status(),
  public.set_lms_enrollment_status(uuid,uuid,uuid,text,timestamptz,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.set_lms_enrollment_status(uuid,uuid,uuid,text,timestamptz,text,uuid) TO service_role;
COMMIT;
