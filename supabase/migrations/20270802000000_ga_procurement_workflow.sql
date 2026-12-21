-- Procurement reuses accounting suppliers and GA inventory. No historical
-- stock or accounting transactions are rewritten.
BEGIN;

CREATE TABLE public.ga_purchase_requests (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_id uuid NOT NULL, number text NOT NULL, title text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','rejected','approved','issued','partial','received','cancelled')),
  created_by uuid NOT NULL, reviewed_by uuid, review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id), UNIQUE (tenant_id,number),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,reviewed_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (length(btrim(title)) BETWEEN 1 AND 180)
);
CREATE TABLE public.ga_purchase_lines (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), request_id uuid NOT NULL,
  inventory_id uuid, description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 180),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  unit_price numeric(16,2) CHECK (unit_price > 0), received integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id,id), FOREIGN KEY (tenant_id,request_id) REFERENCES public.ga_purchase_requests(tenant_id,id),
  FOREIGN KEY (tenant_id,inventory_id) REFERENCES public.ga_inventory_items(tenant_id,id),
  CHECK (received BETWEEN 0 AND quantity)
);
CREATE INDEX ga_purchase_lines_request_idx ON public.ga_purchase_lines(tenant_id,request_id);
CREATE TABLE public.ga_purchase_orders (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), request_id uuid NOT NULL,
  entity_id uuid NOT NULL, supplier_id uuid NOT NULL, number text NOT NULL,
  expected_on date, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id), UNIQUE (tenant_id,request_id), UNIQUE (tenant_id,number),
  FOREIGN KEY (tenant_id,request_id) REFERENCES public.ga_purchase_requests(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,supplier_id) REFERENCES public.accounting_suppliers(tenant_id,entity_id,id)
);
CREATE TABLE public.ga_purchase_events (
  tenant_id uuid NOT NULL, request_id uuid NOT NULL, actor_id uuid NOT NULL, purchase_id uuid NOT NULL,
  payload jsonb NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,request_id),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,purchase_id) REFERENCES public.ga_purchase_requests(tenant_id,id)
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['ga_purchase_requests','ga_purchase_lines','ga_purchase_orders','ga_purchase_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',n);
    EXECUTE format('GRANT SELECT ON public.%I TO service_role',n);
  END LOOP;
END $$;

-- Accounting tables intentionally have no direct service-role table grants.
-- Return only the supplier and entity identifiers needed by procurement.
CREATE FUNCTION public.ga_procurement_catalog(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE entities jsonb; suppliers jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a
    AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')) THEN
    RAISE EXCEPTION 'Akses sarana ditolak' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x.name,x.id),'[]'::jsonb) INTO entities
    FROM (SELECT id,code,name FROM public.accounting_entities WHERE tenant_id=t LIMIT 501) x;
  SELECT coalesce(jsonb_agg(x ORDER BY x.name,x.id),'[]'::jsonb) INTO suppliers
    FROM (SELECT id,entity_id,code,name FROM public.accounting_suppliers WHERE tenant_id=t LIMIT 5001) x;
  IF jsonb_array_length(entities)>500 OR jsonb_array_length(suppliers)>5000 THEN
    RAISE EXCEPTION 'Katalog pengadaan melewati batas tampilan' USING ERRCODE='54000'; END IF;
  RETURN jsonb_build_object('entities',entities,'suppliers',suppliers);
END $$;
REVOKE ALL ON FUNCTION public.ga_procurement_catalog(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ga_procurement_catalog(uuid,uuid,text) TO service_role;

-- Only the server can call this function. The server checks each action's
-- effective permission. The database independently checks active tenant/actor.
CREATE FUNCTION public.ga_procurement_mutate(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  act text:=p->>'action'; purchase uuid; ent uuid; supplier uuid; line jsonb; lid uuid;
  inv uuid; qty integer; price numeric; n integer; seen uuid[]:='{}'; result jsonb;
  previous public.ga_purchase_events%ROWTYPE; header public.ga_purchase_requests%ROWTYPE;
  detail public.ga_purchase_lines%ROWTYPE; receipt_id uuid;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a
    AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')) THEN
    RAISE EXCEPTION 'Akses sarana ditolak' USING ERRCODE='42501';
  END IF;
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ga-procurement:'||t,0));
  SELECT * INTO previous FROM public.ga_purchase_events WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF previous.actor_id<>a OR previous.payload<>p THEN
      RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN previous.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF act='create' THEN
    ent:=(p->>'entityId')::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=ent)
      OR length(btrim(coalesce(p->>'title',''))) NOT BETWEEN 1 AND 180
      OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Permintaan pengadaan tidak valid' USING ERRCODE='22023'; END IF;
    IF jsonb_array_length(p->'lines') NOT BETWEEN 1 AND 50 THEN
      RAISE EXCEPTION 'Jumlah baris tidak valid' USING ERRCODE='22023'; END IF;
    INSERT INTO public.ga_purchase_requests(tenant_id,entity_id,number,title,created_by)
      VALUES(t,ent,'PR-'||upper(replace(req::text,'-','')),btrim(p->>'title'),a) RETURNING id INTO purchase;
    FOR line IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
      inv:=nullif(line->>'inventoryId','')::uuid; qty:=(line->>'quantity')::integer;
      IF qty IS NULL OR qty NOT BETWEEN 1 AND 1000000
        OR length(btrim(coalesce(line->>'description',''))) NOT BETWEEN 1 AND 180
        OR (inv IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=t AND id=inv AND status='active')) THEN
        RAISE EXCEPTION 'Barang atau jumlah tidak valid' USING ERRCODE='23514'; END IF;
      INSERT INTO public.ga_purchase_lines(tenant_id,request_id,inventory_id,description,quantity)
        VALUES(t,purchase,inv,btrim(line->>'description'),qty);
    END LOOP;
  ELSE
    purchase:=(p->>'purchaseId')::uuid;
    SELECT * INTO header FROM public.ga_purchase_requests WHERE tenant_id=t AND id=purchase FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Permintaan tidak ditemukan' USING ERRCODE='P0002'; END IF;
    IF act IN ('approve','reject') THEN
      IF header.status<>'pending' OR header.created_by=a THEN
        RAISE EXCEPTION 'Permintaan memerlukan pemeriksa lain dan status menunggu' USING ERRCODE='23514'; END IF;
      IF act='reject' THEN
        IF length(btrim(coalesce(p->>'note',''))) NOT BETWEEN 1 AND 500 THEN
          RAISE EXCEPTION 'Alasan penolakan diperlukan' USING ERRCODE='22023'; END IF;
        UPDATE public.ga_purchase_requests SET status='rejected',reviewed_by=a,review_note=btrim(p->>'note'),updated_at=now()
          WHERE tenant_id=t AND id=purchase;
      ELSE
        supplier:=(p->>'supplierId')::uuid;
        IF NOT EXISTS (SELECT 1 FROM public.accounting_suppliers WHERE tenant_id=t AND entity_id=header.entity_id AND id=supplier)
          OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' THEN
          RAISE EXCEPTION 'Pemasok atau harga tidak valid' USING ERRCODE='22023'; END IF;
        FOR line IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
          lid:=(line->>'id')::uuid; price:=(line->>'unitPrice')::numeric;
          IF lid IS NULL OR lid=ANY(seen) OR price IS NULL OR price<=0 OR price>99999999999999.99 OR price<>round(price,2) THEN
            RAISE EXCEPTION 'Harga atau baris tidak valid' USING ERRCODE='22023'; END IF;
          UPDATE public.ga_purchase_lines SET unit_price=price WHERE tenant_id=t AND request_id=purchase AND id=lid;
          IF NOT FOUND THEN RAISE EXCEPTION 'Baris tidak ditemukan' USING ERRCODE='P0002'; END IF;
          seen:=array_append(seen,lid);
        END LOOP;
        SELECT count(*) INTO n FROM public.ga_purchase_lines WHERE tenant_id=t AND request_id=purchase;
        IF cardinality(seen)<>n THEN RAISE EXCEPTION 'Harga seluruh baris diperlukan' USING ERRCODE='22023'; END IF;
        INSERT INTO public.ga_purchase_orders(tenant_id,request_id,entity_id,supplier_id,number,expected_on)
          VALUES(t,purchase,header.entity_id,supplier,'PO-'||upper(replace(purchase::text,'-','')),nullif(p->>'expectedOn','')::date);
        UPDATE public.ga_purchase_requests SET status='approved',reviewed_by=a,review_note=left(coalesce(p->>'note',''),500),updated_at=now()
          WHERE tenant_id=t AND id=purchase;
      END IF;
    ELSIF act='cancel' THEN
      IF header.status NOT IN ('pending','approved','issued') OR length(btrim(coalesce(p->>'note',''))) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION 'Pesanan yang sudah diterima tidak dapat dibatalkan' USING ERRCODE='23514'; END IF;
      UPDATE public.ga_purchase_requests SET status='cancelled',review_note=btrim(p->>'note'),updated_at=now()
        WHERE tenant_id=t AND id=purchase;
    ELSIF act='issue' THEN
      IF header.status<>'approved' THEN RAISE EXCEPTION 'Pesanan belum siap diterbitkan' USING ERRCODE='23514'; END IF;
      UPDATE public.ga_purchase_requests SET status='issued',updated_at=now() WHERE tenant_id=t AND id=purchase;
    ELSIF act='receive' THEN
      IF header.status NOT IN ('issued','partial') OR jsonb_typeof(p->'lines') IS DISTINCT FROM 'array'
        OR jsonb_array_length(p->'lines') NOT BETWEEN 1 AND 50 THEN
        RAISE EXCEPTION 'Pesanan belum dapat diterima' USING ERRCODE='23514'; END IF;
      FOR line IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
        lid:=(line->>'id')::uuid; qty:=(line->>'quantity')::integer;
        IF lid IS NULL OR lid=ANY(seen) OR qty IS NULL OR qty<1 THEN
          RAISE EXCEPTION 'Penerimaan tidak valid' USING ERRCODE='22023'; END IF;
        SELECT * INTO detail FROM public.ga_purchase_lines WHERE tenant_id=t AND request_id=purchase AND id=lid FOR UPDATE;
        IF NOT FOUND OR qty>detail.quantity-detail.received THEN
          RAISE EXCEPTION 'Jumlah penerimaan melebihi sisa' USING ERRCODE='23514'; END IF;
        IF detail.inventory_id IS NOT NULL THEN
          receipt_id:=md5(req::text||':'||lid::text)::uuid;
          PERFORM public.adjust_ga_inventory_stock(t,a,detail.inventory_id,qty,'Penerimaan pengadaan '||header.number,receipt_id);
        END IF;
        UPDATE public.ga_purchase_lines SET received=received+qty WHERE tenant_id=t AND id=lid;
        seen:=array_append(seen,lid);
      END LOOP;
      UPDATE public.ga_purchase_requests SET status=CASE WHEN EXISTS (
        SELECT 1 FROM public.ga_purchase_lines WHERE tenant_id=t AND request_id=purchase AND received<quantity
      ) THEN 'partial' ELSE 'received' END,updated_at=now() WHERE tenant_id=t AND id=purchase;
    ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023';
    END IF;
  END IF;
  result:=jsonb_build_object('id',purchase,'alreadyApplied',false);
  INSERT INTO public.ga_purchase_events(tenant_id,request_id,actor_id,purchase_id,payload,result) VALUES(t,req,a,purchase,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.ga_procurement_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ga_procurement_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
