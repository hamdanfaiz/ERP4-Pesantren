-- UKTM disclosures are frozen with their reconciliations and reviewed independently.
BEGIN;
CREATE TABLE public.accounting_management_measures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  period_id uuid NOT NULL, policy_id uuid NOT NULL, name text NOT NULL CHECK(length(btrim(name)) BETWEEN 3 AND 160),
  explanation text NOT NULL CHECK(length(btrim(explanation)) BETWEEN 3 AND 4000),
  snapshot jsonb NOT NULL, source_hash text NOT NULL, created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), approved_by uuid, approved_at timestamptz,
  FOREIGN KEY(tenant_id,entity_id,period_id) REFERENCES public.accounting_periods(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,policy_id) REFERENCES public.accounting_presentation_policies(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
ALTER TABLE public.accounting_management_measures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_management_measures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_management_measures FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_management_source(t uuid,a uuid,r text,e uuid,pol uuid,per uuid,base text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE report jsonb; total numeric; included text[];
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF pol IS NULL THEN RAISE EXCEPTION 'Kebijakan diperlukan' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=per AND status='closed') THEN
    RAISE EXCEPTION 'Periode harus ditutup' USING ERRCODE='55000'; END IF;
  included:=CASE base WHEN 'operating' THEN ARRAY['operating']
    WHEN 'before_financing_tax' THEN ARRAY['operating','investing']
    WHEN 'total' THEN ARRAY['operating','investing','financing','income_tax','discontinued'] ELSE NULL END;
  IF included IS NULL THEN RAISE EXCEPTION 'Subtotal tidak valid' USING ERRCODE='22023'; END IF;
  report:=public.accounting_presentation_report(t,a,r,e,pol,per,NULL);
  IF (report->>'unmapped')::integer<>0 THEN RAISE EXCEPTION 'Pemetaan belum lengkap' USING ERRCODE='55000'; END IF;
  SELECT coalesce(sum((x->>'current_amount')::numeric),0) INTO total FROM jsonb_array_elements(report->'rows') x
    WHERE x->>'category'=ANY(included);
  RETURN jsonb_build_object('period',report->>'period','base',base,'baseAmount',total::text,
    'sourceHash',md5(report::text),'policyVersion',report->'policy'->>'version');
END $$;

CREATE FUNCTION public.accounting_management_measure_mutate(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; per uuid; pol uuid; obj uuid; prior public.accounting_requests%ROWTYPE;
  m public.accounting_management_measures%ROWTYPE; source jsonb; item jsonb; items jsonb:='[]';
  adjustment numeric:=0; result jsonb; field text;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  e:=(p->>'entityId')::uuid;
  IF p->>'action'='create' THEN
    per:=(p->>'periodId')::uuid; pol:=(p->>'policyId')::uuid;
    source:=public.accounting_management_source(t,a,r,e,pol,per,p->>'base');
    IF jsonb_typeof(p->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'items') NOT BETWEEN 1 AND 100 THEN
      RAISE EXCEPTION 'Unsur rekonsiliasi diperlukan' USING ERRCODE='22023'; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(p->'items') LOOP
      IF length(btrim(coalesce(item->>'label',''))) NOT BETWEEN 3 AND 500 OR
        length(btrim(coalesce(item->>'line',''))) NOT BETWEEN 3 AND 160 OR
        length(btrim(coalesce(item->>'reason',''))) NOT BETWEEN 3 AND 1000 THEN
        RAISE EXCEPTION 'Uraian rekonsiliasi diperlukan' USING ERRCODE='22023'; END IF;
      FOREACH field IN ARRAY ARRAY['amount','tax','nci'] LOOP
        IF coalesce(item->>field,'') !~ '^-?[0-9]{1,18}$' THEN RAISE EXCEPTION 'Nominal rekonsiliasi tidak valid' USING ERRCODE='22023'; END IF;
      END LOOP;
      adjustment:=adjustment+(item->>'amount')::numeric;
      items:=items||jsonb_build_array(item);
    END LOOP;
    INSERT INTO public.accounting_management_measures(tenant_id,entity_id,period_id,policy_id,name,explanation,snapshot,source_hash,created_by)
      VALUES(t,e,per,pol,btrim(p->>'name'),btrim(p->>'explanation'),
        jsonb_build_object('source',source,'items',items,'measureAmount',((source->>'baseAmount')::numeric+adjustment)::text),
        source->>'sourceHash',a) RETURNING id INTO obj;
  ELSIF p->>'action'='approve' THEN
    SELECT * INTO m FROM public.accounting_management_measures WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid
      AND approved_by IS NULL AND created_by<>a;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pengungkapan memerlukan penyetuju lain' USING ERRCODE='55000'; END IF;
    source:=public.accounting_management_source(t,a,r,e,m.policy_id,m.period_id,m.snapshot->'source'->>'base');
    IF source->>'sourceHash'<>m.source_hash THEN RAISE EXCEPTION 'Sumber berubah. Buat pengungkapan baru' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_management_measures SET approved_by=a,approved_at=now() WHERE id=m.id RETURNING id INTO obj;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',obj);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_management_measures(t uuid,a uuid,r text,e uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('measures',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY created_at DESC,id)
    FROM (SELECT * FROM public.accounting_management_measures WHERE tenant_id=t AND entity_id=e ORDER BY created_at DESC,id LIMIT 100) x),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.accounting_management_source(uuid,uuid,text,uuid,uuid,uuid,text),
  public.accounting_management_measure_mutate(uuid,uuid,text,uuid,jsonb),public.accounting_management_measures(uuid,uuid,text,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_management_measure_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_management_measures(uuid,uuid,text,uuid) TO service_role;
COMMIT;
