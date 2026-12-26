-- Keep the existing stock ledger and identifiers, with separate operational ownership.
-- Only items explicitly referenced by kitchen recipes can be classified automatically.
BEGIN;
ALTER TABLE public.ga_inventory_items ADD COLUMN inventory_scope text NOT NULL DEFAULT 'general'
  CHECK (inventory_scope IN ('general','kitchen'));

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.ga_kitchen_ingredients k JOIN public.ga_purchase_lines p
    ON p.tenant_id=k.tenant_id AND p.inventory_id=k.item_id JOIN public.ga_purchase_requests r
    ON r.tenant_id=p.tenant_id AND r.id=p.request_id WHERE r.status IN ('pending','approved','issued','partial')) THEN
    RAISE EXCEPTION 'Bahan dapur juga dipakai pada pengadaan sarana. Rekonsiliasi kepemilikan stok sebelum migrasi.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ga_kitchen_ingredients k
    JOIN public.ga_inventory_movements m ON m.tenant_id=k.tenant_id AND m.item_id=k.item_id
    JOIN public.accounting_inventory_links l ON l.tenant_id=m.tenant_id AND l.movement_id=m.id) THEN
    RAISE EXCEPTION 'Bahan dapur memiliki mutasi yang sudah tertaut ke jurnal Accounting. Rekonsiliasi referensi jurnal sebelum migrasi.';
  END IF;
END $$;
UPDATE public.ga_inventory_items i SET inventory_scope='kitchen'
WHERE EXISTS (SELECT 1 FROM public.ga_kitchen_ingredients k WHERE k.tenant_id=i.tenant_id AND k.item_id=i.id);
CREATE INDEX ga_inventory_scope_idx ON public.ga_inventory_items(tenant_id,inventory_scope,status,name,id);

ALTER FUNCTION public.manage_ga_inventory_item(uuid,uuid,jsonb) RENAME TO manage_ga_inventory_item_unscoped;
REVOKE ALL ON FUNCTION public.manage_ga_inventory_item_unscoped(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
ALTER FUNCTION public.adjust_ga_inventory_stock(uuid,uuid,uuid,integer,text,uuid) RENAME TO adjust_ga_inventory_stock_unscoped;
REVOKE ALL ON FUNCTION public.adjust_ga_inventory_stock_unscoped(uuid,uuid,uuid,integer,text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.manage_ga_inventory_scoped(t uuid,a uuid,p jsonb,s text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; item uuid; scope text;
BEGIN
  IF s NOT IN ('general','kitchen') OR s IS NULL THEN RAISE EXCEPTION 'Invalid inventory scope' USING ERRCODE='22023'; END IF;
  result:=public.manage_ga_inventory_item_unscoped(t,a,p);
  item:=(result->>'id')::uuid;
  SELECT inventory_scope INTO scope FROM public.ga_inventory_items WHERE tenant_id=t AND id=item FOR UPDATE;
  IF p->>'action'='create' AND NOT coalesce((result->>'replayed')::boolean,false) AND s='kitchen' THEN
    UPDATE public.ga_inventory_items SET inventory_scope='kitchen' WHERE tenant_id=t AND id=item;
  ELSIF scope IS DISTINCT FROM s THEN
    RAISE EXCEPTION 'Barang berada di ruang inventaris lain' USING ERRCODE='42501';
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.manage_ga_inventory_scoped(uuid,uuid,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.manage_ga_inventory_item(p_tenant_id uuid,p_actor_user_id uuid,p_item jsonb) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT public.manage_ga_inventory_scoped(p_tenant_id,p_actor_user_id,p_item,'general')
$$;
CREATE FUNCTION public.manage_kitchen_inventory_item(p_tenant_id uuid,p_actor_user_id uuid,p_item jsonb) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT public.manage_ga_inventory_scoped(p_tenant_id,p_actor_user_id,p_item,'kitchen')
$$;
CREATE FUNCTION public.adjust_ga_inventory_stock(p_tenant_id uuid,p_actor_user_id uuid,p_item_id uuid,p_delta integer,p_reason text,p_client_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=p_tenant_id AND id=p_item_id AND inventory_scope='general') THEN
    RAISE EXCEPTION 'Barang tidak ditemukan pada inventaris sarana' USING ERRCODE='P0002'; END IF;
  RETURN public.adjust_ga_inventory_stock_unscoped(p_tenant_id,p_actor_user_id,p_item_id,p_delta,p_reason,p_client_request_id);
END $$;
CREATE FUNCTION public.adjust_kitchen_inventory_stock(p_tenant_id uuid,p_actor_user_id uuid,p_item_id uuid,p_delta integer,p_reason text,p_client_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=p_tenant_id AND id=p_item_id AND inventory_scope='kitchen') THEN
    RAISE EXCEPTION 'Bahan tidak ditemukan pada inventaris dapur' USING ERRCODE='P0002'; END IF;
  RETURN public.adjust_ga_inventory_stock_unscoped(p_tenant_id,p_actor_user_id,p_item_id,p_delta,p_reason,p_client_request_id);
END $$;
REVOKE ALL ON FUNCTION public.manage_ga_inventory_item(uuid,uuid,jsonb), public.manage_kitchen_inventory_item(uuid,uuid,jsonb),
  public.adjust_ga_inventory_stock(uuid,uuid,uuid,integer,text,uuid), public.adjust_kitchen_inventory_stock(uuid,uuid,uuid,integer,text,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.manage_ga_inventory_item(uuid,uuid,jsonb), public.manage_kitchen_inventory_item(uuid,uuid,jsonb),
  public.adjust_ga_inventory_stock(uuid,uuid,uuid,integer,text,uuid), public.adjust_kitchen_inventory_stock(uuid,uuid,uuid,integer,text,uuid) TO service_role;

CREATE FUNCTION public.require_general_purchase_inventory() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.inventory_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ga_inventory_items
    WHERE tenant_id=NEW.tenant_id AND id=NEW.inventory_id AND inventory_scope='general') THEN
    RAISE EXCEPTION 'Pengadaan sarana tidak dapat memakai bahan dapur' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ga_purchase_inventory_scope BEFORE INSERT OR UPDATE OF tenant_id,inventory_id ON public.ga_purchase_lines
  FOR EACH ROW EXECUTE FUNCTION public.require_general_purchase_inventory();
CREATE FUNCTION public.require_kitchen_ingredient_inventory() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=NEW.tenant_id AND id=NEW.item_id AND inventory_scope='kitchen') THEN
    RAISE EXCEPTION 'Resep harus memakai bahan dapur' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ga_kitchen_ingredient_scope BEFORE INSERT OR UPDATE OF tenant_id,item_id ON public.ga_kitchen_ingredients
  FOR EACH ROW EXECUTE FUNCTION public.require_kitchen_ingredient_inventory();

CREATE FUNCTION public.transfer_ga_inventory_to_kitchen(t uuid,a uuid,i uuid,req uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE item public.ga_inventory_items%ROWTYPE; event public.ga_inventory_item_events%ROWTYPE;
BEGIN
  IF req IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a AND status='active'
    AND role IN ('admin','super_admin') AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')) THEN
    RAISE EXCEPTION 'Akses inventaris ditolak' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||':ga-item:'||req::text,0));
  SELECT * INTO event FROM public.ga_inventory_item_events WHERE tenant_id=t AND client_request_id=req;
  IF FOUND THEN
    IF event.item_id<>i OR event.created_by<>a OR event.after_data->>'inventory_scope' IS DISTINCT FROM 'kitchen' THEN
      RAISE EXCEPTION 'Permintaan bertentangan' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('id',i,'replayed',true);
  END IF;
  SELECT * INTO item FROM public.ga_inventory_items WHERE tenant_id=t AND id=i AND inventory_scope='general' AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Barang sarana tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.ga_purchase_lines l JOIN public.ga_purchase_requests r ON r.tenant_id=l.tenant_id AND r.id=l.request_id
    WHERE l.tenant_id=t AND l.inventory_id=i AND r.status IN ('pending','approved','issued','partial')) THEN
    RAISE EXCEPTION 'Selesaikan pengadaan aktif barang ini sebelum dipindahkan' USING ERRCODE='23514'; END IF;
  UPDATE public.ga_inventory_items SET inventory_scope='kitchen',updated_by=a,updated_at=now() WHERE tenant_id=t AND id=i;
  INSERT INTO public.ga_inventory_item_events(tenant_id,item_id,before_data,after_data,client_request_id,created_by)
    VALUES(t,i,jsonb_build_object('inventory_scope','general'),jsonb_build_object('inventory_scope','kitchen'),req,a);
  RETURN jsonb_build_object('id',i,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.transfer_ga_inventory_to_kitchen(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_ga_inventory_to_kitchen(uuid,uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.ga_kitchen_mutate(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  act text:=p->>'action'; result jsonb; previous public.ga_kitchen_events%ROWTYPE;
  recipe uuid; plan uuid; ingredient jsonb; item uuid; qty integer; yield_n integer;
  batches integer; required bigint; seen uuid[]:='{}'; row_item record;
  plan_row public.ga_kitchen_plans%ROWTYPE;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE tenant_id=t AND user_id=a
    AND (NOT coalesce(module_permissions ? 'ga',false) OR module_permissions->>'ga'='true')) THEN
    RAISE EXCEPTION 'Akses sarana ditolak' USING ERRCODE='42501'; END IF;
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ga-kitchen:'||t,0));
  SELECT * INTO previous FROM public.ga_kitchen_events WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF previous.actor_id<>a OR previous.payload<>p THEN
      RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN previous.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF act='recipe' THEN
    yield_n:=(p->>'yield')::integer;
    IF length(btrim(coalesce(p->>'name',''))) NOT BETWEEN 1 AND 180
      OR yield_n IS NULL OR yield_n NOT BETWEEN 1 AND 1000000
      OR jsonb_typeof(p->'ingredients') IS DISTINCT FROM 'array'
      OR jsonb_typeof(p->'allergens') IS DISTINCT FROM 'array'
      OR jsonb_typeof(p->'reviewed') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'Resep tidak valid' USING ERRCODE='22023'; END IF;
    IF jsonb_array_length(p->'ingredients') NOT BETWEEN 1 AND 100
      OR jsonb_array_length(p->'allergens')>9 THEN
      RAISE EXCEPTION 'Jumlah bahan atau alergen tidak valid' USING ERRCODE='22023'; END IF;
    INSERT INTO public.ga_kitchen_recipes(tenant_id,name,yield_portions,allergens,allergen_reviewed,created_by)
      VALUES(t,btrim(p->>'name'),yield_n,ARRAY(SELECT jsonb_array_elements_text(p->'allergens')),
        (p->>'reviewed')::boolean,a) RETURNING id INTO recipe;
    FOR ingredient IN SELECT value FROM jsonb_array_elements(p->'ingredients') LOOP
      item:=(ingredient->>'itemId')::uuid; qty:=(ingredient->>'quantity')::integer;
      IF item IS NULL OR item=ANY(seen) OR qty IS NULL OR qty NOT BETWEEN 1 AND 1000000
        OR NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=t AND id=item AND status='active' AND inventory_scope='kitchen') THEN
        RAISE EXCEPTION 'Bahan atau jumlah tidak valid' USING ERRCODE='23514'; END IF;
      INSERT INTO public.ga_kitchen_ingredients(tenant_id,recipe_id,item_id,quantity) VALUES(t,recipe,item,qty);
      seen:=array_append(seen,item);
    END LOOP;
  ELSIF act='archive' THEN
    recipe:=(p->>'recipeId')::uuid;
    UPDATE public.ga_kitchen_recipes SET active=false WHERE tenant_id=t AND id=recipe AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Resep aktif tidak ditemukan' USING ERRCODE='P0002'; END IF;
  ELSIF act='plan' THEN
    recipe:=(p->>'recipeId')::uuid; qty:=(p->>'portions')::integer;
    IF qty IS NULL OR qty NOT BETWEEN 1 AND 1000000 OR nullif(p->>'date','') IS NULL
      OR NOT EXISTS (SELECT 1 FROM public.ga_kitchen_recipes WHERE tenant_id=t AND id=recipe AND active) THEN
      RAISE EXCEPTION 'Rencana tidak valid' USING ERRCODE='22023'; END IF;
    INSERT INTO public.ga_kitchen_plans(tenant_id,recipe_id,planned_on,meal,portions,created_by)
      VALUES(t,recipe,(p->>'date')::date,p->>'meal',qty,a) RETURNING id INTO plan;
  ELSIF act IN ('produce','cancel') THEN
    plan:=(p->>'planId')::uuid;
    SELECT * INTO plan_row FROM public.ga_kitchen_plans WHERE tenant_id=t AND id=plan FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Rencana tidak ditemukan' USING ERRCODE='P0002'; END IF;
    IF plan_row.status<>'planned' THEN RAISE EXCEPTION 'Rencana sudah ditutup' USING ERRCODE='23514'; END IF;
    IF act='produce' THEN
      SELECT yield_portions INTO yield_n FROM public.ga_kitchen_recipes WHERE tenant_id=t AND id=plan_row.recipe_id;
      batches:=ceil(plan_row.portions::numeric/yield_n)::integer;
      FOR row_item IN SELECT item_id,quantity FROM public.ga_kitchen_ingredients
        WHERE tenant_id=t AND recipe_id=plan_row.recipe_id ORDER BY item_id LOOP
        required:=row_item.quantity::bigint*batches;
        IF required>2147483647 THEN RAISE EXCEPTION 'Jumlah bahan melebihi batas' USING ERRCODE='22023'; END IF;
        PERFORM public.adjust_kitchen_inventory_stock(t,a,row_item.item_id,-required::integer,
          'Pemakaian dapur '||plan::text,md5(req::text||':'||row_item.item_id::text)::uuid);
      END LOOP;
    END IF;
    UPDATE public.ga_kitchen_plans SET status=CASE WHEN act='produce' THEN 'produced' ELSE 'cancelled' END,
      completed_at=now() WHERE tenant_id=t AND id=plan;
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('id',coalesce(plan,recipe),'alreadyApplied',false);
  INSERT INTO public.ga_kitchen_events(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;

COMMIT;
