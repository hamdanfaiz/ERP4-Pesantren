-- Keyset pages keep older operational sources reachable without changing posting.
BEGIN;
CREATE INDEX IF NOT EXISTS ga_inventory_movements_accounting_page_idx
  ON public.ga_inventory_movements(tenant_id,created_at DESC,id DESC);

CREATE FUNCTION public.accounting_inventory_page(t uuid,a uuid,r text,e uuid,cursor_at timestamptz,cursor_id uuid)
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
    FROM public.ga_inventory_movements m JOIN public.ga_inventory_items i ON (i.tenant_id,i.id)=(m.tenant_id,m.item_id)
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

CREATE FUNCTION public.accounting_cooperative_page(t uuid,a uuid,r text,e uuid,cursor_date date,cursor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF (cursor_date IS NULL)<>(cursor_id IS NULL) THEN RAISE EXCEPTION 'Kursor tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN (WITH candidates AS (
    SELECT s.* FROM public.accounting_cooperative_source(t) s
    WHERE cursor_date IS NULL OR (s.source_date,s.ledger_id)<(cursor_date,cursor_id)
    ORDER BY s.source_date DESC,s.ledger_id DESC LIMIT 201
  ), page AS (SELECT * FROM candidates ORDER BY source_date DESC,ledger_id DESC LIMIT 200)
  SELECT jsonb_build_object(
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.starts_on DESC,x.id) FROM public.accounting_cooperative_rules x
      WHERE x.tenant_id=t AND x.entity_id=e),'[]'::jsonb),
    'sources',coalesce((SELECT jsonb_agg(jsonb_build_object('ledgerId',p.ledger_id,'event',p.event,'date',p.source_date,
      'amount',p.amount::text,'cost',p.cost::text,'linked',EXISTS(SELECT 1 FROM public.accounting_cooperative_links l
      WHERE l.tenant_id=t AND l.ledger_id=p.ledger_id)) ORDER BY p.source_date DESC,p.ledger_id DESC) FROM page p),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM candidates)>200 THEN
      (SELECT jsonb_build_object('date',source_date,'id',ledger_id) FROM page ORDER BY source_date,ledger_id LIMIT 1) ELSE NULL END));
END $$;
REVOKE ALL ON FUNCTION public.accounting_inventory_page(uuid,uuid,text,uuid,timestamptz,uuid),
  public.accounting_cooperative_page(uuid,uuid,text,uuid,date,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_inventory_page(uuid,uuid,text,uuid,timestamptz,uuid),
  public.accounting_cooperative_page(uuid,uuid,text,uuid,date,uuid) TO service_role;
COMMIT;
