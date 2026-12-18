-- Separate guardian visits from leave permits. Reservations are per student.
BEGIN;
CREATE TABLE public.boarding_guardian_visits (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), student_id uuid NOT NULL,
  requester_id uuid NOT NULL, client_request_id uuid NOT NULL, visitors text[] NOT NULL,
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled','checked_in','completed')),
  decision_note text, checked_in_at timestamptz, checked_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,client_request_id),
  FOREIGN KEY(tenant_id,student_id) REFERENCES public.students(tenant_id,id),
  FOREIGN KEY(tenant_id,requester_id) REFERENCES public.profiles(tenant_id,user_id),
  CHECK(ends_at>starts_at AND ends_at-starts_at<=interval '4 hours'),
  CHECK(cardinality(visitors) BETWEEN 1 AND 4 AND array_position(visitors,NULL) IS NULL),
  CHECK(decision_note IS NULL OR length(decision_note)<=500)
);
CREATE INDEX boarding_guardian_visits_schedule_idx ON public.boarding_guardian_visits(tenant_id,student_id,starts_at);
CREATE TABLE public.boarding_guardian_visit_events (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), visit_id uuid NOT NULL,
  actor_id uuid NOT NULL, request_id uuid NOT NULL, status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,request_id),
  FOREIGN KEY(tenant_id,visit_id) REFERENCES public.boarding_guardian_visits(tenant_id,id),
  FOREIGN KEY(tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
ALTER TABLE public.boarding_guardian_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_guardian_visits FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_guardian_visit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_guardian_visit_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.boarding_guardian_visits,public.boarding_guardian_visit_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.boarding_guardian_visits TO service_role;
GRANT SELECT,INSERT ON public.boarding_guardian_visit_events TO service_role;

CREATE FUNCTION public.boarding_visit_actor(t uuid,a uuid,r text,perm text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE permissions jsonb;
BEGIN
  IF r IS NULL OR r NOT IN ('admin','super_admin','ustadz','wali_santri')
    OR (perm='boarding.action.request-visit' AND r<>'wali_santri')
    OR (perm='boarding.action.process-visit' AND r NOT IN ('admin','super_admin','ustadz')) THEN
    RAISE EXCEPTION 'Akses kunjungan ditolak' USING ERRCODE='42501'; END IF;
  SELECT p.module_permissions INTO permissions FROM public.profiles p JOIN public.tenants n ON n.id=p.tenant_id
    WHERE p.tenant_id=t AND p.user_id=a AND p.status='active' AND lower(p.role::text)=r AND n.status='active';
  IF NOT FOUND OR permissions->>'boarding'='false' OR permissions->>'boarding.tab.visits'='false'
    OR (perm<>'boarding.tab.visits' AND permissions->>'boarding.field.visit-contacts'='false') OR permissions->>perm='false' THEN
    RAISE EXCEPTION 'Akses kunjungan ditolak' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION public.boarding_visit_student_allowed(t uuid,a uuid,r text,s uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public.students st WHERE st.tenant_id=t AND st.id=s
   AND lower(coalesce(st.status,'')) NOT IN ('archived','alumni','graduated','inactive','nonaktif','tidak aktif','disabled','dikeluarkan')
   AND (r IN ('admin','super_admin')
     OR (r='ustadz' AND public.boarding_user_can_access_student(t,a,s))
     OR (r='wali_santri' AND EXISTS(
       SELECT 1 FROM public.guardian_students gs
       JOIN public.guardian_user_accounts gu ON (gu.tenant_id,gu.guardian_id)=(gs.tenant_id,gs.guardian_id)
       JOIN public.guardians g ON (g.tenant_id,g.id)=(gs.tenant_id,gs.guardian_id)
       JOIN public.profiles p ON (p.tenant_id,p.user_id)=(gu.tenant_id,gu.user_id) AND p.status='active' AND p.role='wali_santri'
       WHERE gs.tenant_id=t AND gs.student_id=s AND gu.user_id=a AND gu.status='active'
         AND lower(btrim(g.status)) IN ('active','aktif')))))
$$;
CREATE FUNCTION public.boarding_visit_snapshot(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE students jsonb; visits jsonb;
BEGIN
  PERFORM public.boarding_visit_actor(t,a,r,'boarding.tab.visits');
  IF (SELECT count(*) FROM public.students s WHERE s.tenant_id=t
      AND public.boarding_visit_student_allowed(t,a,r,s.id))>5000 THEN
    RAISE EXCEPTION 'Cakupan santri melebihi batas' USING ERRCODE='55000'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY s.name,s.id),'[]') INTO students
    FROM public.students s WHERE s.tenant_id=t AND public.boarding_visit_student_allowed(t,a,r,s.id);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'studentId',v.student_id,'studentName',s.name,
    'visitors',CASE WHEN (SELECT coalesce(p.module_permissions->>'boarding.field.visit-contacts','true')<>'false' FROM public.profiles p WHERE p.tenant_id=t AND p.user_id=a) THEN v.visitors ELSE NULL END,'startsAt',v.starts_at,'endsAt',v.ends_at,'status',v.status,'note',CASE WHEN (SELECT coalesce(p.module_permissions->>'boarding.field.visit-contacts','true')<>'false' FROM public.profiles p WHERE p.tenant_id=t AND p.user_id=a) THEN v.decision_note ELSE NULL END,
    'requesterId',v.requester_id) ORDER BY v.starts_at DESC,v.id),'[]') INTO visits
    FROM (SELECT * FROM public.boarding_guardian_visits q WHERE q.tenant_id=t
      AND public.boarding_visit_student_allowed(t,a,r,q.student_id)
      AND (r<>'wali_santri' OR q.requester_id=a) ORDER BY q.starts_at DESC,q.id LIMIT 1000) v
    JOIN public.students s ON (s.tenant_id,s.id)=(v.tenant_id,v.student_id);
  RETURN jsonb_build_object('students',students,'visits',visits);
END $$;
CREATE FUNCTION public.request_boarding_guardian_visit(t uuid,a uuid,r text,s uuid,names text[],
  start_at timestamptz,end_at timestamptz,req uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE old public.boarding_guardian_visits%ROWTYPE; v uuid; cleaned text[];
BEGIN
  PERFORM public.boarding_visit_actor(t,a,r,'boarding.action.request-visit');
  IF NOT public.boarding_visit_student_allowed(t,a,r,s) THEN
    RAISE EXCEPTION 'Relasi Wali dan santri tidak valid' USING ERRCODE='42501'; END IF;
  SELECT array_agg(btrim(n) ORDER BY ord) INTO cleaned FROM unnest(names) WITH ORDINALITY AS x(n,ord);
  IF req IS NULL OR cleaned IS NULL OR cardinality(cleaned) NOT BETWEEN 1 AND 4
    OR EXISTS(SELECT 1 FROM unnest(cleaned) n WHERE n IS NULL OR length(n) NOT BETWEEN 1 AND 120)
    OR start_at IS NULL OR end_at IS NULL OR end_at<=start_at OR end_at-start_at>interval '4 hours' THEN
    RAISE EXCEPTION 'Data kunjungan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('visit-request:'||t||':'||req,0));
  SELECT * INTO old FROM public.boarding_guardian_visits WHERE tenant_id=t AND client_request_id=req;
  IF FOUND THEN
    IF old.requester_id<>a OR old.student_id<>s OR old.visitors<>cleaned OR old.starts_at<>start_at OR old.ends_at<>end_at THEN
      RAISE EXCEPTION 'Kunci permintaan digunakan untuk data lain' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',old.id,'alreadyApplied',true);
  END IF;
  IF start_at<=now() OR start_at>now()+interval '90 days' THEN
    RAISE EXCEPTION 'Jadwal harus dalam 90 hari mendatang' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('visit-student:'||t||':'||s,0));
  IF EXISTS(SELECT 1 FROM public.boarding_guardian_visits q WHERE q.tenant_id=t AND q.student_id=s
    AND q.status IN ('pending','approved','checked_in') AND q.starts_at<end_at AND q.ends_at>start_at) THEN
    RAISE EXCEPTION 'Jadwal kunjungan santri bertumpang tindih' USING ERRCODE='23P01'; END IF;
  INSERT INTO public.boarding_guardian_visits(tenant_id,student_id,requester_id,client_request_id,visitors,starts_at,ends_at)
    VALUES(t,s,a,req,cleaned,start_at,end_at) RETURNING id INTO v;
  INSERT INTO public.boarding_guardian_visit_events(tenant_id,visit_id,actor_id,request_id,status) VALUES(t,v,a,req,'pending');
  RETURN jsonb_build_object('id',v,'alreadyApplied',false);
END $$;
CREATE FUNCTION public.transition_boarding_guardian_visit(t uuid,a uuid,r text,v uuid,target text,note text,req uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE current_visit public.boarding_guardian_visits%ROWTYPE; event public.boarding_guardian_visit_events%ROWTYPE;
BEGIN
  IF target='cancelled' THEN
    PERFORM public.boarding_visit_actor(t,a,r,'boarding.action.request-visit');
  ELSE PERFORM public.boarding_visit_actor(t,a,r,'boarding.action.process-visit'); END IF;
  IF req IS NULL OR target IS NULL OR target NOT IN ('approved','rejected','cancelled','checked_in','completed')
    OR (target='rejected' AND nullif(btrim(note),'') IS NULL) OR length(coalesce(note,''))>500 THEN
    RAISE EXCEPTION 'Perubahan kunjungan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('visit-request:'||t||':'||req,0));
  SELECT * INTO current_visit FROM public.boarding_guardian_visits WHERE tenant_id=t AND id=v FOR UPDATE;
  IF NOT FOUND OR NOT public.boarding_visit_student_allowed(t,a,r,current_visit.student_id)
    OR (r='wali_santri' AND current_visit.requester_id<>a) THEN
    RAISE EXCEPTION 'Kunjungan tidak dapat diakses' USING ERRCODE='42501'; END IF;
  SELECT * INTO event FROM public.boarding_guardian_visit_events WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF event.visit_id<>v OR event.actor_id<>a OR event.status<>target
      OR (target='rejected' AND current_visit.decision_note IS DISTINCT FROM btrim(note)) THEN
      RAISE EXCEPTION 'Kunci perubahan digunakan untuk data lain' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',v,'alreadyApplied',true);
  END IF;
  IF NOT ((current_visit.status='pending' AND target IN ('approved','rejected','cancelled'))
    OR (current_visit.status='approved' AND target IN ('cancelled','checked_in'))
    OR (current_visit.status='checked_in' AND target='completed')) THEN
    RAISE EXCEPTION 'Perubahan status tidak diizinkan' USING ERRCODE='23514'; END IF;
  IF target IN ('approved','checked_in') AND NOT public.boarding_visit_student_allowed(t,current_visit.requester_id,'wali_santri',current_visit.student_id) THEN
    RAISE EXCEPTION 'Relasi Wali dan santri sudah tidak aktif' USING ERRCODE='42501'; END IF;
  IF target IN ('approved','cancelled') AND now()>=current_visit.starts_at THEN
    RAISE EXCEPTION 'Jadwal kunjungan sudah dimulai' USING ERRCODE='23514'; END IF;
  IF target='checked_in' AND (now()<current_visit.starts_at OR now()>=current_visit.ends_at) THEN
    RAISE EXCEPTION 'Di luar waktu kunjungan' USING ERRCODE='23514'; END IF;
  UPDATE public.boarding_guardian_visits SET status=target,decision_note=CASE WHEN target='rejected' THEN btrim(note) ELSE decision_note END,
    checked_in_at=CASE WHEN target='checked_in' THEN now() ELSE checked_in_at END,
    checked_out_at=CASE WHEN target='completed' THEN now() ELSE checked_out_at END,updated_at=now()
    WHERE tenant_id=t AND id=v;
  INSERT INTO public.boarding_guardian_visit_events(tenant_id,visit_id,actor_id,request_id,status) VALUES(t,v,a,req,target);
  RETURN jsonb_build_object('id',v,'alreadyApplied',false);
END $$;
REVOKE ALL ON FUNCTION public.boarding_visit_actor(uuid,uuid,text,text),public.boarding_visit_student_allowed(uuid,uuid,text,uuid),
 public.boarding_visit_snapshot(uuid,uuid,text),public.request_boarding_guardian_visit(uuid,uuid,text,uuid,text[],timestamptz,timestamptz,uuid),
 public.transition_boarding_guardian_visit(uuid,uuid,text,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.boarding_visit_actor(uuid,uuid,text,text),public.boarding_visit_student_allowed(uuid,uuid,text,uuid),
 public.boarding_visit_snapshot(uuid,uuid,text),public.request_boarding_guardian_visit(uuid,uuid,text,uuid,text[],timestamptz,timestamptz,uuid),
 public.transition_boarding_guardian_visit(uuid,uuid,text,uuid,text,text,uuid) TO service_role;
COMMIT;
