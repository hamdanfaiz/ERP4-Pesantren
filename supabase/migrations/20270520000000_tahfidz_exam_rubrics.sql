-- Versioned examination rubrics. Existing completed results remain unchanged.
BEGIN;
CREATE FUNCTION public.valid_tahfidz_rubric(p_weights JSONB, p_grades JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE k TEXT; n NUMERIC; total NUMERIC := 0; previous NUMERIC := 101;
BEGIN
  IF jsonb_typeof(p_weights) IS DISTINCT FROM 'object' OR jsonb_typeof(p_grades) IS DISTINCT FROM 'object'
    OR (SELECT count(*) FROM jsonb_object_keys(p_weights)) <> 3
    OR (SELECT count(*) FROM jsonb_object_keys(p_grades)) <> 4 THEN RETURN false; END IF;
  FOREACH k IN ARRAY ARRAY['tajwid','makhraj','kelancaran'] LOOP
    IF jsonb_typeof(p_weights->k) IS DISTINCT FROM 'number' THEN RETURN false; END IF;
    n := (p_weights->>k)::numeric;
    IF n NOT BETWEEN 0 AND 100 OR n <> round(n, 2) THEN RETURN false; END IF;
    total := total + n;
  END LOOP;
  IF total <> 100 THEN RETURN false; END IF;
  FOREACH k IN ARRAY ARRAY['mumtaz','jayyid_jiddan','jayyid','maqbul'] LOOP
    IF jsonb_typeof(p_grades->k) IS DISTINCT FROM 'number' THEN RETURN false; END IF;
    n := (p_grades->>k)::numeric;
    IF n NOT BETWEEN 0 AND 100 OR n <> round(n, 2) OR n >= previous THEN RETURN false; END IF;
    previous := n;
  END LOOP;
  RETURN true;
END $$;
CREATE TABLE public.tahfidz_exam_rubrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  exam_type TEXT NOT NULL CHECK (exam_type IN ('tasmi','munaqasyah')),
  version INTEGER NOT NULL CHECK (version > 0), weights JSONB NOT NULL, grades JSONB NOT NULL,
  actor_id UUID NOT NULL, request_id UUID NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (public.valid_tahfidz_rubric(weights, grades)),
  UNIQUE (tenant_id, id), UNIQUE (tenant_id, exam_type, version), UNIQUE (tenant_id, request_id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES public.profiles(tenant_id, user_id)
);
CREATE TABLE public.tahfidz_exam_assessments (
  tenant_id UUID NOT NULL, session_id UUID NOT NULL, rubric_id UUID NOT NULL, actor_id UUID NOT NULL,
  request_id UUID NOT NULL, scores JSONB NOT NULL, final_score NUMERIC(5,2) NOT NULL CHECK (final_score BETWEEN 0 AND 100),
  predicate TEXT NOT NULL CHECK (predicate IN ('mumtaz','jayyid_jiddan','jayyid','maqbul','retest')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (tenant_id, session_id), UNIQUE (tenant_id, request_id),
  FOREIGN KEY (tenant_id, session_id) REFERENCES public.tahfidz_sessions(tenant_id, id),
  FOREIGN KEY (tenant_id, rubric_id) REFERENCES public.tahfidz_exam_rubrics(tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES public.profiles(tenant_id, user_id)
);
ALTER TABLE public.tahfidz_exam_rubrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tahfidz_exam_rubrics FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tahfidz_exam_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tahfidz_exam_assessments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.tahfidz_exam_rubrics, public.tahfidz_exam_assessments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.tahfidz_exam_rubrics, public.tahfidz_exam_assessments TO service_role;

CREATE FUNCTION public.save_tahfidz_exam_rubric(p_tenant UUID, p_actor UUID, p_request UUID, p_type TEXT, p_weights JSONB, p_grades JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE r public.tahfidz_exam_rubrics%ROWTYPE; v INTEGER; new_id UUID;
BEGIN
  IF p_request IS NULL OR p_type IS NULL OR p_type NOT IN ('tasmi','munaqasyah')
    OR NOT public.valid_tahfidz_rubric(p_weights, p_grades) THEN
    RAISE EXCEPTION 'Rubrik tidak valid' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p JOIN public.tenants t ON t.id=p.tenant_id
    WHERE p.tenant_id=p_tenant AND p.user_id=p_actor AND p.status='active' AND t.status='active' AND p.role IN ('admin','super_admin')) THEN
    RAISE EXCEPTION 'Akses rubrik ditolak' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('tahfidz-rubric:' || p_tenant::text || ':' || p_type, 0));
  SELECT * INTO r FROM public.tahfidz_exam_rubrics WHERE tenant_id=p_tenant AND request_id=p_request;
  IF FOUND THEN
    IF (r.actor_id,r.exam_type,r.weights,r.grades) IS DISTINCT FROM (p_actor,p_type,p_weights,p_grades) THEN
      RAISE EXCEPTION 'Kunci permintaan sudah digunakan' USING ERRCODE = '23505'; END IF;
    RETURN jsonb_build_object('id',r.id,'version',r.version);
  END IF;
  SELECT coalesce(max(version),0)+1 INTO v FROM public.tahfidz_exam_rubrics WHERE tenant_id=p_tenant AND exam_type=p_type;
  INSERT INTO public.tahfidz_exam_rubrics(tenant_id,exam_type,version,weights,grades,actor_id,request_id)
    VALUES(p_tenant,p_type,v,p_weights,p_grades,p_actor,p_request) RETURNING id INTO new_id;
  RETURN jsonb_build_object('id',new_id,'version',v);
END $$;

-- A configured rubric cannot be bypassed by the legacy direct completion API.
CREATE FUNCTION public.guard_tahfidz_exam_rubric()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.kind='exam' AND NEW.status='completed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('tahfidz-rubric:' || NEW.tenant_id::text || ':' || NEW.exam_type,0));
    IF EXISTS (SELECT 1 FROM public.tahfidz_exam_rubrics WHERE tenant_id=NEW.tenant_id AND exam_type=NEW.exam_type)
      AND NOT EXISTS (SELECT 1 FROM public.tahfidz_exam_assessments a WHERE a.tenant_id=NEW.tenant_id
        AND a.session_id=NEW.id AND a.final_score=NEW.score
        AND (CASE WHEN a.predicate='retest' THEN 'retest' ELSE 'pass' END)=NEW.outcome) THEN
      RAISE EXCEPTION 'Penilaian komponen wajib digunakan' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tahfidz_exam_rubric_guard BEFORE INSERT OR UPDATE ON public.tahfidz_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_tahfidz_exam_rubric();

CREATE FUNCTION public.complete_tahfidz_scored_exam(p_tenant UUID, p_actor UUID, p_role TEXT, p_session UUID, p_request UUID, p_scores JSONB, p_notes TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE s public.tahfidz_sessions%ROWTYPE; r public.tahfidz_exam_rubrics%ROWTYPE;
  a public.tahfidz_exam_assessments%ROWTYPE; k TEXT; n NUMERIC; final NUMERIC := 0; grade TEXT; outcome TEXT; result JSONB;
BEGIN
  IF p_request IS NULL OR jsonb_typeof(p_scores) IS DISTINCT FROM 'object'
    OR (SELECT count(*) FROM jsonb_object_keys(p_scores)) <> 3 OR length(coalesce(p_notes,'')) > 2000 THEN
    RAISE EXCEPTION 'Nilai komponen tidak valid' USING ERRCODE='22023'; END IF;
  FOREACH k IN ARRAY ARRAY['tajwid','makhraj','kelancaran'] LOOP
    IF jsonb_typeof(p_scores->k) IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Nilai komponen tidak valid' USING ERRCODE='22023'; END IF;
    n := (p_scores->>k)::numeric;
    IF n NOT BETWEEN 0 AND 100 OR n <> round(n,2) THEN RAISE EXCEPTION 'Nilai komponen tidak valid' USING ERRCODE='22023'; END IF;
  END LOOP;
  SELECT * INTO s FROM public.tahfidz_sessions WHERE tenant_id=p_tenant AND id=p_session FOR UPDATE;
  IF NOT FOUND OR s.kind <> 'exam' THEN RAISE EXCEPTION 'Ujian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('tahfidz-rubric:' || p_tenant::text || ':' || s.exam_type,0));
  SELECT * INTO a FROM public.tahfidz_exam_assessments WHERE tenant_id=p_tenant AND request_id=p_request;
  IF FOUND THEN
    IF (a.session_id,a.actor_id,a.scores) IS DISTINCT FROM (p_session,p_actor,p_scores) THEN
      RAISE EXCEPTION 'Kunci permintaan sudah digunakan' USING ERRCODE='23505'; END IF;
    -- The existing mutation also verifies the actor, role and notes on retries.
    final := a.final_score; grade := a.predicate;
  ELSE
    IF s.status <> 'scheduled' THEN RAISE EXCEPTION 'Ujian sudah ditutup' USING ERRCODE='23514'; END IF;
    SELECT * INTO r FROM public.tahfidz_exam_rubrics WHERE tenant_id=p_tenant AND exam_type=s.exam_type ORDER BY version DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Rubrik ujian belum diatur' USING ERRCODE='22023'; END IF;
    FOREACH k IN ARRAY ARRAY['tajwid','makhraj','kelancaran'] LOOP
      final := final + (p_scores->>k)::numeric * (r.weights->>k)::numeric / 100;
    END LOOP;
    final := round(final,2); grade := 'retest';
    FOREACH k IN ARRAY ARRAY['mumtaz','jayyid_jiddan','jayyid','maqbul'] LOOP
      IF final >= (r.grades->>k)::numeric THEN grade := k; EXIT; END IF;
    END LOOP;
    INSERT INTO public.tahfidz_exam_assessments(tenant_id,session_id,rubric_id,actor_id,request_id,scores,final_score,predicate)
      VALUES(p_tenant,p_session,r.id,p_actor,p_request,p_scores,final,grade);
  END IF;
  outcome := CASE WHEN grade='retest' THEN 'retest' ELSE 'pass' END;
  result := public.mutate_tenant_tahfidz_session(p_tenant,p_actor,p_role,p_session,'exam',NULL::uuid,NULL::uuid,NULL::uuid,
    NULL::text,NULL::smallint,NULL::smallint,NULL::timestamptz,NULL::smallint,NULL::text,'completed',final,outcome,p_notes,p_request);
  RETURN result || jsonb_build_object('score',final,'predicate',grade,'outcome',outcome);
END $$;
REVOKE ALL ON FUNCTION public.valid_tahfidz_rubric(jsonb,jsonb), public.guard_tahfidz_exam_rubric(),
  public.save_tahfidz_exam_rubric(uuid,uuid,uuid,text,jsonb,jsonb),
  public.complete_tahfidz_scored_exam(uuid,uuid,text,uuid,uuid,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.valid_tahfidz_rubric(jsonb,jsonb), public.guard_tahfidz_exam_rubric(),
  public.save_tahfidz_exam_rubric(uuid,uuid,uuid,text,jsonb,jsonb),
  public.complete_tahfidz_scored_exam(uuid,uuid,text,uuid,uuid,jsonb,text) TO service_role;
COMMIT;
