-- Route external SPP mutations through the recognition evidence boundary.
BEGIN;
CREATE FUNCTION public.accounting_spp_mutate_guarded(t uuid,a uuid,r text,req uuid,payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  -- Previously applied requests remain replayable through the shared idempotency check.
  IF payload->>'action'='create_from_source'
    AND NOT EXISTS (SELECT 1 FROM public.accounting_requests WHERE tenant_id=t AND request_id=req)
    AND EXISTS (SELECT 1 FROM public.accounting_spp_rules WHERE tenant_id=t
      AND entity_id=(payload->>'entityId')::uuid AND id=(payload->>'ruleId')::uuid AND event='accrual') THEN
    RAISE EXCEPTION 'Gunakan pengakuan akrual dengan tanggal dan dasar pengakuan' USING ERRCODE='55000';
  END IF;
  RETURN public.accounting_spp_mutate(t,a,r,req,payload);
END $$;
REVOKE ALL ON FUNCTION public.accounting_spp_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_spp_mutate_guarded(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_mutate_guarded(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
