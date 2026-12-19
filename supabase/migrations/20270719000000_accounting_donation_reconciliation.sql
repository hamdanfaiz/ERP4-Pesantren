-- Reconcile linked donation receipts against posted journals and posted reversals.
BEGIN;
CREATE FUNCTION public.accounting_donation_reconciliation(t uuid,a uuid,r text,e uuid,
  starts date,ends date,page_offset integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF starts IS NULL OR ends IS NULL OR NOT isfinite(starts) OR NOT isfinite(ends)
    OR ends<starts OR ends-starts>365 OR page_offset IS NULL OR page_offset<0 OR page_offset>1000000 THEN
    RAISE EXCEPTION 'Rentang atau halaman laporan tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  WITH linked AS (
    SELECT d.id donation_id,d.fund_type,d.receipt_number,d.status source_status,d.voided_at,
      l.amount,j.id journal_id,j.number,j.journal_date,rev.id reversal_id,rev.number reversal_number,
      rev.journal_date reversal_date
    FROM public.accounting_donation_links l
    JOIN public.donations d ON (d.tenant_id,d.id)=(l.tenant_id,l.donation_id)
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      AND j.status='posted' AND j.journal_date<=ends
    LEFT JOIN public.accounting_journals rev ON (rev.tenant_id,rev.entity_id,rev.reversal_of)=(j.tenant_id,j.entity_id,j.id)
      AND rev.status='posted' AND rev.journal_date<=ends
    WHERE l.tenant_id=t AND l.entity_id=e
  ), events AS (
    SELECT donation_id,fund_type,receipt_number,journal_id,number,journal_date event_date,
      'receipt'::text movement,amount,
      (source_status='voided' AND (voided_at AT TIME ZONE 'Asia/Jakarta')::date<=ends AND reversal_id IS NULL) review
    FROM linked WHERE journal_date BETWEEN starts AND ends
    UNION ALL
    SELECT donation_id,fund_type,receipt_number,reversal_id,reversal_number,reversal_date,
      'reversal',-amount,(source_status='confirmed' OR (voided_at AT TIME ZONE 'Asia/Jakarta')::date>ends)
    FROM linked WHERE reversal_date BETWEEN starts AND ends
  ), groups AS (
    SELECT date_trunc('month',event_date)::date AS month_start,fund_type,
      count(*) FILTER (WHERE movement='receipt') receipts,
      count(*) FILTER (WHERE movement='reversal') reversals,
      sum(amount) FILTER (WHERE movement='receipt') gross,
      -sum(amount) FILTER (WHERE movement='reversal') reversed,
      sum(amount) net,count(*) FILTER (WHERE review) review_count
    FROM events GROUP BY 1,2
  )
  SELECT jsonb_build_object('from',starts,'to',ends,'count',(SELECT count(*) FROM events),
    'reviewCount',(SELECT count(*) FROM events WHERE review),
    'groups',coalesce((SELECT jsonb_agg(jsonb_build_object('month',month_start,'fund',fund_type,
      'receipts',receipts,'reversals',reversals,'gross',coalesce(gross,0)::text,
      'reversed',coalesce(reversed,0)::text,'net',net::text,'reviewCount',review_count)
      ORDER BY month_start,fund_type) FROM groups),'[]'::jsonb),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('date',event_date,'fund',fund_type,
      'receipt',receipt_number,'journalId',journal_id,'number',number::text,'movement',movement,
      'amount',amount::text,'review',coalesce(review,false)) ORDER BY event_date,number)
      FROM (SELECT * FROM events ORDER BY event_date,number LIMIT 100 OFFSET page_offset) x),'[]'::jsonb))
  INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_donation_reconciliation(uuid,uuid,text,uuid,date,date,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_donation_reconciliation(uuid,uuid,text,uuid,date,date,integer) TO service_role;
COMMIT;
