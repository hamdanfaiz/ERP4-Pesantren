-- Daily class attendance is distinct from boarding attendance and journal totals.
BEGIN;
CREATE TABLE public.academic_class_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  class_category text NOT NULL DEFAULT 'Kelas' CHECK (class_category = 'Kelas'),
  class_id text NOT NULL,
  attendance_date date NOT NULL,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  locked boolean NOT NULL DEFAULT false,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, class_id, attendance_date),
  FOREIGN KEY (tenant_id, class_category, class_id) REFERENCES public.master_data_records(tenant_id, category, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, updated_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
CREATE TABLE public.academic_class_attendance_marks (
  tenant_id uuid NOT NULL,
  session_id uuid NOT NULL,
  student_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('Hadir','Sakit','Izin','Alfa','Terlambat')),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, session_id, student_id),
  FOREIGN KEY (tenant_id, session_id) REFERENCES public.academic_class_attendance(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, updated_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
CREATE TABLE public.academic_class_attendance_events (
  tenant_id uuid NOT NULL,
  session_id uuid NOT NULL,
  request_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  payload jsonb NOT NULL,
  revision integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, request_id),
  FOREIGN KEY (tenant_id, session_id) REFERENCES public.academic_class_attendance(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);
ALTER TABLE public.academic_class_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_class_attendance FORCE ROW LEVEL SECURITY;
ALTER TABLE public.academic_class_attendance_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_class_attendance_marks FORCE ROW LEVEL SECURITY;
ALTER TABLE public.academic_class_attendance_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_class_attendance_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.academic_class_attendance, public.academic_class_attendance_marks,
  public.academic_class_attendance_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.academic_class_attendance, public.academic_class_attendance_marks TO service_role;
GRANT SELECT, INSERT ON public.academic_class_attendance_events TO service_role;

-- Service-only helper. The API also checks granular tab, action and field permissions.
CREATE FUNCTION public.check_academic_class_attendance_scope(t uuid, a uuid, r text, c text, d date)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE p public.profiles%ROWTYPE; class_unit uuid;
BEGIN
  IF t IS NULL OR a IS NULL OR r IS NULL OR r NOT IN ('admin','super_admin','ustadz')
     OR c IS NULL OR length(btrim(c)) NOT BETWEEN 1 AND 160 OR d IS NULL THEN
    RAISE EXCEPTION 'Permintaan kehadiran tidak valid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO p FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active' FOR SHARE;
  IF NOT FOUND OR lower(btrim(p.role::text)) IS DISTINCT FROM r
     OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=t AND status='active')
     OR (r<>'super_admin' AND (
       (p.module_permissions ? 'academic' AND p.module_permissions->'academic' IS DISTINCT FROM 'true'::jsonb)
       OR (p.module_permissions ? 'academic.tab.attendance' AND p.module_permissions->'academic.tab.attendance' IS DISTINCT FROM 'true'::jsonb)
       OR (p.module_permissions ? 'academic.field.attendance-roster' AND p.module_permissions->'academic.field.attendance-roster' IS DISTINCT FROM 'true'::jsonb))) THEN
    RAISE EXCEPTION 'Akses kehadiran ditolak' USING ERRCODE='42501';
  END IF;
  SELECT organization_unit_id INTO class_unit FROM public.master_data_records
    WHERE tenant_id=t AND category='Kelas' AND id=c
      AND lower(btrim(status)) NOT IN ('inactive','nonaktif','disabled','arsip') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kelas tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF r='ustadz' AND (
    p.organization_unit_id IS DISTINCT FROM class_unit
    OR NOT EXISTS (
      SELECT 1 FROM public.academic_homeroom_assignments h
      JOIN public.academic_terms term ON term.tenant_id=h.tenant_id AND term.id=h.term_id
      WHERE h.tenant_id=t AND h.class_id=c AND h.teacher_user_id=a AND term.status='open'
        AND d BETWEEN term.starts_on AND term.ends_on
    )) THEN RAISE EXCEPTION 'Kelas di luar penugasan wali kelas' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION public.get_academic_class_attendance(t uuid, a uuid, r text, c text, d date)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE s public.academic_class_attendance%ROWTYPE; roster jsonb; n integer;
BEGIN
  PERFORM public.check_academic_class_attendance_scope(t,a,r,c,d);
  SELECT * INTO s FROM public.academic_class_attendance WHERE tenant_id=t AND class_id=c AND attendance_date=d;
  SELECT count(*) INTO n FROM public.students st WHERE st.tenant_id=t
    AND (r<>'ustadz' OR st.organization_unit_id IS NOT DISTINCT FROM (SELECT organization_unit_id FROM public.profiles WHERE tenant_id=t AND user_id=a)) AND (
    (st.class_id=c AND lower(btrim(st.status)) NOT IN ('archived','archive','arsip','inactive','nonaktif','tidak aktif','alumni','graduated','lulus','dikeluarkan'))
    OR EXISTS (SELECT 1 FROM public.academic_class_attendance_marks m WHERE m.tenant_id=t AND m.session_id=s.id AND m.student_id=st.id));
  IF n>500 THEN RAISE EXCEPTION 'Jumlah santri kelas melebihi batas 500' USING ERRCODE='54000'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',st.id,'name',st.name,'status',m.status) ORDER BY st.name,st.id),'[]'::jsonb)
    INTO roster FROM public.students st
    LEFT JOIN public.academic_class_attendance_marks m ON m.tenant_id=t AND m.session_id=s.id AND m.student_id=st.id
    WHERE st.tenant_id=t AND (r<>'ustadz' OR st.organization_unit_id IS NOT DISTINCT FROM (SELECT organization_unit_id FROM public.profiles WHERE tenant_id=t AND user_id=a))
      AND ((st.class_id=c AND lower(btrim(st.status)) NOT IN
      ('archived','archive','arsip','inactive','nonaktif','tidak aktif','alumni','graduated','lulus','dikeluarkan')) OR m.student_id IS NOT NULL);
  RETURN jsonb_build_object('revision',coalesce(s.revision,0),'locked',coalesce(s.locked,false),'students',roster);
END $$;

CREATE FUNCTION public.list_academic_attendance_classes(t uuid, a uuid, r text, d date)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE p public.profiles%ROWTYPE; result jsonb;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active';
  IF NOT FOUND OR r NOT IN ('admin','super_admin','ustadz') OR lower(btrim(p.role::text)) IS DISTINCT FROM r
    OR d IS NULL OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=t AND status='active')
    OR (r<>'super_admin' AND (
      (p.module_permissions ? 'academic' AND p.module_permissions->'academic' IS DISTINCT FROM 'true'::jsonb)
      OR (p.module_permissions ? 'academic.tab.attendance' AND p.module_permissions->'academic.tab.attendance' IS DISTINCT FROM 'true'::jsonb)
      OR (p.module_permissions ? 'academic.field.attendance-roster' AND p.module_permissions->'academic.field.attendance-roster' IS DISTINCT FROM 'true'::jsonb))) THEN
    RAISE EXCEPTION 'Akses kelas ditolak' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'unitName',c.unit_name)
    ORDER BY c.name,c.id),'[]'::jsonb) INTO result
  FROM (SELECT c.id,c.name,u.name AS unit_name FROM public.master_data_records c
    LEFT JOIN public.organization_units u ON u.tenant_id=c.tenant_id AND u.id=c.organization_unit_id
    WHERE c.tenant_id=t AND c.category='Kelas'
    AND lower(btrim(c.status)) NOT IN ('inactive','nonaktif','disabled','arsip')
    AND (r<>'ustadz' OR (c.organization_unit_id IS NOT DISTINCT FROM p.organization_unit_id AND EXISTS (
      SELECT 1 FROM public.academic_homeroom_assignments h JOIN public.academic_terms term
        ON term.tenant_id=h.tenant_id AND term.id=h.term_id
      WHERE h.tenant_id=t AND h.class_id=c.id AND h.teacher_user_id=a AND term.status='open' AND d BETWEEN term.starts_on AND term.ends_on)))
    ORDER BY c.name,c.id LIMIT 501) c;
  IF jsonb_array_length(result)>500 THEN RAISE EXCEPTION 'Daftar kelas melebihi batas aman' USING ERRCODE='54000'; END IF;
  RETURN result;
END $$;

CREATE FUNCTION public.save_academic_class_attendance(t uuid, a uuid, r text, c text, d date,
  expected integer, req uuid, changes jsonb, action text, reason text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE s public.academic_class_attendance%ROWTYPE; e public.academic_class_attendance_events%ROWTYPE;
  body jsonb; item jsonb; sid uuid; old_status text; seen uuid[] := '{}'; v_student public.students%ROWTYPE; perms jsonb;
BEGIN
  PERFORM public.check_academic_class_attendance_scope(t,a,r,c,d);
  SELECT module_permissions INTO perms FROM public.profiles WHERE tenant_id=t AND user_id=a;
  IF req IS NULL OR expected IS NULL OR expected<0 OR action IS NULL OR action NOT IN ('mark','lock','unlock')
     OR jsonb_typeof(changes) IS DISTINCT FROM 'array' OR jsonb_array_length(changes)>500
     OR length(coalesce(reason,''))>500 THEN RAISE EXCEPTION 'Perubahan tidak valid' USING ERRCODE='22023'; END IF;
  IF action='mark' AND (((r<>'super_admin' AND perms ? 'academic.action.record-attendance' AND perms->'academic.action.record-attendance' IS DISTINCT FROM 'true'::jsonb))
      OR jsonb_array_length(changes)=0) THEN RAISE EXCEPTION 'Pencatatan ditolak' USING ERRCODE='42501'; END IF;
  IF action IN ('lock','unlock') AND (r NOT IN ('admin','super_admin') OR jsonb_array_length(changes)<>0
      OR (r<>'super_admin' AND perms ? 'academic.action.lock-attendance' AND perms->'academic.action.lock-attendance' IS DISTINCT FROM 'true'::jsonb)) THEN
    RAISE EXCEPTION 'Penguncian ditolak' USING ERRCODE='42501'; END IF;
  IF action='unlock' AND length(btrim(coalesce(reason,'')))=0 THEN
    RAISE EXCEPTION 'Alasan membuka kunci wajib diisi' USING ERRCODE='22023'; END IF;
  body := jsonb_build_object('class',c,'date',d,'expected',expected,'changes',changes,'action',action,'reason',reason);
  PERFORM pg_advisory_xact_lock(hashtextextended('academic-attendance-request:'||t||':'||req,0));
  SELECT * INTO e FROM public.academic_class_attendance_events WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF e.actor_id<>a OR e.payload IS DISTINCT FROM body THEN RAISE EXCEPTION 'ID permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('revision',e.revision,'alreadyApplied',true);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('academic-attendance:'||t||':'||c||':'||d,0));
  INSERT INTO public.academic_class_attendance(tenant_id,class_id,attendance_date,updated_by)
    VALUES(t,c,d,a) ON CONFLICT (tenant_id,class_id,attendance_date) DO NOTHING;
  SELECT * INTO s FROM public.academic_class_attendance WHERE tenant_id=t AND class_id=c AND attendance_date=d FOR UPDATE;
  IF s.revision<>expected THEN RAISE EXCEPTION 'Kehadiran berubah di perangkat lain. Muat ulang sebelum menyimpan.' USING ERRCODE='40001'; END IF;
  IF action='mark' AND s.locked THEN RAISE EXCEPTION 'Kehadiran sudah dikunci' USING ERRCODE='55000'; END IF;
  IF action='lock' AND (s.locked OR NOT EXISTS (
    SELECT 1 FROM public.students st WHERE st.tenant_id=t AND st.class_id=c AND lower(btrim(st.status)) NOT IN
      ('archived','archive','arsip','inactive','nonaktif','tidak aktif','alumni','graduated','lulus','dikeluarkan'))
    OR EXISTS (SELECT 1 FROM public.students st WHERE st.tenant_id=t AND st.class_id=c AND lower(btrim(st.status)) NOT IN
      ('archived','archive','arsip','inactive','nonaktif','tidak aktif','alumni','graduated','lulus','dikeluarkan')
      AND NOT EXISTS (SELECT 1 FROM public.academic_class_attendance_marks m WHERE m.tenant_id=t AND m.session_id=s.id AND m.student_id=st.id))) THEN
    RAISE EXCEPTION 'Semua santri harus dicatat sebelum dikunci' USING ERRCODE='55000'; END IF;
  IF action='unlock' AND NOT s.locked THEN RAISE EXCEPTION 'Kehadiran belum dikunci' USING ERRCODE='55000'; END IF;
  IF action='mark' THEN
    FOR item IN SELECT value FROM jsonb_array_elements(changes) LOOP
      IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR coalesce(item->>'id','') !~ '^[0-9a-fA-F-]{36}$'
        OR coalesce(item->>'status','') NOT IN ('Hadir','Sakit','Izin','Alfa','Terlambat') THEN
        RAISE EXCEPTION 'Baris kehadiran tidak valid' USING ERRCODE='22023'; END IF;
      BEGIN sid := (item->>'id')::uuid; EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'ID santri tidak valid' USING ERRCODE='22023'; END;
      IF sid=ANY(seen) THEN RAISE EXCEPTION 'Santri berulang' USING ERRCODE='22023'; END IF;
      seen := array_append(seen,sid);
      SELECT * INTO v_student FROM public.students WHERE tenant_id=t AND id=sid FOR SHARE;
      IF NOT FOUND OR v_student.class_id IS DISTINCT FROM c OR (r='ustadz' AND v_student.organization_unit_id IS DISTINCT FROM
        (SELECT organization_unit_id FROM public.profiles WHERE tenant_id=t AND user_id=a)) OR lower(btrim(v_student.status)) IN
        ('archived','archive','arsip','inactive','nonaktif','tidak aktif','alumni','graduated','lulus','dikeluarkan') THEN
        RAISE EXCEPTION 'Santri tidak aktif atau di luar kelas' USING ERRCODE='42501'; END IF;
      SELECT status INTO old_status FROM public.academic_class_attendance_marks WHERE tenant_id=t AND session_id=s.id AND student_id=sid;
      IF old_status IS NOT NULL AND old_status<>item->>'status' AND length(btrim(coalesce(reason,'')))=0 THEN
        RAISE EXCEPTION 'Alasan koreksi wajib diisi' USING ERRCODE='22023'; END IF;
      INSERT INTO public.academic_class_attendance_marks(tenant_id,session_id,student_id,status,updated_by)
        VALUES(t,s.id,sid,item->>'status',a)
        ON CONFLICT (tenant_id,session_id,student_id) DO UPDATE SET status=EXCLUDED.status,updated_by=a,updated_at=now();
    END LOOP;
  END IF;
  UPDATE public.academic_class_attendance SET revision=revision+1,
    locked=CASE action WHEN 'lock' THEN true WHEN 'unlock' THEN false ELSE locked END,
    updated_by=a,updated_at=now() WHERE tenant_id=t AND id=s.id RETURNING * INTO s;
  INSERT INTO public.academic_class_attendance_events(tenant_id,session_id,request_id,actor_id,payload,revision)
    VALUES(t,s.id,req,a,body,s.revision);
  RETURN jsonb_build_object('revision',s.revision,'alreadyApplied',false);
END $$;
REVOKE ALL ON FUNCTION public.check_academic_class_attendance_scope(uuid,uuid,text,text,date),
  public.list_academic_attendance_classes(uuid,uuid,text,date),
  public.get_academic_class_attendance(uuid,uuid,text,text,date),
  public.save_academic_class_attendance(uuid,uuid,text,text,date,integer,uuid,jsonb,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_academic_class_attendance_scope(uuid,uuid,text,text,date),
  public.list_academic_attendance_classes(uuid,uuid,text,date),
  public.get_academic_class_attendance(uuid,uuid,text,text,date),
  public.save_academic_class_attendance(uuid,uuid,text,text,date,integer,uuid,jsonb,text,text) TO service_role;
COMMIT;
