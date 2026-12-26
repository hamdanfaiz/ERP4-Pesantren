-- Accounting's facilities inventory journal source must exclude Kitchen stock.
-- Preserve existing journals and all source rows; constrain only future reads and writes.
BEGIN;

CREATE OR REPLACE FUNCTION public.accounting_inventory_page(t uuid,a uuid,r text,e uuid,cursor_at timestamptz,cursor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF (cursor_at IS NULL)<>(cursor_id IS NULL) THEN RAISE EXCEPTION 'Kursor tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN (WITH candidates AS (
    SELECT m.id,m.item_id,i.name,i.item_code,m.quantity_delta,m.created_at,
      EXISTS(SELECT 1 FROM public.accounting_inventory_links z WHERE z.tenant_id=t AND z.movement_id=m.id) linked,
      l.journal_id,l.unit_cost::text,l.amount::text,l.evidence,j.status journal_status
    FROM public.ga_inventory_movements m
    JOIN public.ga_inventory_items i ON (i.tenant_id,i.id)=(m.tenant_id,m.item_id) AND i.inventory_scope='general'
    LEFT JOIN public.accounting_inventory_links l ON (l.tenant_id,l.movement_id,l.entity_id)=(m.tenant_id,m.id,e)
    LEFT JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE m.tenant_id=t AND (cursor_at IS NULL OR (m.created_at,m.id)<(cursor_at,cursor_id))
    ORDER BY m.created_at DESC,m.id DESC LIMIT 201
  ), page AS (SELECT * FROM candidates ORDER BY created_at DESC,id DESC LIMIT 200)
  SELECT jsonb_build_object(
    'sources',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM candidates)>200 THEN
      (SELECT jsonb_build_object('at',created_at,'id',id) FROM page ORDER BY created_at,id LIMIT 1) ELSE NULL END));
END $$;

CREATE OR REPLACE FUNCTION public.accounting_inventory_snapshot(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('sources',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id)
    FROM (SELECT m.id,m.item_id,i.name,i.item_code,m.quantity_delta,m.created_at,
      EXISTS(SELECT 1 FROM public.accounting_inventory_links z WHERE z.tenant_id=t AND z.movement_id=m.id) linked,
      l.journal_id,l.unit_cost::text,l.amount::text,l.evidence,j.status journal_status
      FROM public.ga_inventory_movements m JOIN public.ga_inventory_items i
        ON (i.tenant_id,i.id)=(m.tenant_id,m.item_id) AND i.inventory_scope='general'
      LEFT JOIN public.accounting_inventory_links l ON (l.tenant_id,l.movement_id,l.entity_id)=(m.tenant_id,m.id,e)
      LEFT JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE m.tenant_id=t ORDER BY m.created_at DESC,m.id LIMIT 200) x),'[]'::jsonb));
END $$;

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
  SELECT movement_row.* INTO m
    FROM public.ga_inventory_movements movement_row
    JOIN public.ga_inventory_items inventory_item
      ON (inventory_item.tenant_id,inventory_item.id)=(movement_row.tenant_id,movement_row.item_id)
     AND inventory_item.inventory_scope='general'
    WHERE movement_row.tenant_id=t AND movement_row.id=(p->>'movementId')::uuid
    FOR SHARE OF movement_row,inventory_item;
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

-- Once a Facilities movement has a valuation journal, retain its scope so
-- that source history and the journal cannot become misclassified later.
CREATE OR REPLACE FUNCTION public.transfer_ga_inventory_to_kitchen(t uuid,a uuid,i uuid,req uuid,category_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE item public.ga_inventory_items%ROWTYPE; event public.ga_inventory_item_events%ROWTYPE; category_row public.tenant_reference_items%ROWTYPE;
BEGIN
  IF req IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active'
    AND role IN ('admin','super_admin') AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')) THEN
    RAISE EXCEPTION 'Akses inventaris ditolak' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||':ga-item:'||req::text,0));
  SELECT * INTO event FROM public.ga_inventory_item_events WHERE tenant_id=t AND client_request_id=req;
  IF FOUND THEN
    IF event.item_id<>i OR event.created_by<>a OR event.after_data->>'inventory_scope' IS DISTINCT FROM 'kitchen'
      OR event.after_data->>'category_reference_id' IS DISTINCT FROM category_id::text THEN
      RAISE EXCEPTION 'Permintaan bertentangan' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',i,'replayed',true);
  END IF;
  SELECT * INTO category_row FROM public.tenant_reference_items
    WHERE tenant_id=t AND domain='kitchen_inventory_category' AND id=category_id AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Pilih kategori bahan dapur aktif' USING ERRCODE='23503'; END IF;
  SELECT * INTO item FROM public.ga_inventory_items WHERE tenant_id=t AND id=i AND inventory_scope='general' AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Barang sarana tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.ga_purchase_lines l JOIN public.ga_purchase_requests r ON r.tenant_id=l.tenant_id AND r.id=l.request_id
    WHERE l.tenant_id=t AND l.inventory_id=i AND r.status IN ('pending','approved','issued','partial')) THEN
    RAISE EXCEPTION 'Selesaikan pengadaan aktif barang ini sebelum dipindahkan' USING ERRCODE='23514'; END IF;
  IF EXISTS (SELECT 1 FROM public.accounting_inventory_links l JOIN public.ga_inventory_movements m
    ON m.tenant_id=l.tenant_id AND m.id=l.movement_id WHERE l.tenant_id=t AND m.item_id=i) THEN
    RAISE EXCEPTION 'Barang dengan jurnal akuntansi tidak dapat dipindahkan ke inventaris dapur' USING ERRCODE='23514'; END IF;
  UPDATE public.ga_inventory_items SET inventory_scope='kitchen',category=category_row.name,category_reference_id=category_row.id,
    updated_by=a,updated_at=now() WHERE tenant_id=t AND id=i;
  INSERT INTO public.ga_inventory_item_events(tenant_id,item_id,before_data,after_data,client_request_id,created_by)
    VALUES(t,i,jsonb_build_object('inventory_scope','general','category_reference_domain','ga_inventory_category',
        'category_reference_id',item.category_reference_id,'category',item.category),
      jsonb_build_object('inventory_scope','kitchen','category_reference_domain','kitchen_inventory_category',
        'category_reference_id',category_id,'category',category_row.name),req,a);
  RETURN jsonb_build_object('id',i,'replayed',false);
END $$;

COMMIT;
