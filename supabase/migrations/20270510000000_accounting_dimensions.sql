-- Independent analytical dimensions. Existing journal lines remain unchanged.
BEGIN;
CREATE TABLE public.accounting_cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40), name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,code),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id)
);
CREATE TABLE public.accounting_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40), name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,code),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id)
);
ALTER TABLE public.accounting_journal_lines
  ADD COLUMN cost_center_id uuid, ADD COLUMN project_id uuid,
  ADD FOREIGN KEY (tenant_id,entity_id,cost_center_id) REFERENCES public.accounting_cost_centers(tenant_id,entity_id,id),
  ADD FOREIGN KEY (tenant_id,entity_id,project_id) REFERENCES public.accounting_projects(tenant_id,entity_id,id);
ALTER TABLE public.accounting_cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_cost_centers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_projects FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_cost_centers,public.accounting_projects FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.accounting_mutate(p_tenant uuid, p_actor uuid, p_role text, p_request uuid, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE act text := p_payload->>'action'; ent uuid; obj uuid; par uuid; per uuid; j uuid;
  r public.accounting_requests%ROWTYPE; n bigint; line jsonb; idx integer := 0;
  d text; c text; result jsonb; original public.accounting_journals%ROWTYPE;
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF p_request IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text, 71342));
  SELECT * INTO r FROM public.accounting_requests WHERE tenant_id = p_tenant AND request_id = p_request;
  IF FOUND THEN
    IF r.actor_id <> p_actor OR r.payload <> p_payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE = '23505'; END IF;
    RETURN r.result || jsonb_build_object('alreadyApplied',true);
  END IF;
  ent := nullif(p_payload->>'entityId','')::uuid;
  IF act <> 'create_entity' AND NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=p_tenant AND id=ent) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  CASE act
  WHEN 'create_entity' THEN
    INSERT INTO public.accounting_entities(tenant_id,code,name) VALUES(p_tenant,btrim(p_payload->>'code'),btrim(p_payload->>'name')) RETURNING id INTO obj;
  WHEN 'link_unit' THEN
    INSERT INTO public.accounting_entity_units VALUES(p_tenant,ent,(p_payload->>'unitId')::uuid);
    obj := (p_payload->>'unitId')::uuid;
  WHEN 'create_account' THEN
    par := nullif(p_payload->>'parentId','')::uuid;
    IF par IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=p_tenant AND entity_id=ent
      AND id=par AND NOT posting_allowed AND active AND kind=p_payload->>'kind') THEN
      RAISE EXCEPTION 'Akun induk tidak valid' USING ERRCODE = '23514'; END IF;
    INSERT INTO public.accounting_accounts(tenant_id,entity_id,code,name,kind,normal_side,parent_id,posting_allowed)
      VALUES(p_tenant,ent,btrim(p_payload->>'code'),btrim(p_payload->>'name'),p_payload->>'kind',p_payload->>'normalSide',par,
        coalesce((p_payload->>'postingAllowed')::boolean,false)) RETURNING id INTO obj;
  WHEN 'set_account_active' THEN
    UPDATE public.accounting_accounts SET active=(p_payload->>'active')::boolean
      WHERE tenant_id=p_tenant AND entity_id=ent AND id=(p_payload->>'id')::uuid RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Akun tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  WHEN 'create_dimension' THEN
    IF p_payload->>'dimensionKind' = 'cost_center' THEN
      INSERT INTO public.accounting_cost_centers(tenant_id,entity_id,code,name)
        VALUES(p_tenant,ent,btrim(p_payload->>'code'),btrim(p_payload->>'name')) RETURNING id INTO obj;
    ELSIF p_payload->>'dimensionKind' = 'project' THEN
      INSERT INTO public.accounting_projects(tenant_id,entity_id,code,name)
        VALUES(p_tenant,ent,btrim(p_payload->>'code'),btrim(p_payload->>'name')) RETURNING id INTO obj;
    ELSE RAISE EXCEPTION 'Jenis dimensi tidak valid' USING ERRCODE='22023'; END IF;
  WHEN 'create_fund' THEN
    INSERT INTO public.accounting_funds(tenant_id,entity_id,code,name,restriction,terms)
      VALUES(p_tenant,ent,btrim(p_payload->>'code'),btrim(p_payload->>'name'),p_payload->>'restriction',coalesce(p_payload->>'terms','')) RETURNING id INTO obj;
  WHEN 'create_period' THEN
    IF EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=p_tenant AND entity_id=ent
      AND starts_on <= (p_payload->>'endsOn')::date AND ends_on >= (p_payload->>'startsOn')::date) THEN
      RAISE EXCEPTION 'Periode bertumpang tindih' USING ERRCODE = '23514'; END IF;
    INSERT INTO public.accounting_periods(tenant_id,entity_id,name,starts_on,ends_on)
      VALUES(p_tenant,ent,btrim(p_payload->>'name'),(p_payload->>'startsOn')::date,(p_payload->>'endsOn')::date) RETURNING id INTO obj;
  WHEN 'close_period', 'reopen_period' THEN
    IF length(btrim(coalesce(p_payload->>'reason',''))) < 3 THEN RAISE EXCEPTION 'Alasan perubahan periode diperlukan' USING ERRCODE = '22023'; END IF;
    per := (p_payload->>'id')::uuid;
    IF act='close_period' AND EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent AND period_id=per AND status='draft') THEN
      RAISE EXCEPTION 'Selesaikan jurnal rancangan sebelum menutup periode' USING ERRCODE = '55000'; END IF;
    UPDATE public.accounting_periods SET status=CASE WHEN act='close_period' THEN 'closed' ELSE 'open' END
      WHERE tenant_id=p_tenant AND entity_id=ent AND id=per AND status=CASE WHEN act='close_period' THEN 'open' ELSE 'closed' END RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Status periode tidak sesuai' USING ERRCODE = '55000'; END IF;
  WHEN 'create_journal', 'reverse_journal' THEN
    SELECT id INTO per FROM public.accounting_periods WHERE tenant_id=p_tenant AND entity_id=ent AND status='open'
      AND (p_payload->>'date')::date BETWEEN starts_on AND ends_on;
    IF per IS NULL THEN RAISE EXCEPTION 'Periode terbuka tidak ditemukan' USING ERRCODE = '55000'; END IF;
    IF act='reverse_journal' THEN
      SELECT * INTO original FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent
        AND id=(p_payload->>'id')::uuid AND status='posted' AND kind <> 'reversal';
      IF NOT FOUND THEN RAISE EXCEPTION 'Jurnal asal tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
    ELSIF coalesce(p_payload->>'kind','general') NOT IN ('general','opening','adjustment') THEN
      RAISE EXCEPTION 'Jenis jurnal tidak valid' USING ERRCODE = '22023';
    END IF;
    UPDATE public.accounting_entities SET next_journal_number=next_journal_number+1 WHERE tenant_id=p_tenant AND id=ent
      RETURNING next_journal_number-1 INTO n;
    INSERT INTO public.accounting_journals(tenant_id,entity_id,period_id,number,journal_date,description,kind,created_by,reversal_of)
      VALUES(p_tenant,ent,per,n,(p_payload->>'date')::date,btrim(p_payload->>'description'),
        CASE WHEN act='reverse_journal' THEN 'reversal' ELSE coalesce(p_payload->>'kind','general') END,p_actor,
        CASE WHEN act='reverse_journal' THEN original.id ELSE NULL END) RETURNING id INTO j;
    IF act='reverse_journal' THEN
      INSERT INTO public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no,account_id,unit_id,fund_id,debit,credit,cost_center_id,project_id)
        SELECT p_tenant,ent,j,line_no,account_id,unit_id,fund_id,credit,debit,cost_center_id,project_id FROM public.accounting_journal_lines
        WHERE tenant_id=p_tenant AND entity_id=ent AND journal_id=original.id;
    ELSE
      IF jsonb_typeof(p_payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'lines') NOT BETWEEN 2 AND 100 THEN
        RAISE EXCEPTION 'Jurnal memerlukan 2–100 baris' USING ERRCODE = '22023'; END IF;
      FOR line IN SELECT value FROM jsonb_array_elements(p_payload->'lines') LOOP
        idx := idx+1; d := coalesce(line->>'debit','0'); c := coalesce(line->>'credit','0');
        IF d !~ '^[0-9]{1,14}$' OR c !~ '^[0-9]{1,14}$' THEN RAISE EXCEPTION 'Nominal tidak valid' USING ERRCODE = '22023'; END IF;
        INSERT INTO public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no,account_id,unit_id,fund_id,debit,credit,cost_center_id,project_id)
          VALUES(p_tenant,ent,j,idx,(line->>'accountId')::uuid,nullif(line->>'unitId','')::uuid,
            nullif(line->>'fundId','')::uuid,d::numeric,c::numeric,nullif(line->>'costCenterId','')::uuid,nullif(line->>'projectId','')::uuid);
      END LOOP;
    END IF;
    IF (SELECT sum(debit) <> sum(credit) OR sum(debit) <= 0 FROM public.accounting_journal_lines
      WHERE tenant_id=p_tenant AND entity_id=ent AND journal_id=j) THEN
      RAISE EXCEPTION 'Debit dan kredit harus seimbang' USING ERRCODE = '23514'; END IF;
    obj := j;
  WHEN 'post_journal' THEN
    UPDATE public.accounting_journals SET status='posted', posted_by=p_actor, posted_at=now()
      WHERE tenant_id=p_tenant AND entity_id=ent AND id=(p_payload->>'id')::uuid AND status='draft' AND created_by<>p_actor
      RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Jurnal tidak tersedia atau harus disetujui pengguna lain' USING ERRCODE = '55000'; END IF;
  WHEN 'discard_journal' THEN
    SELECT id INTO obj FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent
      AND id=(p_payload->>'id')::uuid AND status='draft' AND created_by=p_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Rancangan tidak tersedia untuk dibatalkan' USING ERRCODE = '55000'; END IF;
    DELETE FROM public.accounting_journal_lines WHERE tenant_id=p_tenant AND entity_id=ent AND journal_id=obj;
    DELETE FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent AND id=obj;
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE = '22023';
  END CASE;
  result := jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests VALUES(p_tenant,p_request,p_actor,p_payload,result,now());
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.accounting_snapshot(p_tenant uuid, p_actor uuid, p_role text, p_entity uuid, p_period uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF p_entity IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=p_tenant AND id=p_entity) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object(
    'entities',coalesce((SELECT jsonb_agg(to_jsonb(e)-'next_journal_number' ORDER BY e.code) FROM public.accounting_entities e WHERE tenant_id=p_tenant),'[]'::jsonb),
    'units',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'code',u.code,'entityId',m.entity_id) ORDER BY u.code)
      FROM public.organization_units u LEFT JOIN public.accounting_entity_units m ON (m.tenant_id,m.unit_id)=(u.tenant_id,u.id)
      WHERE u.tenant_id=p_tenant AND u.status='active'),'[]'::jsonb),
    'accounts',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.code) FROM public.accounting_accounts a WHERE tenant_id=p_tenant AND entity_id=p_entity),'[]'::jsonb),
    'dimensions',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.kind,d.code) FROM (
      SELECT id,code,name,'cost_center'::text kind FROM public.accounting_cost_centers WHERE tenant_id=p_tenant AND entity_id=p_entity
      UNION ALL SELECT id,code,name,'project' FROM public.accounting_projects WHERE tenant_id=p_tenant AND entity_id=p_entity
    ) d),'[]'::jsonb),
    'funds',coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.code) FROM public.accounting_funds f WHERE tenant_id=p_tenant AND entity_id=p_entity),'[]'::jsonb),
    'periods',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.starts_on DESC) FROM public.accounting_periods p WHERE tenant_id=p_tenant AND entity_id=p_entity),'[]'::jsonb),
    'journals',coalesce((SELECT jsonb_agg(to_jsonb(j) || jsonb_build_object('number',j.number::text) ORDER BY j.journal_date DESC,j.number DESC)
      FROM (SELECT * FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=p_entity
        AND (p_period IS NULL OR period_id=p_period) ORDER BY journal_date DESC,number DESC LIMIT 200) j),'[]'::jsonb),
    'trialBalance',coalesce((SELECT jsonb_agg(jsonb_build_object('accountId',a.id,'code',a.code,'name',a.name,
      'debit',greatest(s.d-s.c,0)::text,'credit',greatest(s.c-s.d,0)::text) ORDER BY a.code) FROM (
        SELECT l.account_id,sum(l.debit) d,sum(l.credit) c FROM public.accounting_journal_lines l
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
        WHERE l.tenant_id=p_tenant AND l.entity_id=p_entity AND j.status='posted' AND (p_period IS NULL OR j.period_id=p_period)
        GROUP BY l.account_id) s JOIN public.accounting_accounts a ON a.id=s.account_id),'[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION public.accounting_journal_detail(p_tenant uuid, p_actor uuid, p_role text, p_entity uuid, p_journal uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=p_entity AND id=p_journal) THEN
    RAISE EXCEPTION 'Jurnal tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('lines',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'lineNo',l.line_no,'accountId',l.account_id,'code',a.code,'name',a.name,'unitId',l.unit_id,
    'fundId',l.fund_id,'costCenterId',l.cost_center_id,'projectId',l.project_id,'debit',l.debit::text,'credit',l.credit::text) ORDER BY l.line_no)
    FROM public.accounting_journal_lines l JOIN public.accounting_accounts a
      ON (a.tenant_id,a.entity_id,a.id)=(l.tenant_id,l.entity_id,l.account_id)
    WHERE l.tenant_id=p_tenant AND l.entity_id=p_entity AND l.journal_id=p_journal),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_dimension_report(t uuid,a uuid,r text,e uuid,p uuid,cc uuid,pr uuid,off integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF e IS NULL OR off IS NULL OR off<0 OR off>2147483547 OR NOT EXISTS
    (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e)
    OR (p IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=p))
    OR (cc IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_cost_centers WHERE tenant_id=t AND entity_id=e AND id=cc))
    OR (pr IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_projects WHERE tenant_id=t AND entity_id=e AND id=pr)) THEN
    RAISE EXCEPTION 'Parameter laporan tidak valid' USING ERRCODE='22023'; END IF;
  WITH balances AS (
    SELECT l.account_id,l.cost_center_id,l.project_id,sum(l.debit) debit,sum(l.credit) credit
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND (p IS NULL OR j.period_id=p)
      AND (cc IS NULL OR l.cost_center_id=cc) AND (pr IS NULL OR l.project_id=pr)
    GROUP BY l.account_id,l.cost_center_id,l.project_id
  ), page AS (
    SELECT b.*,ac.code account_code,ac.name account_name,c.code cost_center_code,c.name cost_center_name,
      q.code project_code,q.name project_name FROM balances b
    JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(t,e,b.account_id)
    LEFT JOIN public.accounting_cost_centers c ON (c.tenant_id,c.entity_id,c.id)=(t,e,b.cost_center_id)
    LEFT JOIN public.accounting_projects q ON (q.tenant_id,q.entity_id,q.id)=(t,e,b.project_id)
    ORDER BY ac.code,b.cost_center_id NULLS FIRST,b.project_id NULLS FIRST LIMIT 100 OFFSET off
  )
  SELECT jsonb_build_object('count',(SELECT count(*) FROM balances),
    'revision',(SELECT md5(coalesce(string_agg(to_jsonb(b)::text, '|' ORDER BY account_id,cost_center_id NULLS FIRST,project_id NULLS FIRST),''))
      FROM balances b),'rows',coalesce((
    SELECT jsonb_agg(to_jsonb(page)||jsonb_build_object('debit',debit::text,'credit',credit::text)
      ORDER BY account_code,cost_center_id NULLS FIRST,project_id NULLS FIRST) FROM page),'[]'::jsonb)) INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_dimension_report(uuid,uuid,text,uuid,uuid,uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_dimension_report(uuid,uuid,text,uuid,uuid,uuid,uuid,integer) TO service_role;
COMMIT;
