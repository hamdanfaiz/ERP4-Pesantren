-- Keep valuation evidence and unit cost in the permission-restricted inventory link.
-- The general journal carries only the source identifier.
BEGIN;
CREATE OR REPLACE FUNCTION public.accounting_inventory_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; m public.ga_inventory_movements%ROWTYPE; prev public.accounting_requests%ROWTYPE;
  u uuid:=(p->>'unitId')::uuid; f uuid:=nullif(p->>'fundId','')::uuid; i uuid:=(p->>'inventoryAccountId')::uuid;
  c uuid:=(p->>'counterpartAccountId')::uuid; cost numeric; total numeric; j jsonb; obj uuid; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR p->>'action' IS DISTINCT FROM 'create_journal' OR coalesce(p->>'unitCost','') !~ '^[0-9]{1,14}(\.[0-9]{1,2})?$'
    OR length(btrim(coalesce(p->>'evidence',''))) NOT BETWEEN 3 AND 800 THEN
    RAISE EXCEPTION 'Penilaian tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prev FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prev.actor_id<>a OR prev.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prev.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  SELECT * INTO m FROM public.ga_inventory_movements WHERE tenant_id=t AND id=(p->>'movementId')::uuid FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mutasi persediaan tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_inventory_links WHERE tenant_id=t AND movement_id=m.id) THEN
    RAISE EXCEPTION 'Mutasi sudah memiliki jurnal' USING ERRCODE='23505'; END IF;
  cost:=(p->>'unitCost')::numeric; total:=abs(m.quantity_delta::numeric)*cost;
  IF cost<=0 OR total<>trunc(total) OR total>99999999999999 THEN
    RAISE EXCEPTION 'Nilai persediaan harus rupiah bulat dalam batas jurnal' USING ERRCODE='23514'; END IF;
  PERFORM public.accounting_validate_inventory_accounts(t,e,i,c,m.quantity_delta);
  j:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
    'date',p->>'date','description','Persediaan '||m.id::text,'lines',jsonb_build_array(
      jsonb_build_object('accountId',i,'unitId',u,'fundId',f,'debit',CASE WHEN m.quantity_delta>0 THEN trunc(total)::text ELSE '0' END,
        'credit',CASE WHEN m.quantity_delta<0 THEN trunc(total)::text ELSE '0' END),
      jsonb_build_object('accountId',c,'unitId',u,'fundId',f,'debit',CASE WHEN m.quantity_delta<0 THEN trunc(total)::text ELSE '0' END,
        'credit',CASE WHEN m.quantity_delta>0 THEN trunc(total)::text ELSE '0' END))));
  obj:=(j->>'id')::uuid;
  INSERT INTO public.accounting_inventory_links VALUES(t,e,m.id,obj,u,f,i,c,m.quantity_delta,cost,total,btrim(p->>'evidence'));
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_inventory_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_inventory_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
