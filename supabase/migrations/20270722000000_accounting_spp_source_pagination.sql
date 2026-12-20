-- Keyset pagination keeps older unlinked SPP sources reachable at scale.
BEGIN;
CREATE FUNCTION public.accounting_spp_catalog_page(
  t uuid,a uuid,r text,e uuid,cursor_date date,cursor_id uuid,cursor_kind text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF NOT ((cursor_date IS NULL AND cursor_id IS NULL AND cursor_kind IS NULL)
    OR (cursor_date IS NOT NULL AND cursor_id IS NOT NULL AND cursor_kind IS NOT NULL
      AND cursor_kind IN ('bill','ledger'))) THEN
    RAISE EXCEPTION 'Posisi daftar sumber tidak valid' USING ERRCODE='22023'; END IF;
  WITH sources AS (
    SELECT 'bill'::text source_kind,f.id source_id,f.id bill_id,f.bill_date source_date,trunc(f.amount)::text amount
    FROM public.finance_bills f JOIN public.accounting_entity_units u
      ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
    WHERE f.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition' AND f.status<>'waived'
      AND NOT EXISTS (SELECT 1 FROM public.accounting_source_links l
        WHERE l.tenant_id=t AND l.source_kind='bill' AND l.source_id=f.id)
    UNION ALL
    SELECT 'ledger',g.id,f.id,(g.posted_at AT TIME ZONE 'Asia/Jakarta')::date,trunc(g.amount)::text
    FROM public.finance_ledger g JOIN public.finance_bills f ON (f.tenant_id,f.id)=(g.tenant_id,g.source_id)
    JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
    WHERE g.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition' AND f.status<>'waived'
      AND g.source_type='bill' AND g.entry_type='income'
      AND NOT EXISTS (SELECT 1 FROM public.accounting_source_links l
        WHERE l.tenant_id=t AND l.source_kind='ledger' AND l.source_id=g.id)
  ), bounded AS (
    SELECT * FROM sources WHERE cursor_date IS NULL OR source_date<cursor_date
      OR (source_date=cursor_date AND (source_id,source_kind)>(cursor_id,cursor_kind))
    ORDER BY source_date DESC,source_id,source_kind LIMIT 201
  ), page AS (
    SELECT * FROM bounded ORDER BY source_date DESC,source_id,source_kind LIMIT 200
  )
  SELECT jsonb_build_object(
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.event,x.version DESC)
      FROM public.accounting_spp_rules x WHERE x.tenant_id=t AND x.entity_id=e),'[]'::jsonb),
    'sources',coalesce((SELECT jsonb_agg(to_jsonb(p)||'{"linked":false}'::jsonb
      ORDER BY p.source_date DESC,p.source_id,p.source_kind) FROM page p),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM bounded)>200 THEN
      (SELECT jsonb_build_object('date',source_date,'id',source_id,'kind',source_kind)
       FROM page ORDER BY source_date ASC,source_id DESC,source_kind DESC LIMIT 1)
      ELSE NULL END
  ) INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_spp_catalog_page(uuid,uuid,text,uuid,date,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_catalog_page(uuid,uuid,text,uuid,date,uuid,text) TO service_role;
COMMIT;
