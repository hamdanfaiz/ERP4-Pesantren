BEGIN;

-- Record actual kitchen output and consumption through the existing stock ledger.
-- The original recipe-based production RPC remains available to older clients.
CREATE INDEX ga_kitchen_actual_events_idx ON public.ga_kitchen_events
  (tenant_id, created_at DESC, request_id DESC) WHERE payload->>'action' = 'produce-actual';

CREATE FUNCTION public.ga_kitchen_produce_actual(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  previous public.ga_kitchen_events%ROWTYPE;
  plan_row public.ga_kitchen_plans%ROWTYPE;
  plan_id uuid; item_id_value uuid; line jsonb; qty bigint; actual_yield integer;
  recipe_yield integer; batches bigint; expected bigint; seen uuid[] := '{}';
  ingredient record; changed boolean := false; positive_count integer := 0;
  reason text := btrim(coalesce(p->>'reason','')); result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a
    AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')) THEN
    RAISE EXCEPTION 'Akses dapur ditolak' USING ERRCODE='42501'; END IF;
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p->>'action' IS DISTINCT FROM 'produce-actual'
    OR jsonb_typeof(p->'actualPortions') IS DISTINCT FROM 'number'
    OR coalesce(p->>'actualPortions','') !~ '^[1-9][0-9]{0,6}$'
    OR jsonb_typeof(p->'items') IS DISTINCT FROM 'array' OR length(reason)>1000 THEN
    RAISE EXCEPTION 'Produksi tidak valid' USING ERRCODE='22023'; END IF;
  actual_yield := (p->>'actualPortions')::integer;
  IF actual_yield>1000000 OR jsonb_array_length(p->'items') NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Jumlah produksi tidak valid' USING ERRCODE='22023'; END IF;
  plan_id := (p->>'planId')::uuid;
  IF plan_id IS NULL THEN RAISE EXCEPTION 'Rencana tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ga-kitchen:'||t,0));
  SELECT * INTO previous FROM public.ga_kitchen_events WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF previous.actor_id<>a OR previous.payload<>p THEN
      RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN previous.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  SELECT * INTO plan_row FROM public.ga_kitchen_plans WHERE tenant_id=t AND id=plan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rencana tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF plan_row.status<>'planned' THEN RAISE EXCEPTION 'Rencana sudah ditutup' USING ERRCODE='23514'; END IF;
  SELECT yield_portions INTO recipe_yield FROM public.ga_kitchen_recipes WHERE tenant_id=t AND id=plan_row.recipe_id;
  IF recipe_yield IS NULL OR recipe_yield<1 THEN RAISE EXCEPTION 'Resep tidak valid' USING ERRCODE='23514'; END IF;
  batches := ceil(plan_row.portions::numeric/recipe_yield)::bigint;
  changed := actual_yield<>plan_row.portions;
  FOR line IN SELECT value FROM jsonb_array_elements(p->'items') LOOP
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR jsonb_typeof(line->'quantity') IS DISTINCT FROM 'number'
      OR coalesce(line->>'quantity','') !~ '^(0|[1-9][0-9]{0,9})$' THEN
      RAISE EXCEPTION 'Jumlah bahan tidak valid' USING ERRCODE='22023'; END IF;
    item_id_value := (line->>'itemId')::uuid;
    qty := (line->>'quantity')::bigint;
    IF item_id_value IS NULL OR item_id_value=ANY(seen) OR qty>2147483647 THEN
      RAISE EXCEPTION 'Bahan atau jumlah tidak valid' USING ERRCODE='22023'; END IF;
    SELECT quantity::bigint*batches INTO expected FROM public.ga_kitchen_ingredients
      WHERE tenant_id=t AND recipe_id=plan_row.recipe_id AND item_id=item_id_value;
    IF NOT FOUND THEN RAISE EXCEPTION 'Bahan tidak terdapat dalam resep' USING ERRCODE='23514'; END IF;
    changed := changed OR qty<>expected;
    IF qty>0 THEN positive_count := positive_count+1; END IF;
    seen := array_append(seen,item_id_value);
  END LOOP;
  IF positive_count=0 OR cardinality(seen)<>(SELECT count(*) FROM public.ga_kitchen_ingredients
    WHERE tenant_id=t AND recipe_id=plan_row.recipe_id) THEN
    RAISE EXCEPTION 'Catat seluruh bahan resep dengan pemakaian positif' USING ERRCODE='22023'; END IF;
  IF changed AND reason='' THEN RAISE EXCEPTION 'Alasan selisih produksi wajib diisi' USING ERRCODE='22023'; END IF;
  -- Stable order prevents stock row lock inversions. Any failure rolls back all movements.
  FOR line IN SELECT value FROM jsonb_array_elements(p->'items') ORDER BY value->>'itemId' LOOP
    item_id_value := (line->>'itemId')::uuid; qty := (line->>'quantity')::bigint;
    IF qty>0 THEN
      PERFORM public.adjust_kitchen_inventory_stock(t,a,item_id_value,-qty::integer,
        'Pemakaian aktual dapur '||plan_id::text,md5(req::text||':'||item_id_value::text)::uuid);
    END IF;
  END LOOP;
  UPDATE public.ga_kitchen_plans SET status='produced',completed_at=now() WHERE tenant_id=t AND id=plan_id;
  result := jsonb_build_object('id',plan_id,'alreadyApplied',false);
  INSERT INTO public.ga_kitchen_events(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ga_kitchen_produce_actual(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ga_kitchen_produce_actual(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
