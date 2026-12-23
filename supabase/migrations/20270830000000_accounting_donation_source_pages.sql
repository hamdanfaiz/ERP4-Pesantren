-- Keep older donation receipts available for accounting review and draft creation.
BEGIN;
CREATE FUNCTION public.accounting_donation_page(t uuid,a uuid,r text,e uuid,at_time timestamptz,receipt_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF (at_time IS NULL)<>(receipt_id IS NULL) THEN
    RAISE EXCEPTION 'Posisi daftar penerimaan tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN (WITH candidates AS (
    SELECT d.id,d.campaign_id,d.fund_type,d.payment_method,d.received_at,d.status,d.receipt_number,d.amount::text amount,
      EXISTS (SELECT 1 FROM public.accounting_donation_links l WHERE l.tenant_id=t AND l.donation_id=d.id) linked
    FROM public.donations d WHERE d.tenant_id=t AND d.campaign_id IS NOT NULL
      AND (at_time IS NULL OR (d.received_at,d.id)<(at_time,receipt_id))
    ORDER BY d.received_at DESC,d.id DESC LIMIT 201
  ), page AS (SELECT * FROM candidates ORDER BY received_at DESC,id DESC LIMIT 200)
  SELECT jsonb_build_object(
    'campaigns',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',title,'fundType',fund_type) ORDER BY title)
      FROM public.donation_campaigns WHERE tenant_id=t),'[]'::jsonb),
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.version DESC)
      FROM public.accounting_donation_rules x WHERE x.tenant_id=t AND x.entity_id=e),'[]'::jsonb),
    'receipts',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.received_at DESC,p.id DESC) FROM page p),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM candidates)>200 THEN
      (SELECT jsonb_build_object('at',received_at,'id',id) FROM page ORDER BY received_at,id LIMIT 1) ELSE NULL END));
END $$;
REVOKE ALL ON FUNCTION public.accounting_donation_page(uuid,uuid,text,uuid,timestamptz,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_donation_page(uuid,uuid,text,uuid,timestamptz,uuid) TO service_role;
COMMIT;
