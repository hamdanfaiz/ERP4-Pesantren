-- Optional per-tenant visit spaces. The first space enables capacity enforcement.
-- Existing future reservations must be settled before enabling spaces.
BEGIN;
CREATE TABLE public.boarding_visit_spaces (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  capacity integer NOT NULL CHECK (capacity BETWEEN 2 AND 1000),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id)
);
CREATE UNIQUE INDEX boarding_visit_space_name_uq ON public.boarding_visit_spaces(tenant_id,lower(btrim(name)));
CREATE TABLE public.boarding_visit_space_events (
  tenant_id uuid NOT NULL, request_id uuid NOT NULL, space_id uuid NOT NULL,
  actor_id uuid NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,request_id),
  FOREIGN KEY (tenant_id,space_id) REFERENCES public.boarding_visit_spaces(tenant_id,id),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
ALTER TABLE public.boarding_visit_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_visit_spaces FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_visit_space_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_visit_space_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.boarding_visit_spaces, public.boarding_visit_space_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.boarding_visit_spaces TO service_role;
GRANT SELECT,INSERT ON public.boarding_visit_space_events TO service_role;
ALTER TABLE public.boarding_guardian_visits ADD COLUMN space_id uuid;
ALTER TABLE public.boarding_guardian_visits ADD CONSTRAINT boarding_visit_space_fk
  FOREIGN KEY (tenant_id,space_id) REFERENCES public.boarding_visit_spaces(tenant_id,id);
CREATE INDEX boarding_visit_space_schedule_idx ON public.boarding_guardian_visits(tenant_id,space_id,starts_at,ends_at)
  WHERE status IN ('pending','approved','checked_in');

-- Serialize all reservations and space changes per tenant. Check occupancy at
-- each interval start, so disjoint reservations are never counted together.
CREATE FUNCTION public.boarding_visit_capacity_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE cap integer; occupied bigint; moment timestamptz;
BEGIN
  IF NEW.status NOT IN ('pending','approved','checked_in') THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('boarding-visit-capacity:'||NEW.tenant_id,0));
  IF NOT EXISTS (SELECT 1 FROM public.boarding_visit_spaces WHERE tenant_id=NEW.tenant_id) THEN
    IF NEW.space_id IS NOT NULL THEN RAISE EXCEPTION 'Ruang kunjungan tidak ditemukan' USING ERRCODE='23514'; END IF;
    RETURN NEW;
  END IF;
  SELECT capacity INTO cap FROM public.boarding_visit_spaces
    WHERE tenant_id=NEW.tenant_id AND id=NEW.space_id AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pilih ruang kunjungan aktif' USING ERRCODE='23514'; END IF;
  FOR moment IN
    SELECT NEW.starts_at UNION
    SELECT v.starts_at FROM public.boarding_guardian_visits v
      WHERE v.tenant_id=NEW.tenant_id AND v.space_id=NEW.space_id AND v.id<>NEW.id
        AND v.status IN ('pending','approved','checked_in')
        AND v.starts_at>NEW.starts_at AND v.starts_at<NEW.ends_at
  LOOP
    SELECT coalesce(sum(cardinality(v.visitors)+1),0) INTO occupied
      FROM public.boarding_guardian_visits v
      WHERE v.tenant_id=NEW.tenant_id AND v.space_id=NEW.space_id AND v.id<>NEW.id
        AND v.status IN ('pending','approved','checked_in') AND v.starts_at<=moment AND v.ends_at>moment;
    IF occupied+cardinality(NEW.visitors)+1>cap THEN
      RAISE EXCEPTION 'Kapasitas ruang kunjungan tidak mencukupi pada jadwal ini' USING ERRCODE='23P01';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER boarding_visit_capacity_guard BEFORE INSERT OR UPDATE OF space_id,starts_at,ends_at,visitors,status
  ON public.boarding_guardian_visits FOR EACH ROW EXECUTE FUNCTION public.boarding_visit_capacity_guard();

CREATE FUNCTION public.save_boarding_visit_space(t uuid,a uuid,r text,space uuid,space_name text,cap integer,
  enabled boolean,req uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE old public.boarding_visit_spaces%ROWTYPE; event public.boarding_visit_space_events%ROWTYPE;
  target uuid; body jsonb; n text:=btrim(space_name);
BEGIN
  PERFORM public.boarding_visit_actor(t,a,r,'boarding.action.manage-visit-spaces');
  IF r NOT IN ('admin','super_admin') THEN RAISE EXCEPTION 'Akses pengaturan ruang ditolak' USING ERRCODE='42501'; END IF;
  IF req IS NULL OR n IS NULL OR length(n) NOT BETWEEN 1 AND 120 OR cap IS NULL OR cap NOT BETWEEN 2 AND 1000 OR enabled IS NULL THEN
    RAISE EXCEPTION 'Data ruang kunjungan tidak valid' USING ERRCODE='22023'; END IF;
  body:=jsonb_build_object('space',space,'name',n,'capacity',cap,'active',enabled);
  PERFORM pg_advisory_xact_lock(hashtextextended('boarding-visit-capacity:'||t,0));
  SELECT * INTO event FROM public.boarding_visit_space_events WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF event.actor_id<>a OR event.payload<>body THEN RAISE EXCEPTION 'Kunci permintaan digunakan untuk data lain' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',event.space_id,'alreadyApplied',true);
  END IF;
  IF space IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.boarding_visit_spaces WHERE tenant_id=t)
      AND EXISTS (SELECT 1 FROM public.boarding_guardian_visits WHERE tenant_id=t AND space_id IS NULL
        AND status IN ('pending','approved','checked_in') AND ends_at>now()) THEN
      RAISE EXCEPTION 'Selesaikan atau batalkan kunjungan mendatang tanpa ruang sebelum mengaktifkan kapasitas' USING ERRCODE='23514';
    END IF;
    IF NOT enabled THEN RAISE EXCEPTION 'Ruang baru harus aktif' USING ERRCODE='22023'; END IF;
    INSERT INTO public.boarding_visit_spaces(tenant_id,name,capacity) VALUES(t,n,cap) RETURNING id INTO target;
  ELSE
    SELECT * INTO old FROM public.boarding_visit_spaces WHERE tenant_id=t AND id=space FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ruang kunjungan tidak ditemukan' USING ERRCODE='P0002'; END IF;
    IF (NOT enabled OR cap<old.capacity) AND EXISTS (
      SELECT 1 FROM public.boarding_guardian_visits WHERE tenant_id=t AND space_id=space
        AND status IN ('pending','approved','checked_in') AND ends_at>now()
    ) THEN RAISE EXCEPTION 'Selesaikan atau batalkan reservasi mendatang sebelum menonaktifkan atau mengurangi kapasitas' USING ERRCODE='23514'; END IF;
    UPDATE public.boarding_visit_spaces SET name=n,capacity=cap,active=enabled,updated_at=now()
      WHERE tenant_id=t AND id=space RETURNING id INTO target;
  END IF;
  INSERT INTO public.boarding_visit_space_events(tenant_id,request_id,space_id,actor_id,payload) VALUES(t,req,target,a,body);
  RETURN jsonb_build_object('id',target,'alreadyApplied',false);
END $$;

CREATE FUNCTION public.request_boarding_guardian_visit_in_space(t uuid,a uuid,r text,s uuid,names text[],
  start_at timestamptz,end_at timestamptz,req uuid,space uuid) RETURNS jsonb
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
    IF old.requester_id<>a OR old.student_id<>s OR old.visitors<>cleaned OR old.starts_at<>start_at
      OR old.ends_at<>end_at OR old.space_id IS DISTINCT FROM space THEN
      RAISE EXCEPTION 'Kunci permintaan digunakan untuk data lain' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',old.id,'alreadyApplied',true);
  END IF;
  IF start_at<=now() OR start_at>now()+interval '90 days' THEN
    RAISE EXCEPTION 'Jadwal harus dalam 90 hari mendatang' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('visit-student:'||t||':'||s,0));
  IF EXISTS(SELECT 1 FROM public.boarding_guardian_visits q WHERE q.tenant_id=t AND q.student_id=s
    AND q.status IN ('pending','approved','checked_in') AND q.starts_at<end_at AND q.ends_at>start_at) THEN
    RAISE EXCEPTION 'Jadwal kunjungan santri bertumpang tindih' USING ERRCODE='23P01'; END IF;
  INSERT INTO public.boarding_guardian_visits(tenant_id,student_id,requester_id,client_request_id,visitors,starts_at,ends_at,space_id)
    VALUES(t,s,a,req,cleaned,start_at,end_at,space) RETURNING id INTO v;
  INSERT INTO public.boarding_guardian_visit_events(tenant_id,visit_id,actor_id,request_id,status) VALUES(t,v,a,req,'pending');
  RETURN jsonb_build_object('id',v,'alreadyApplied',false);
END $$;

CREATE FUNCTION public.boarding_visit_snapshot_with_spaces(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE base jsonb; spaces jsonb; visits jsonb;
BEGIN
  base:=public.boarding_visit_snapshot(t,a,r);
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'capacity',s.capacity,'active',s.active)
    ORDER BY s.name,s.id),'[]') INTO spaces FROM public.boarding_visit_spaces s
    WHERE s.tenant_id=t AND (s.active OR r IN ('admin','super_admin'));
  SELECT coalesce(jsonb_agg(j.value||jsonb_build_object('spaceId',v.space_id,'spaceName',s.name) ORDER BY j.ordinality),'[]')
    INTO visits FROM jsonb_array_elements(base->'visits') WITH ORDINALITY j(value,ordinality)
    JOIN public.boarding_guardian_visits v ON v.tenant_id=t AND v.id=(j.value->>'id')::uuid
    LEFT JOIN public.boarding_visit_spaces s ON (s.tenant_id,s.id)=(v.tenant_id,v.space_id);
  RETURN base||jsonb_build_object('spaces',spaces,'visits',visits,'capacityRequired',
    EXISTS(SELECT 1 FROM public.boarding_visit_spaces WHERE tenant_id=t));
END $$;
REVOKE ALL ON FUNCTION public.boarding_visit_capacity_guard(),
  public.save_boarding_visit_space(uuid,uuid,text,uuid,text,integer,boolean,uuid),
  public.request_boarding_guardian_visit_in_space(uuid,uuid,text,uuid,text[],timestamptz,timestamptz,uuid,uuid),
  public.boarding_visit_snapshot_with_spaces(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.boarding_visit_capacity_guard(),
  public.save_boarding_visit_space(uuid,uuid,text,uuid,text,integer,boolean,uuid),
  public.request_boarding_guardian_visit_in_space(uuid,uuid,text,uuid,text[],timestamptz,timestamptz,uuid,uuid),
  public.boarding_visit_snapshot_with_spaces(uuid,uuid,text) TO service_role;
COMMIT;
