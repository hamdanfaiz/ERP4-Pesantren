-- Consolidation is a separately approved reporting snapshot. It never posts to entity ledgers.
BEGIN;
CREATE TABLE public.accounting_consolidation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, parent_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 160), config jsonb NOT NULL, snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','discarded')),
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), reviewed_by uuid, reviewed_at timestamptz,
  FOREIGN KEY (tenant_id,parent_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,reviewed_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK ((status='approved' AND reviewed_by IS NOT NULL AND reviewed_by<>created_by AND reviewed_at IS NOT NULL)
    OR (status<>'approved' AND reviewed_by IS NULL AND reviewed_at IS NULL))
);
CREATE INDEX accounting_consolidation_runs_scope_idx ON public.accounting_consolidation_runs(tenant_id,parent_id,created_at DESC);
ALTER TABLE public.accounting_consolidation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_consolidation_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_consolidation_runs FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.accounting_guard_consolidation() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Riwayat konsolidasi tidak dapat dihapus' USING ERRCODE='55000'; END IF;
  IF OLD.status<>'draft' OR NEW.status NOT IN ('approved','discarded') OR
    (NEW.id,NEW.tenant_id,NEW.parent_id,NEW.title,NEW.config,NEW.snapshot,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.tenant_id,OLD.parent_id,OLD.title,OLD.config,OLD.snapshot,OLD.created_by,OLD.created_at) THEN
    RAISE EXCEPTION 'Riwayat konsolidasi tidak dapat diubah' USING ERRCODE='55000'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_consolidation BEFORE UPDATE OR DELETE ON public.accounting_consolidation_runs
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_consolidation();

CREATE FUNCTION public.accounting_consolidation_calculate(t uuid,e uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE members uuid[]; starts date; ends date; maps jsonb; adjustments jsonb; item jsonb;
  sources jsonb; result jsonb; opening_adj numeric:=0; movement_adj numeric:=0; v_phase text; dr numeric; cr numeric;
BEGIN
  IF jsonb_typeof(p->'members') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'mappings') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p->'adjustments') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Konfigurasi konsolidasi tidak valid' USING ERRCODE='22023'; END IF;
  IF jsonb_array_length(p->'members') NOT BETWEEN 2 AND 20 OR jsonb_array_length(p->'mappings')>2000
    OR jsonb_array_length(p->'adjustments')>1000 THEN
    RAISE EXCEPTION 'Jumlah anggota atau baris melampaui batas' USING ERRCODE='22023'; END IF;
  SELECT array_agg(value::uuid ORDER BY value) INTO members FROM jsonb_array_elements_text(p->'members');
  IF e IS NULL OR NOT e=ANY(members) OR cardinality(members)<>(SELECT count(DISTINCT v) FROM unnest(members) v)
    OR (SELECT count(*) FROM public.accounting_entities WHERE tenant_id=t AND id=ANY(members))<>cardinality(members) THEN
    RAISE EXCEPTION 'Badan hukum anggota tidak valid' USING ERRCODE='23514'; END IF;
  starts:=(p->>'starts_on')::date; ends:=(p->>'ends_on')::date;
  IF starts IS NULL OR ends IS NULL OR NOT isfinite(starts) OR NOT isfinite(ends) OR ends<starts THEN
    RAISE EXCEPTION 'Periode konsolidasi tidak valid' USING ERRCODE='22023'; END IF;
  maps:=p->'mappings'; adjustments:=p->'adjustments';
  IF jsonb_array_length(adjustments)=0 AND (p->'no_adjustments_confirmed') IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION 'Konfirmasi tanpa eliminasi diperlukan' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(maps) AS m(entity_id uuid,account_id uuid,target_id uuid)
    LEFT JOIN public.accounting_accounts s ON (s.tenant_id,s.entity_id,s.id)=(t,m.entity_id,m.account_id)
    LEFT JOIN public.accounting_accounts d ON (d.tenant_id,d.entity_id,d.id)=(t,e,m.target_id)
    WHERE m.entity_id IS NULL OR m.entity_id=e OR NOT m.entity_id=ANY(members) OR s.id IS NULL OR d.id IS NULL
      OR s.kind<>d.kind OR s.normal_side<>d.normal_side)
    OR EXISTS (SELECT 1 FROM jsonb_to_recordset(maps) AS m(entity_id uuid,account_id uuid,target_id uuid)
      GROUP BY m.entity_id,m.account_id HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Pemetaan akun tidak valid atau berulang' USING ERRCODE='23514'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(adjustments) LOOP
    v_phase:=item->>'phase';
    IF v_phase IS NULL OR v_phase NOT IN ('opening','movement') OR coalesce(item->>'debit','') !~ '^[0-9]{1,19}$'
      OR coalesce(item->>'credit','') !~ '^[0-9]{1,19}$' OR length(btrim(coalesce(item->>'evidence',''))) NOT BETWEEN 3 AND 500
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(item->>'account_id')::uuid) THEN
      RAISE EXCEPTION 'Penyesuaian konsolidasi tidak valid' USING ERRCODE='23514'; END IF;
    dr:=(item->>'debit')::numeric; cr:=(item->>'credit')::numeric;
    IF NOT ((dr>0 AND cr=0) OR (cr>0 AND dr=0)) THEN
      RAISE EXCEPTION 'Isi salah satu sisi penyesuaian' USING ERRCODE='23514'; END IF;
    IF v_phase='opening' THEN opening_adj:=opening_adj+dr-cr; ELSE movement_adj:=movement_adj+dr-cr; END IF;
  END LOOP;
  IF opening_adj<>0 OR movement_adj<>0 THEN
    RAISE EXCEPTION 'Penyesuaian awal dan mutasi harus seimbang masing-masing' USING ERRCODE='23514'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(adjustments) AS z(account_id uuid,phase text)
    GROUP BY z.account_id,z.phase HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Akun penyesuaian berulang pada tahap yang sama' USING ERRCODE='23514'; END IF;
  WITH m AS (SELECT * FROM jsonb_to_recordset(maps) AS x(entity_id uuid,account_id uuid,target_id uuid)),
  activity AS (
    SELECT l.entity_id,l.account_id,
      coalesce(sum(l.debit-l.credit) FILTER (WHERE j.journal_date<starts),0) opening,
      coalesce(sum(l.debit) FILTER (WHERE j.journal_date>=starts),0) debit,
      coalesce(sum(l.credit) FILTER (WHERE j.journal_date>=starts),0) credit,
      sum(l.debit+l.credit) turnover
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=ANY(members) AND j.status='posted' AND j.journal_date<=ends
    GROUP BY l.entity_id,l.account_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('entity_id',x.entity_id,'entity_code',en.code,'account_id',x.account_id,
    'account_code',ac.code,'account_name',ac.name,'target_id',CASE WHEN x.entity_id=e THEN x.account_id ELSE m.target_id END,
    'opening',x.opening::text,'debit',x.debit::text,'credit',x.credit::text)
    ORDER BY en.code,ac.code,x.account_id),'[]'::jsonb) INTO sources
  FROM activity x JOIN public.accounting_entities en ON (en.tenant_id,en.id)=(t,x.entity_id)
    JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(t,x.entity_id,x.account_id)
    LEFT JOIN m ON (m.entity_id,m.account_id)=(x.entity_id,x.account_id) WHERE x.turnover<>0;
  IF jsonb_array_length(sources)>5000 THEN RAISE EXCEPTION 'Cakupan konsolidasi terlalu besar' USING ERRCODE='55000'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(sources) s WHERE s->>'target_id' IS NULL) THEN
    RAISE EXCEPTION 'Ada akun bertransaksi yang belum dipetakan ke akun induk' USING ERRCODE='55000'; END IF;
  IF (SELECT coalesce(sum((s->>'opening')::numeric),0) FROM jsonb_array_elements(sources) s)<>0 OR
    (SELECT coalesce(sum((s->>'debit')::numeric-(s->>'credit')::numeric),0) FROM jsonb_array_elements(sources) s)<>0 THEN
    RAISE EXCEPTION 'Neraca sumber tidak seimbang' USING ERRCODE='55000'; END IF;
  WITH s AS (SELECT (x->>'target_id')::uuid id,(x->>'opening')::numeric opening,
      (x->>'debit')::numeric debit,(x->>'credit')::numeric credit FROM jsonb_array_elements(sources) x),
    z AS (SELECT (x->>'account_id')::uuid id,x->>'phase' phase,(x->>'debit')::numeric debit,
      (x->>'credit')::numeric credit FROM jsonb_array_elements(adjustments) x),
    source_tot AS (SELECT id,sum(opening) opening,sum(debit) debit,sum(credit) credit FROM s GROUP BY id),
    adj_tot AS (SELECT id,coalesce(sum(debit-credit) FILTER (WHERE phase='opening'),0) opening,
      coalesce(sum(debit) FILTER (WHERE phase='movement'),0) debit,
      coalesce(sum(credit) FILTER (WHERE phase='movement'),0) credit FROM z GROUP BY id),
    amounts AS (SELECT coalesce(s.id,z.id) id,coalesce(s.opening,0) source_open,coalesce(s.debit,0) source_debit,
      coalesce(s.credit,0) source_credit,coalesce(z.opening,0) open_adj,coalesce(z.debit,0) adj_debit,
      coalesce(z.credit,0) adj_credit FROM source_tot s FULL JOIN adj_tot z ON s.id=z.id)
  SELECT coalesce(jsonb_agg(jsonb_build_object('account_id',ac.id,'code',ac.code,'name',ac.name,'kind',ac.kind,
    'source_open',v.source_open::text,'source_debit',v.source_debit::text,'source_credit',v.source_credit::text,
    'opening_adjustment',v.open_adj::text,'adjustment_debit',v.adj_debit::text,'adjustment_credit',v.adj_credit::text,
    'opening',(v.source_open+v.open_adj)::text,'debit',(v.source_debit+v.adj_debit)::text,
    'credit',(v.source_credit+v.adj_credit)::text,
    'closing',(v.source_open+v.open_adj+v.source_debit+v.adj_debit-v.source_credit-v.adj_credit)::text)
    ORDER BY ac.code,ac.id),'[]'::jsonb) INTO result
  FROM amounts v JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(t,e,v.id);
  RETURN jsonb_build_object('starts_on',starts,'ends_on',ends,'sources',sources,'rows',result);
END $$;

CREATE FUNCTION public.accounting_consolidation_read(t uuid,a uuid,r text,e uuid,run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE x public.accounting_consolidation_runs%ROWTYPE; current_source boolean:=false;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF run IS NULL THEN
    RETURN jsonb_build_object('runs',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.created_at DESC) FROM (
      SELECT id,title,status,created_by,created_at,reviewed_by,reviewed_at FROM public.accounting_consolidation_runs
      WHERE tenant_id=t AND parent_id=e ORDER BY created_at DESC LIMIT 200) v),'[]'::jsonb));
  END IF;
  SELECT * INTO x FROM public.accounting_consolidation_runs WHERE tenant_id=t AND parent_id=e AND id=run;
  IF NOT FOUND THEN RAISE EXCEPTION 'Laporan konsolidasi tidak ditemukan' USING ERRCODE='P0002'; END IF;
  BEGIN
    current_source:=public.accounting_consolidation_calculate(t,e,x.config)=x.snapshot;
  EXCEPTION WHEN SQLSTATE '55000' OR SQLSTATE '23514' THEN current_source:=false;
  END;
  RETURN to_jsonb(x)||jsonb_build_object('current_source',current_source);
END $$;

CREATE FUNCTION public.accounting_consolidation_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entity_id')::uuid; act text:=p->>'action'; x public.accounting_consolidation_runs%ROWTYPE;
  prior public.accounting_requests%ROWTYPE; snap jsonb; obj uuid; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF act='create' THEN
    IF length(btrim(coalesce(p->>'title',''))) NOT BETWEEN 3 AND 160 THEN
      RAISE EXCEPTION 'Judul laporan tidak valid' USING ERRCODE='22023'; END IF;
    snap:=public.accounting_consolidation_calculate(t,e,p->'config');
    INSERT INTO public.accounting_consolidation_runs(tenant_id,parent_id,title,config,snapshot,created_by)
      VALUES(t,e,btrim(p->>'title'),p->'config',snap,a) RETURNING id INTO obj;
  ELSE
    SELECT * INTO x FROM public.accounting_consolidation_runs WHERE tenant_id=t AND parent_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR x.status<>'draft' THEN RAISE EXCEPTION 'Rancangan tidak tersedia' USING ERRCODE='55000'; END IF;
    obj:=x.id;
    IF act='approve' AND x.created_by<>a THEN
      IF public.accounting_consolidation_calculate(t,e,x.config)<>x.snapshot THEN
        RAISE EXCEPTION 'Sumber berubah. Buat rancangan baru' USING ERRCODE='55000'; END IF;
      UPDATE public.accounting_consolidation_runs SET status='approved',reviewed_by=a,reviewed_at=now() WHERE id=obj;
    ELSIF act='discard' AND x.created_by=a THEN
      UPDATE public.accounting_consolidation_runs SET status='discarded' WHERE id=obj;
    ELSE RAISE EXCEPTION 'Tindakan memerlukan pengguna yang sesuai' USING ERRCODE='55000'; END IF;
  END IF;
  result:=jsonb_build_object('id',obj,'success',true,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_consolidation(),public.accounting_consolidation_calculate(uuid,uuid,jsonb),
  public.accounting_consolidation_read(uuid,uuid,text,uuid,uuid),public.accounting_consolidation_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_consolidation_read(uuid,uuid,text,uuid,uuid),
  public.accounting_consolidation_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
