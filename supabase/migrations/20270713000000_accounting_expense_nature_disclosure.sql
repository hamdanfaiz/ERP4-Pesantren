-- PSAK 118 expense-by-nature note. Posted journals remain unchanged.
BEGIN;
CREATE TABLE public.accounting_expense_nature_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  policy_id uuid NOT NULL, period_id uuid NOT NULL, previous_id uuid,
  configuration jsonb NOT NULL CHECK(jsonb_typeof(configuration)='object'),
  snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
  source_hash text NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid, approved_at timestamptz,
  FOREIGN KEY(tenant_id,entity_id,policy_id) REFERENCES public.accounting_presentation_policies(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,period_id) REFERENCES public.accounting_periods(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,previous_id) REFERENCES public.accounting_periods(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE INDEX accounting_expense_nature_notes_entity_idx
  ON public.accounting_expense_nature_notes(tenant_id,entity_id,created_at DESC,id);
ALTER TABLE public.accounting_expense_nature_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_expense_nature_notes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_expense_nature_notes FROM PUBLIC,anon,authenticated,service_role;

-- An account mapping is the default. A cost-center mapping overrides it.
CREATE FUNCTION public.accounting_expense_nature_period(t uuid,e uuid,pol uuid,per uuid,mappings jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; missing bigint; missing_accounts jsonb;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.accounting_presentation_policies
      WHERE tenant_id=t AND entity_id=e AND id=pol AND approved_by IS NOT NULL)
    OR NOT EXISTS(SELECT 1 FROM public.accounting_periods
      WHERE tenant_id=t AND entity_id=e AND id=per AND status='closed') THEN
    RAISE EXCEPTION 'Kebijakan disetujui dan periode tertutup diperlukan' USING ERRCODE='55000';
  END IF;
  IF jsonb_typeof(mappings) IS DISTINCT FROM 'array' OR jsonb_array_length(mappings) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Pemetaan beban diperlukan' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(mappings) m
    WHERE coalesce(m->>'accountId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      OR coalesce(m->>'nature','') NOT IN ('depreciation','amortisation','employee_benefits','impairment','inventory_write_down','other')
      OR coalesce(m->>'mode','') NOT IN ('nature','function')
      OR length(btrim(coalesce(m->>'line',''))) NOT BETWEEN 3 AND 160
      OR (coalesce(m->>'costCenterId','')<>'' AND (m->>'costCenterId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  ) THEN RAISE EXCEPTION 'Pemetaan beban tidak valid' USING ERRCODE='22023'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(mappings) m
    WHERE NOT EXISTS(SELECT 1 FROM public.accounting_accounts ac WHERE ac.tenant_id=t AND ac.entity_id=e
      AND ac.id=(m->>'accountId')::uuid AND ac.kind='expense')
      OR (nullif(m->>'costCenterId','') IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM public.accounting_cost_centers cc WHERE cc.tenant_id=t AND cc.entity_id=e AND cc.id=(m->>'costCenterId')::uuid))
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(mappings) m
    GROUP BY m->>'accountId',nullif(m->>'costCenterId','') HAVING count(*)>1
  ) THEN RAISE EXCEPTION 'Pemetaan akun atau pusat biaya tidak valid atau ganda' USING ERRCODE='23514'; END IF;

  WITH source AS (
    SELECT l.account_id,l.cost_center_id,pa.category,l.debit-l.credit amount
    FROM public.accounting_journal_lines l
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id) AND ac.kind='expense'
    LEFT JOIN public.accounting_presentation_accounts pa
      ON (pa.tenant_id,pa.entity_id,pa.policy_id,pa.account_id)=(t,e,pol,l.account_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.period_id=per AND j.status='posted'
  ), classified AS (
    SELECT s.*, m.value->>'nature' nature,m.value->>'mode' mode,m.value->>'line' line
    FROM source s LEFT JOIN LATERAL (
      SELECT value FROM jsonb_array_elements(mappings) value
      WHERE (value->>'accountId')::uuid=s.account_id
        AND (nullif(value->>'costCenterId','') IS NULL OR (value->>'costCenterId')::uuid=s.cost_center_id)
      ORDER BY (nullif(value->>'costCenterId','') IS NOT NULL) DESC LIMIT 1
    ) m ON true
  ), totals AS (
    SELECT category,nature,mode,line,sum(amount) amount FROM classified
    WHERE category IS NOT NULL AND nature IS NOT NULL GROUP BY category,nature,mode,line
  )
  SELECT (SELECT count(*) FROM classified WHERE category IS NULL OR nature IS NULL),
    coalesce((SELECT jsonb_agg(jsonb_build_object('category',category,'nature',nature,'mode',mode,'line',line,
      'amount',amount::text) ORDER BY category,nature,mode,line) FROM totals),'[]'::jsonb),
    coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('accountId',account_id,'costCenterId',cost_center_id))
      FROM classified WHERE category IS NULL OR nature IS NULL),'[]'::jsonb)
  INTO missing,result,missing_accounts;
  RETURN jsonb_build_object('periodId',per,'periodName',(SELECT name FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=per),
    'unmapped',missing,'unmappedAccounts',missing_accounts,'rows',result);
END $$;

CREATE FUNCTION public.accounting_expense_nature_source(t uuid,a uuid,r text,e uuid,pol uuid,per uuid,prev uuid,cfg jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE current_note jsonb; previous_note jsonb; supplements jsonb; item jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF jsonb_typeof(cfg) IS DISTINCT FROM 'object' OR length(btrim(coalesce(cfg->>'explanation',''))) NOT BETWEEN 3 AND 4000 THEN
    RAISE EXCEPTION 'Penjelasan pengungkapan diperlukan' USING ERRCODE='22023'; END IF;
  IF prev IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounting_periods x JOIN public.accounting_periods y
    ON (y.tenant_id,y.entity_id,y.id)=(t,e,per) WHERE x.tenant_id=t AND x.entity_id=e AND x.id=prev AND x.ends_on<y.starts_on) THEN
    RAISE EXCEPTION 'Periode pembanding tidak valid' USING ERRCODE='22023'; END IF;
  current_note:=public.accounting_expense_nature_period(t,e,pol,per,cfg->'mappings');
  previous_note:=CASE WHEN prev IS NULL THEN NULL ELSE public.accounting_expense_nature_period(t,e,pol,prev,cfg->'mappings') END;
  supplements:=coalesce(cfg->'supplements','[]'::jsonb);
  IF jsonb_typeof(supplements)<>'array' OR jsonb_array_length(supplements)>20 THEN
    RAISE EXCEPTION 'Tambahan biaya dikapitalisasi tidak valid' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(supplements) LOOP
    IF coalesce(item->>'nature','') NOT IN ('depreciation','employee_benefits')
      OR coalesce(item->>'period','') NOT IN ('current','previous')
      OR (item->>'period'='previous' AND prev IS NULL)
      OR coalesce(item->>'amount','') !~ '^-?[0-9]{1,18}$'
      OR length(btrim(coalesce(item->>'evidence',''))) NOT BETWEEN 3 AND 1000 THEN
      RAISE EXCEPTION 'Tambahan biaya dikapitalisasi tidak valid' USING ERRCODE='22023'; END IF;
  END LOOP;
  RETURN jsonb_build_object('current',current_note,'previous',previous_note,'supplements',supplements,
    'explanation',cfg->>'explanation','policyId',pol);
END $$;

CREATE FUNCTION public.accounting_expense_nature_mutate(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; per uuid; prev uuid; pol uuid; obj uuid; snap jsonb; prior public.accounting_requests%ROWTYPE;
  note public.accounting_expense_nature_notes%ROWTYPE; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  e:=(p->>'entityId')::uuid;
  IF p->>'action'='create' THEN
    per:=(p->>'periodId')::uuid; prev:=nullif(p->>'previousId','')::uuid; pol:=(p->>'policyId')::uuid;
    snap:=public.accounting_expense_nature_source(t,a,r,e,pol,per,prev,p->'configuration');
    IF (snap->'current'->>'unmapped')::bigint<>0 OR coalesce((snap->'previous'->>'unmapped')::bigint,0)<>0 THEN
      RAISE EXCEPTION 'Pemetaan beban belum lengkap' USING ERRCODE='55000'; END IF;
    INSERT INTO public.accounting_expense_nature_notes(tenant_id,entity_id,policy_id,period_id,previous_id,configuration,snapshot,source_hash,created_by)
      VALUES(t,e,pol,per,prev,p->'configuration',snap,md5(snap::text),a) RETURNING id INTO obj;
  ELSIF p->>'action'='approve' THEN
    SELECT * INTO note FROM public.accounting_expense_nature_notes WHERE tenant_id=t AND entity_id=e
      AND id=(p->>'id')::uuid AND approved_by IS NULL AND created_by<>a FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pengungkapan memerlukan penyetuju lain' USING ERRCODE='55000'; END IF;
    snap:=public.accounting_expense_nature_source(t,a,r,e,note.policy_id,note.period_id,note.previous_id,note.configuration);
    IF md5(snap::text)<>note.source_hash THEN
      RAISE EXCEPTION 'Sumber berubah. Buat pengungkapan baru' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_expense_nature_notes SET approved_by=a,approved_at=now() WHERE id=note.id RETURNING id INTO obj;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',obj);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;
CREATE FUNCTION public.accounting_expense_nature_list(t uuid,a uuid,r text,e uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS(SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('notes',coalesce((SELECT jsonb_agg(to_jsonb(n) ORDER BY created_at DESC,id)
    FROM (SELECT * FROM public.accounting_expense_nature_notes WHERE tenant_id=t AND entity_id=e
      ORDER BY created_at DESC,id LIMIT 100) n),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.accounting_expense_nature_period(uuid,uuid,uuid,uuid,jsonb),
  public.accounting_expense_nature_source(uuid,uuid,text,uuid,uuid,uuid,uuid,jsonb),
  public.accounting_expense_nature_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_expense_nature_list(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_expense_nature_source(uuid,uuid,text,uuid,uuid,uuid,uuid,jsonb),
  public.accounting_expense_nature_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_expense_nature_list(uuid,uuid,text,uuid) TO service_role;
COMMIT;
