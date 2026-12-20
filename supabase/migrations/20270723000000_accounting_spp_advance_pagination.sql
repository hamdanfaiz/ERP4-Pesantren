-- Page eligible advance receipts without hiding older receipts.
BEGIN;
CREATE FUNCTION public.accounting_spp_advance_page(
  t uuid,a uuid,r text,e uuid,cursor_date date,cursor_id uuid,page_size integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 200
    OR (cursor_date IS NULL)<>(cursor_id IS NULL) THEN
    RAISE EXCEPTION 'Posisi daftar penerimaan tidak valid' USING ERRCODE='22023'; END IF;
  WITH eligible AS (
    SELECT adv.source_id,adv.bill_id,adv.amount::text amount,aj.journal_date advance_date
    FROM public.accounting_source_links adv
    JOIN public.accounting_spp_rules ar ON (ar.tenant_id,ar.entity_id,ar.id)=(adv.tenant_id,adv.entity_id,adv.rule_id) AND ar.event='advance'
    JOIN public.accounting_journals aj ON (aj.tenant_id,aj.entity_id,aj.id)=(adv.tenant_id,adv.entity_id,adv.journal_id) AND aj.status='posted'
    JOIN public.accounting_source_links accr ON (accr.tenant_id,accr.entity_id,accr.bill_id)=(adv.tenant_id,adv.entity_id,adv.bill_id) AND accr.source_kind='bill'
    JOIN public.accounting_spp_rules cr ON (cr.tenant_id,cr.entity_id,cr.id)=(accr.tenant_id,accr.entity_id,accr.rule_id) AND cr.event='accrual'
    JOIN public.accounting_journals cj ON (cj.tenant_id,cj.entity_id,cj.id)=(accr.tenant_id,accr.entity_id,accr.journal_id) AND cj.status='posted'
    WHERE adv.tenant_id=t AND adv.entity_id=e AND adv.source_kind='ledger' AND aj.journal_date<=cj.journal_date
      AND adv.amount+coalesce((SELECT sum(ap.amount) FROM public.accounting_spp_advance_applications ap
        WHERE ap.tenant_id=t AND ap.entity_id=e AND ap.accrual_journal_id=accr.journal_id
          AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e
            AND rev.reversal_of=ap.journal_id AND rev.status='posted')),0)<=accr.amount
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals j WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted' AND j.reversal_of IN (aj.id,cj.id))
      AND NOT EXISTS (SELECT 1 FROM public.accounting_spp_advance_applications ap
        WHERE ap.tenant_id=t AND ap.entity_id=e AND ap.advance_source_id=adv.source_id
          AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e
            AND rev.reversal_of=ap.journal_id AND rev.status='posted'))
  ), bounded AS (
    SELECT * FROM eligible WHERE cursor_date IS NULL OR advance_date<cursor_date
      OR (advance_date=cursor_date AND source_id>cursor_id)
    ORDER BY advance_date DESC,source_id LIMIT page_size+1
  ), page AS (
    SELECT * FROM bounded ORDER BY advance_date DESC,source_id LIMIT page_size
  )
  SELECT jsonb_build_object(
    'sources',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.advance_date DESC,p.source_id) FROM page p),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM bounded)>page_size THEN
      (SELECT jsonb_build_object('date',advance_date,'id',source_id) FROM page ORDER BY advance_date,source_id DESC LIMIT 1)
      ELSE NULL END
  ) INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_spp_advance_page(uuid,uuid,text,uuid,date,uuid,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_advance_page(uuid,uuid,text,uuid,date,uuid,integer) TO service_role;
COMMIT;
