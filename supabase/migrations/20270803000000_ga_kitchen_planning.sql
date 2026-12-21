-- Kitchen planning reuses the General Affairs inventory and its stock ledger.
BEGIN;
CREATE TABLE public.ga_kitchen_recipes (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 180),
  yield_portions integer NOT NULL CHECK (yield_portions BETWEEN 1 AND 1000000),
  allergens text[] NOT NULL DEFAULT '{}',
  allergen_reviewed boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true, created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (allergens <@ ARRAY['gluten','milk','egg','fish','shellfish','peanut','tree-nut','soy','sesame']::text[])
);
CREATE TABLE public.ga_kitchen_ingredients (
  tenant_id uuid NOT NULL, recipe_id uuid NOT NULL, item_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  PRIMARY KEY (tenant_id,recipe_id,item_id),
  FOREIGN KEY (tenant_id,recipe_id) REFERENCES public.ga_kitchen_recipes(tenant_id,id),
  FOREIGN KEY (tenant_id,item_id) REFERENCES public.ga_inventory_items(tenant_id,id)
);
CREATE TABLE public.ga_kitchen_plans (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), recipe_id uuid NOT NULL,
  planned_on date NOT NULL, meal text NOT NULL CHECK (meal IN ('breakfast','lunch','dinner','snack')),
  portions integer NOT NULL CHECK (portions BETWEEN 1 AND 1000000),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','produced','cancelled')),
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
  PRIMARY KEY (tenant_id,id),
  FOREIGN KEY (tenant_id,recipe_id) REFERENCES public.ga_kitchen_recipes(tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE INDEX ga_kitchen_plans_date_idx ON public.ga_kitchen_plans(tenant_id,planned_on DESC,id);
CREATE TABLE public.ga_kitchen_events (
  tenant_id uuid NOT NULL, request_id uuid NOT NULL, actor_id uuid NOT NULL,
  payload jsonb NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,request_id),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['ga_kitchen_recipes','ga_kitchen_ingredients','ga_kitchen_plans','ga_kitchen_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',n);
    EXECUTE format('GRANT SELECT ON public.%I TO service_role',n);
  END LOOP;
END $$;

CREATE FUNCTION public.ga_kitchen_mutate(t uuid,a uuid,r text,req uuid,p jsonb)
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
        OR NOT EXISTS (SELECT 1 FROM public.ga_inventory_items WHERE tenant_id=t AND id=item AND status='active') THEN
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
        PERFORM public.adjust_ga_inventory_stock(t,a,row_item.item_id,-required::integer,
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
REVOKE ALL ON FUNCTION public.ga_kitchen_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ga_kitchen_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
