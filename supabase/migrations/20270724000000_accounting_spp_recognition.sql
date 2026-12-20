-- Explicit recognition creates a reviewable accrual draft through the existing ledger.
BEGIN;
CREATE FUNCTION public.accounting_spp_recognize_accrual(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; bill uuid; rule uuid; d date; evidence text; source_date date; today date; canonical jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p->>'action' IS DISTINCT FROM 'recognize_accrual' THEN
    RAISE EXCEPTION 'Permintaan pengakuan tidak valid' USING ERRCODE='22023'; END IF;
  e:=(p->>'entityId')::uuid; bill:=(p->>'sourceId')::uuid; rule:=(p->>'ruleId')::uuid;
  d:=(p->>'date')::date; evidence:=btrim(p->>'evidence');
  IF e IS NULL OR bill IS NULL OR rule IS NULL OR d IS NULL OR evidence IS NULL
    OR length(evidence) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Tanggal dan dasar pengakuan wajib diisi' USING ERRCODE='22023'; END IF;
  canonical:=jsonb_build_object('action','create_from_source','entityId',e,'sourceId',bill,'ruleId',rule,
    'date',d,'description','Pengakuan akrual SPP','recognitionEvidence',evidence);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  -- Existing requests are checked by the shared idempotency contract.
  IF EXISTS (SELECT 1 FROM public.accounting_requests WHERE tenant_id=t AND request_id=req) THEN
    RETURN public.accounting_spp_mutate(t,a,r,req,canonical); END IF;
  SELECT timezone(CASE WHEN EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=x.time_zone)
    THEN x.time_zone ELSE 'Asia/Jakarta' END,now())::date INTO today FROM public.tenants x WHERE x.id=t;
  SELECT f.bill_date INTO source_date FROM public.finance_bills f JOIN public.accounting_entity_units u
    ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
    WHERE f.tenant_id=t AND u.entity_id=e AND f.id=bill AND f.payment_type='tuition' AND f.status<>'waived' FOR SHARE OF f;
  IF NOT FOUND OR d<source_date OR d>today THEN
    RAISE EXCEPTION 'Tanggal pengakuan atau tagihan tidak valid' USING ERRCODE='55000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_spp_rules WHERE tenant_id=t AND entity_id=e AND id=rule
    AND event='accrual' AND status='approved') THEN
    RAISE EXCEPTION 'Aturan akrual disetujui tidak ditemukan' USING ERRCODE='55000'; END IF;
  RETURN public.accounting_spp_mutate(t,a,r,req,canonical);
END $$;
REVOKE ALL ON FUNCTION public.accounting_spp_recognize_accrual(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_recognize_accrual(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
