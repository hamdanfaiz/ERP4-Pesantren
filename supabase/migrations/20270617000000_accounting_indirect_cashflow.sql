-- Indirect operating cash flow reconciled against the existing classified cash book.
BEGIN;
CREATE TABLE public.accounting_indirect_cashflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  period_id uuid NOT NULL, policy_id uuid NOT NULL, template_id uuid NOT NULL,
  snapshot jsonb NOT NULL, source_hash text NOT NULL, created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), approved_by uuid, approved_at timestamptz,
  FOREIGN KEY (tenant_id,entity_id,period_id) REFERENCES public.accounting_periods(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,policy_id) REFERENCES public.accounting_presentation_policies(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,template_id) REFERENCES public.accounting_report_templates(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK ((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE INDEX accounting_indirect_cashflows_period_idx ON public.accounting_indirect_cashflows
  (tenant_id,entity_id,period_id,created_at DESC);
ALTER TABLE public.accounting_indirect_cashflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_indirect_cashflows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_indirect_cashflows FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_indirect_source(t uuid,a uuid,r text,e uuid,pol uuid,tmpl uuid,per uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE presentation jsonb; cash jsonb; operating numeric; direct numeric; investing numeric; financing numeric;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF pol IS NULL OR tmpl IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=per AND status='closed'
  ) THEN RAISE EXCEPTION 'Periode tertutup dan kebijakan diperlukan' USING ERRCODE='55000'; END IF;
  presentation:=public.accounting_presentation_report(t,a,r,e,pol,per,NULL);
  cash:=public.accounting_report_preview(t,a,r,e,tmpl,per,NULL,NULL);
  IF cash->>'profile' IS DISTINCT FROM 'pesantren_2024'
    OR (presentation->>'unmapped')::integer IS DISTINCT FROM 0 OR (cash->>'unmapped')::integer IS DISTINCT FROM 0
    OR (cash->>'untaggedCash')::integer IS DISTINCT FROM 0 OR (cash->>'invalidInternal')::integer IS DISTINCT FROM 0
    OR (cash->>'balanced')::boolean IS DISTINCT FROM true OR (cash->>'cashReconciled')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Pemetaan atau rekonsiliasi kas belum lengkap' USING ERRCODE='55000'; END IF;
  SELECT coalesce(sum((x->>'current_amount')::numeric),0) INTO operating
    FROM jsonb_array_elements(presentation->'rows') x WHERE x->>'category'='operating';
  SELECT coalesce(sum((x->>'receipt')::numeric-(x->>'payment')::numeric) FILTER(WHERE x->>'category'='operating'),0),
    coalesce(sum((x->>'receipt')::numeric-(x->>'payment')::numeric) FILTER(WHERE x->>'category'='investing'),0),
    coalesce(sum((x->>'receipt')::numeric-(x->>'payment')::numeric) FILTER(WHERE x->>'category'='financing'),0)
    INTO direct,investing,financing FROM jsonb_array_elements(cash->'cashFlows') x;
  RETURN jsonb_build_object('period',presentation->>'period','policyVersion',presentation->'policy'->>'version',
    'operatingSurplus',operating::text,'directOperating',direct::text,'investing',investing::text,
    'financing',financing::text,'openingCash',cash->>'openingCash','closingCash',cash->>'closingCash',
    'sourceHash',md5(jsonb_build_object('presentation',presentation,'cash',cash)::text));
END $$;

CREATE FUNCTION public.accounting_indirect_mutate(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; per uuid; pol uuid; tmpl uuid; obj uuid; prior public.accounting_requests%ROWTYPE;
  saved public.accounting_indirect_cashflows%ROWTYPE; source jsonb; item jsonb; items jsonb:='[]';
  adjustment numeric:=0; difference numeric; result jsonb;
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
    per:=(p->>'periodId')::uuid; pol:=(p->>'policyId')::uuid; tmpl:=(p->>'templateId')::uuid;
    source:=public.accounting_indirect_source(t,a,r,e,pol,tmpl,per);
    IF jsonb_typeof(p->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'items')>100 THEN
      RAISE EXCEPTION 'Rincian penyesuaian tidak valid' USING ERRCODE='22023'; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(p->'items') LOOP
      IF coalesce(item->>'kind','') NOT IN ('noncash','working_capital','reclassification','other')
        OR length(btrim(coalesce(item->>'label',''))) NOT BETWEEN 3 AND 160
        OR length(btrim(coalesce(item->>'reference',''))) NOT BETWEEN 3 AND 1000
        OR coalesce(item->>'amount','') !~ '^-?[0-9]{1,18}$' THEN
        RAISE EXCEPTION 'Penyesuaian memerlukan jenis, uraian, bukti, dan nominal rupiah' USING ERRCODE='22023'; END IF;
      adjustment:=adjustment+(item->>'amount')::numeric;
      items:=items||jsonb_build_array(jsonb_build_object('kind',item->>'kind','label',btrim(item->>'label'),
        'reference',btrim(item->>'reference'),'amount',(item->>'amount')::numeric::text));
    END LOOP;
    difference:=(source->>'operatingSurplus')::numeric+adjustment-(source->>'directOperating')::numeric;
    INSERT INTO public.accounting_indirect_cashflows(tenant_id,entity_id,period_id,policy_id,template_id,
      snapshot,source_hash,created_by) VALUES(t,e,per,pol,tmpl,
      jsonb_build_object('source',source,'items',items,'indirectOperating',((source->>'operatingSurplus')::numeric+adjustment)::text,
        'difference',difference::text),source->>'sourceHash',a) RETURNING id INTO obj;
  ELSIF p->>'action'='approve' THEN
    SELECT * INTO saved FROM public.accounting_indirect_cashflows WHERE tenant_id=t AND entity_id=e
      AND id=(p->>'id')::uuid AND approved_by IS NULL AND created_by<>a FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Laporan memerlukan penyetuju lain' USING ERRCODE='55000'; END IF;
    IF (saved.snapshot->>'difference')::numeric<>0 THEN
      RAISE EXCEPTION 'Arus kas operasi belum cocok' USING ERRCODE='55000'; END IF;
    source:=public.accounting_indirect_source(t,a,r,e,saved.policy_id,saved.template_id,saved.period_id);
    IF source->>'sourceHash'<>saved.source_hash THEN
      RAISE EXCEPTION 'Sumber berubah. Buat laporan baru' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_indirect_cashflows SET approved_by=a,approved_at=now() WHERE id=saved.id RETURNING id INTO obj;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',obj);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_indirect_list(t uuid,a uuid,r text,e uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('reports',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY created_at DESC,id)
    FROM (SELECT * FROM public.accounting_indirect_cashflows WHERE tenant_id=t AND entity_id=e
      ORDER BY created_at DESC,id LIMIT 100) x),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.accounting_indirect_source(uuid,uuid,text,uuid,uuid,uuid,uuid),
  public.accounting_indirect_mutate(uuid,uuid,text,uuid,jsonb),public.accounting_indirect_list(uuid,uuid,text,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_indirect_source(uuid,uuid,text,uuid,uuid,uuid,uuid),
  public.accounting_indirect_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_indirect_list(uuid,uuid,text,uuid) TO service_role;
COMMIT;
