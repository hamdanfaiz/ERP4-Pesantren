-- Serialize cohort changes with reviewed decisions and reject stale rankings.
BEGIN;
ALTER TABLE public.ppdb_selection_decisions ADD COLUMN cohort_hash text;
CREATE FUNCTION public.ppdb_selection_cohort_hash(t uuid,k uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT encode(sha256(convert_to(coalesce(string_agg(c.id::text||':'||public.ppdb_selection_evidence(c.workflow_data)::text,
    ',' ORDER BY c.id),''),'UTF8')),'hex')
  FROM public.candidates c WHERE c.tenant_id=t AND c.selection_track_id=k AND c.stage<>'Rejected'
$$;
CREATE FUNCTION public.ppdb_selection_cohort_token(t uuid,a uuid,r text,k uuid) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF r IS NULL OR r NOT IN ('admin','super_admin') OR NOT EXISTS(
    SELECT 1 FROM public.profiles f JOIN public.tenants x ON x.id=f.tenant_id
    WHERE f.tenant_id=t AND f.user_id=a AND f.status='active' AND lower(f.role::text)=r AND x.status='active'
  ) OR NOT EXISTS(SELECT 1 FROM public.ppdb_selection_tracks WHERE tenant_id=t AND id=k AND active) THEN
    RAISE EXCEPTION 'Akses jalur ditolak' USING ERRCODE='42501'; END IF;
  RETURN public.ppdb_selection_cohort_hash(t,k);
END $$;
CREATE FUNCTION public.ppdb_lock_candidate_cohort() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t uuid; old_k uuid; new_k uuid;
BEGIN
  IF TG_OP<>'INSERT' THEN t:=OLD.tenant_id; old_k:=OLD.selection_track_id; END IF;
  IF TG_OP<>'DELETE' THEN t:=NEW.tenant_id; new_k:=NEW.selection_track_id; END IF;
  -- Consistent order when moving between tracks.
  PERFORM 1 FROM public.ppdb_selection_tracks WHERE tenant_id=t AND id IN (old_k,new_k) ORDER BY id FOR SHARE;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ppdb_candidate_cohort_lock BEFORE INSERT OR DELETE OR UPDATE OF workflow_data,stage,selection_track_id,grade_level_reference_id
  ON public.candidates FOR EACH ROW EXECUTE FUNCTION public.ppdb_lock_candidate_cohort();
CREATE FUNCTION public.ppdb_guard_decision_cohort() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE h text;
BEGIN
  IF TG_OP='INSERT' THEN
    NEW.cohort_hash:=public.ppdb_selection_cohort_hash(NEW.tenant_id,NEW.track_id);
  ELSIF NEW.state='approved' AND OLD.state='pending' THEN
    h:=public.ppdb_selection_cohort_hash(NEW.tenant_id,NEW.track_id);
    IF OLD.cohort_hash IS NULL OR OLD.cohort_hash<>h THEN
      RAISE EXCEPTION 'Kelompok seleksi berubah, tolak usulan dan buat ulang' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ppdb_decision_cohort_guard BEFORE INSERT OR UPDATE OF state ON public.ppdb_selection_decisions
  FOR EACH ROW EXECUTE FUNCTION public.ppdb_guard_decision_cohort();
CREATE FUNCTION public.ppdb_selection_decision_checked(t uuid,a uuid,r text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE tr public.ppdb_selection_tracks%ROWTYPE;
BEGIN
  IF p->>'action'='request' THEN
    tr:=public.ppdb_lock_selection_track(t,(p->>'trackId')::uuid);
    IF tr.id IS NULL OR p->>'cohortHash' IS DISTINCT FROM public.ppdb_selection_cohort_hash(t,tr.id) THEN
      RAISE EXCEPTION 'Kelompok seleksi berubah, muat ulang' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN public.ppdb_selection_decision_mutate(t,a,r,p);
END $$;
REVOKE ALL ON FUNCTION public.ppdb_selection_cohort_hash(uuid,uuid),public.ppdb_selection_cohort_token(uuid,uuid,text,uuid),
  public.ppdb_lock_candidate_cohort(),public.ppdb_guard_decision_cohort(),public.ppdb_selection_decision_checked(uuid,uuid,text,jsonb)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ppdb_selection_cohort_hash(uuid,uuid),public.ppdb_selection_cohort_token(uuid,uuid,text,uuid),
  public.ppdb_selection_decision_checked(uuid,uuid,text,jsonb) TO service_role;
COMMIT;
