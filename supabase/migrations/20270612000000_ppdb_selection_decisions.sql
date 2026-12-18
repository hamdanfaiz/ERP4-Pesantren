-- Reviewed, auditable decisions for explicitly assigned admission tracks.
BEGIN;
CREATE UNIQUE INDEX ppdb_selection_tracks_tenant_id_uq ON public.ppdb_selection_tracks(tenant_id,id);
CREATE TABLE public.ppdb_selection_decisions (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), candidate_id uuid NOT NULL,
  track_id uuid NOT NULL, track_revision integer NOT NULL CHECK(track_revision>0),
  outcome text NOT NULL CHECK(outcome IN ('accepted','reserve','rejected')),
  reserve_order integer, reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
  policy jsonb NOT NULL, evidence jsonb NOT NULL, score numeric(5,2) NOT NULL CHECK(score BETWEEN 0 AND 100),
  rank integer NOT NULL CHECK(rank BETWEEN 1 AND 5000),
  requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','declined','superseded')),
  reviewed_by uuid, reviewed_at timestamptz, review_reason text,
  PRIMARY KEY(tenant_id,id),
  FOREIGN KEY(tenant_id,candidate_id) REFERENCES public.candidates(tenant_id,id),
  FOREIGN KEY(tenant_id,track_id) REFERENCES public.ppdb_selection_tracks(tenant_id,id),
  FOREIGN KEY(tenant_id,requested_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,reviewed_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK((outcome='reserve' AND reserve_order IS NOT NULL AND reserve_order BETWEEN 1 AND 5000) OR (outcome<>'reserve' AND reserve_order IS NULL)),
  CHECK((state='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_reason IS NULL)
    OR (state<>'pending' AND reviewed_by IS NOT NULL AND reviewed_by<>requested_by AND reviewed_at IS NOT NULL
      AND review_reason IS NOT NULL AND length(btrim(review_reason)) BETWEEN 3 AND 1000))
);
CREATE UNIQUE INDEX ppdb_decision_pending ON public.ppdb_selection_decisions(tenant_id,candidate_id) WHERE state='pending';
CREATE UNIQUE INDEX ppdb_decision_current ON public.ppdb_selection_decisions(tenant_id,candidate_id) WHERE state='approved';
CREATE UNIQUE INDEX ppdb_decision_reserve_order ON public.ppdb_selection_decisions(tenant_id,track_id,reserve_order)
  WHERE state='approved' AND outcome='reserve';
ALTER TABLE public.ppdb_selection_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ppdb_selection_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ppdb_selection_decisions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.ppdb_selection_decisions TO service_role;
GRANT UPDATE(state,reviewed_by,reviewed_at,review_reason) ON public.ppdb_selection_decisions TO service_role;

CREATE FUNCTION public.ppdb_selection_evidence(w jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_build_object('examScores',w->'examScores','interviewScores',w->'interviewScores','religiousScores',w->'religiousScores')
$$;
-- Once a track has been assigned, acceptance must be backed by an approved decision.
-- Previously accepted applications and applications without a track retain their existing workflow.
CREATE FUNCTION public.ppdb_guard_selection_decision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.selection_track_id IS DISTINCT FROM OLD.selection_track_id OR
    NEW.grade_level_reference_id IS DISTINCT FROM OLD.grade_level_reference_id THEN
    IF OLD.stage IN ('Accepted','Rejected') OR EXISTS(SELECT 1 FROM public.ppdb_selection_decisions
      WHERE tenant_id=OLD.tenant_id AND candidate_id=OLD.id AND state IN ('pending','approved')) THEN
      RAISE EXCEPTION 'Jalur calon dengan keputusan aktif tidak dapat diubah' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage AND NEW.selection_track_id IS NOT NULL AND NEW.stage='Accepted' AND NOT EXISTS(
    SELECT 1 FROM public.ppdb_selection_decisions WHERE tenant_id=NEW.tenant_id AND candidate_id=NEW.id
      AND track_id=NEW.selection_track_id AND state='approved' AND outcome='accepted'
  ) THEN RAISE EXCEPTION 'Penerimaan memerlukan persetujuan seleksi' USING ERRCODE='23514'; END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage AND EXISTS(SELECT 1 FROM public.ppdb_selection_decisions
    WHERE tenant_id=NEW.tenant_id AND candidate_id=NEW.id AND state='approved'
      AND ((outcome='accepted' AND NEW.stage<>'Accepted') OR (outcome='rejected' AND NEW.stage<>'Rejected')
        OR (outcome='reserve' AND NEW.stage<>'Interview'))) THEN
    RAISE EXCEPTION 'Tahap terkait keputusan seleksi tidak dapat diubah langsung' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER candidates_guard_selection_decision BEFORE UPDATE OF stage,selection_track_id,grade_level_reference_id
  ON public.candidates FOR EACH ROW EXECUTE FUNCTION public.ppdb_guard_selection_decision();
CREATE FUNCTION public.ppdb_guard_track_quota() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.quota < OLD.quota AND NEW.quota < (SELECT count(*) FROM public.candidates
    WHERE tenant_id=NEW.tenant_id AND selection_track_id=NEW.id AND stage='Accepted') THEN
    RAISE EXCEPTION 'Kuota lebih kecil dari jumlah yang diterima' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ppdb_track_quota_guard BEFORE UPDATE OF quota ON public.ppdb_selection_tracks
  FOR EACH ROW EXECUTE FUNCTION public.ppdb_guard_track_quota();
-- Lock the track without granting the service role direct write access to track settings.
CREATE FUNCTION public.ppdb_lock_selection_track(t uuid,k uuid) RETURNS public.ppdb_selection_tracks
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT * FROM public.ppdb_selection_tracks WHERE tenant_id=t AND id=k FOR UPDATE
$$;

CREATE FUNCTION public.ppdb_selection_decision_mutate(t uuid,a uuid,r text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE c public.candidates%ROWTYPE; tr public.ppdb_selection_tracks%ROWTYPE;
  d public.ppdb_selection_decisions%ROWTYPE; old_d public.ppdb_selection_decisions%ROWTYPE;
  act text:=p->>'action'; why text:=btrim(coalesce(p->>'reason','')); ident uuid; v_outcome text; n integer;
BEGIN
  IF r NOT IN ('admin','super_admin') OR r IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.profiles f JOIN public.tenants x ON x.id=f.tenant_id
    WHERE f.tenant_id=t AND f.user_id=a AND f.status='active' AND lower(f.role::text)=r AND x.status='active'
  ) THEN RAISE EXCEPTION 'Akses ditolak' USING ERRCODE='42501'; END IF;
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR length(why) NOT BETWEEN 3 AND 1000
    OR act NOT IN ('request','approve','decline') OR act IS NULL THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  IF act='request' THEN
    ident:=(p->>'requestId')::uuid;
    IF ident IS NULL THEN RAISE EXCEPTION 'Identitas permintaan diperlukan' USING ERRCODE='22023'; END IF;
    SELECT * INTO d FROM public.ppdb_selection_decisions WHERE tenant_id=t AND id=ident;
    IF FOUND THEN
      IF d.requested_by=a AND d.candidate_id=(p->>'candidateId')::uuid AND d.track_id=(p->>'trackId')::uuid
        AND d.track_revision=(p->>'trackRevision')::int AND d.outcome=p->>'outcome'
        AND d.reserve_order IS NOT DISTINCT FROM (p->>'reserveOrder')::int AND d.reason=why
        AND d.policy=p->'policy' AND d.evidence=p->'evidence' AND d.score=(p->>'score')::numeric AND d.rank=(p->>'rank')::int THEN
        RETURN jsonb_build_object('id',d.id);
      END IF;
      RAISE EXCEPTION 'Identitas permintaan sudah digunakan' USING ERRCODE='23505';
    END IF;
    tr:=public.ppdb_lock_selection_track(t,(p->>'trackId')::uuid);
    IF tr.id IS NULL OR NOT tr.active OR tr.revision IS DISTINCT FROM (p->>'trackRevision')::int THEN
      RAISE EXCEPTION 'Jalur berubah, muat ulang' USING ERRCODE='23505'; END IF;
    SELECT * INTO c FROM public.candidates WHERE tenant_id=t AND id=(p->>'candidateId')::uuid FOR UPDATE;
    IF NOT FOUND OR c.selection_track_id IS DISTINCT FROM tr.id OR c.grade_level_reference_id IS DISTINCT FROM tr.grade_id
      OR c.stage<>'Interview' OR public.ppdb_selection_evidence(c.workflow_data) IS DISTINCT FROM p->'evidence' THEN
      RAISE EXCEPTION 'Calon atau nilai berubah, muat ulang' USING ERRCODE='23514'; END IF;
    SELECT * INTO old_d FROM public.ppdb_selection_decisions WHERE tenant_id=t AND candidate_id=c.id AND state='approved';
    IF FOUND AND old_d.outcome<>'reserve' THEN RAISE EXCEPTION 'Keputusan sudah final' USING ERRCODE='23514'; END IF;
    v_outcome:=p->>'outcome';
    IF v_outcome NOT IN ('accepted','reserve','rejected') OR v_outcome IS NULL OR
      jsonb_typeof(p->'policy') IS DISTINCT FROM 'object' OR (p->'policy'->>'quota')::int IS DISTINCT FROM tr.quota THEN
      RAISE EXCEPTION 'Kebijakan tidak valid' USING ERRCODE='22023'; END IF;
    INSERT INTO public.ppdb_selection_decisions(tenant_id,id,candidate_id,track_id,track_revision,outcome,reserve_order,reason,
      policy,evidence,score,rank,requested_by)
    VALUES(t,ident,c.id,tr.id,tr.revision,v_outcome,(p->>'reserveOrder')::int,why,p->'policy',p->'evidence',
      (p->>'score')::numeric,(p->>'rank')::int,a) RETURNING id INTO ident;
  ELSE
    SELECT * INTO d FROM public.ppdb_selection_decisions WHERE tenant_id=t AND id=(p->>'id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Usulan tidak ditemukan' USING ERRCODE='P0002'; END IF;
    tr:=public.ppdb_lock_selection_track(t,d.track_id);
    SELECT * INTO c FROM public.candidates WHERE tenant_id=t AND id=d.candidate_id FOR UPDATE;
    SELECT * INTO d FROM public.ppdb_selection_decisions WHERE tenant_id=t AND id=d.id FOR UPDATE;
    IF d.reviewed_by=a AND d.review_reason=why AND
      ((act='approve' AND d.state IN ('approved','superseded')) OR (act='decline' AND d.state='declined')) THEN
      RETURN jsonb_build_object('id',d.id);
    END IF;
    IF d.state<>'pending' OR d.requested_by=a THEN
      RAISE EXCEPTION 'Diperlukan pemeriksa lain untuk usulan menunggu' USING ERRCODE='55000'; END IF;
    IF act='decline' THEN
      UPDATE public.ppdb_selection_decisions SET state='declined',reviewed_by=a,reviewed_at=now(),review_reason=why
        WHERE tenant_id=t AND id=d.id;
    ELSE
      IF NOT tr.active OR tr.revision<>d.track_revision OR c.selection_track_id IS DISTINCT FROM tr.id
        OR c.stage<>'Interview' OR public.ppdb_selection_evidence(c.workflow_data) IS DISTINCT FROM d.evidence THEN
        RAISE EXCEPTION 'Jalur atau nilai berubah, tolak usulan dan buat ulang' USING ERRCODE='23514'; END IF;
      IF d.outcome='accepted' THEN
        SELECT count(*) INTO n FROM public.candidates WHERE tenant_id=t AND selection_track_id=tr.id AND stage='Accepted';
        IF n>=tr.quota THEN RAISE EXCEPTION 'Kuota jalur penuh' USING ERRCODE='23514'; END IF;
      END IF;
      UPDATE public.ppdb_selection_decisions SET state='superseded' WHERE tenant_id=t AND candidate_id=c.id
        AND state='approved' AND outcome='reserve';
      UPDATE public.ppdb_selection_decisions SET state='approved',reviewed_by=a,reviewed_at=now(),review_reason=why
        WHERE tenant_id=t AND id=d.id;
      IF d.outcome IN ('accepted','rejected') THEN
        IF NOT public.update_ppdb_candidate_guarded(t,a,c.id,jsonb_build_object('stage',
          CASE WHEN d.outcome='accepted' THEN 'Accepted' ELSE 'Rejected' END),'{}','{}') THEN
          RAISE EXCEPTION 'Calon tidak ditemukan' USING ERRCODE='P0002'; END IF;
      END IF;
    END IF;
    ident:=d.id;
  END IF;
  RETURN jsonb_build_object('id',ident);
END $$;
CREATE FUNCTION public.ppdb_selection_decision_list(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF r IS NULL OR r NOT IN ('admin','super_admin') OR NOT EXISTS(
    SELECT 1 FROM public.profiles f JOIN public.tenants x ON x.id=f.tenant_id
    WHERE f.tenant_id=t AND f.user_id=a AND f.status='active' AND lower(f.role::text)=r AND x.status='active'
  ) THEN RAISE EXCEPTION 'Akses ditolak' USING ERRCODE='42501'; END IF;
  IF (SELECT count(*) FROM public.ppdb_selection_decisions WHERE tenant_id=t AND state='pending')>500 THEN
    RAISE EXCEPTION 'Terlalu banyak usulan menunggu' USING ERRCODE='54000'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.requested_at DESC,x.id) FROM (
    SELECT d.id,d.candidate_id,d.track_id,d.outcome,d.reserve_order,d.reason,d.policy,d.score,d.rank,d.requested_by,
      d.requested_at,d.state,d.reviewed_by,d.reviewed_at,d.review_reason,c.name,c.registration_id
    FROM public.ppdb_selection_decisions d JOIN public.candidates c ON (c.tenant_id,c.id)=(d.tenant_id,d.candidate_id)
    WHERE d.tenant_id=t AND (d.state='pending' OR d.id IN (
      SELECT id FROM public.ppdb_selection_decisions WHERE tenant_id=t AND state<>'pending'
        ORDER BY requested_at DESC,id LIMIT 100))
  ) x),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.ppdb_selection_evidence(jsonb),public.ppdb_guard_selection_decision(),
  public.ppdb_guard_track_quota(),public.ppdb_selection_decision_mutate(uuid,uuid,text,jsonb),
  public.ppdb_selection_decision_list(uuid,uuid,text),public.ppdb_lock_selection_track(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ppdb_selection_evidence(jsonb),public.ppdb_selection_decision_mutate(uuid,uuid,text,jsonb),
  public.ppdb_selection_decision_list(uuid,uuid,text),public.ppdb_lock_selection_track(uuid,uuid) TO service_role;
COMMIT;
