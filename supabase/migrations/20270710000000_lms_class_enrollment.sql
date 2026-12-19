-- Enroll the current active class roster without changing existing enrollment history.
BEGIN;
CREATE OR REPLACE FUNCTION public.enroll_lms_class(
  p_tenant_id uuid, p_actor_user_id uuid, p_course_id uuid, p_class_id text,
  p_apply boolean DEFAULT false, p_expected_fingerprint text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_ids uuid[];
  v_total integer;
  v_existing integer;
  v_added integer := 0;
  v_fingerprint text;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_course_id IS NULL
    OR p_class_id IS NULL OR length(btrim(p_class_id)) NOT BETWEEN 1 AND 160
    OR p_apply IS NULL THEN
    RAISE EXCEPTION 'Data pendaftaran kelas tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id
      AND status='active' AND role IN ('admin','super_admin')
      AND (NOT (module_permissions ? 'lms') OR module_permissions->>'lms'='true')
    ) THEN
    RAISE EXCEPTION 'Akses pendaftaran kelas ditolak.' USING ERRCODE = '42501';
  END IF;
  IF p_apply THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('lms-class:'||p_tenant_id::text||':'||p_course_id::text,0));
  END IF;
  PERFORM 1 FROM public.lms_courses WHERE tenant_id=p_tenant_id AND id=p_course_id AND status='published' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kursus terbit tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.master_data_records
    WHERE tenant_id=p_tenant_id AND category='Kelas' AND id=p_class_id AND lower(status)='active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kelas aktif tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;
  SELECT coalesce(array_agg(s.id ORDER BY s.id), ARRAY[]::uuid[]) INTO v_ids
  FROM (
    SELECT id FROM public.students WHERE tenant_id=p_tenant_id AND class_id=p_class_id
      AND lower(status) NOT IN ('archived','alumni','graduated','inactive','nonaktif','dikeluarkan')
    ORDER BY id LIMIT 501 FOR SHARE
  ) s;
  v_total := cardinality(v_ids);
  IF v_total > 500 THEN
    RAISE EXCEPTION 'Kelas melebihi batas 500 santri untuk pendaftaran sekaligus.' USING ERRCODE = '22023';
  END IF;
  v_fingerprint := md5(array_to_string(v_ids,','));
  SELECT count(*)::integer INTO v_existing FROM public.lms_enrollments
    WHERE tenant_id=p_tenant_id AND course_id=p_course_id AND student_id=ANY(v_ids);
  IF p_apply THEN
    IF v_total=0 OR p_expected_fingerprint IS DISTINCT FROM v_fingerprint THEN
      RAISE EXCEPTION 'Daftar kelas berubah. Tinjau kembali sebelum menyimpan.' USING ERRCODE = '23505';
    END IF;
    INSERT INTO public.lms_enrollments(tenant_id,course_id,student_id,enrolled_by)
      SELECT p_tenant_id,p_course_id,unnest(v_ids),p_actor_user_id
      ON CONFLICT (tenant_id,course_id,student_id) DO NOTHING;
    GET DIAGNOSTICS v_added = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('fingerprint',v_fingerprint,'total',v_total,
    'existing',v_existing,'newCount',v_total-v_existing,'added',v_added);
END;
$$;
REVOKE ALL ON FUNCTION public.enroll_lms_class(uuid,uuid,uuid,text,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enroll_lms_class(uuid,uuid,uuid,text,boolean,text) TO service_role;
COMMIT;
