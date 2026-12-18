-- Internal tax roll-forward using effective journal dates. Approved corrections
-- are shown on the date of their posted reversal.
BEGIN;
CREATE FUNCTION public.accounting_tax_reconciliation(t uuid,a uuid,r text,e uuid,starts date,ends date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF starts IS NULL OR ends IS NULL OR starts>ends OR ends-starts>365 OR
    NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Periode atau badan hukum tidak valid' USING ERRCODE='22023';
  END IF;
  WITH entries AS (
    SELECT z.*,q.tax_type,q.direction FROM public.accounting_tax_entries z
    JOIN public.accounting_tax_rules q ON (q.tenant_id,q.entity_id,q.id)=(z.tenant_id,z.entity_id,z.rule_id)
    WHERE z.tenant_id=t AND z.entity_id=e AND z.approved_at IS NOT NULL AND z.tax_date<=ends
  ), events AS (
    SELECT tax_type,direction,tax_date d,tax_amount added,0::numeric settled,0::numeric corrected FROM entries
    UNION ALL
    SELECT z.tax_type,z.direction,j.journal_date,0,s.amount,0 FROM entries z
    JOIN public.accounting_tax_settlements s ON (s.tenant_id,s.entity_id,s.entry_id)=(t,e,z.id)
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(t,e,s.journal_id)
    WHERE j.status='posted' AND j.journal_date<=ends
    UNION ALL
    SELECT z.tax_type,z.direction,j.journal_date,0,0,z.tax_amount FROM entries z
    JOIN public.accounting_tax_voids v ON (v.tenant_id,v.entity_id,v.entry_id)=(t,e,z.id)
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(t,e,v.journal_id)
    WHERE v.approved_at IS NOT NULL AND v.canceled_at IS NULL AND j.status='posted' AND j.journal_date<=ends
  ), groups AS (
    SELECT DISTINCT tax_type,direction FROM events
  ), months AS (
    SELECT d::date AS month_start FROM generate_series(date_trunc('month',starts::timestamp),
      date_trunc('month',ends::timestamp),interval '1 month') d
  ), opening AS (
    SELECT tax_type,direction,sum(added-settled-corrected) balance FROM events WHERE d<starts GROUP BY 1,2
  ), movement AS (
    SELECT tax_type,direction,date_trunc('month',d::timestamp)::date AS month_start,
      sum(added) added,sum(settled) settled,sum(corrected) corrected FROM events WHERE d>=starts GROUP BY 1,2,3
  ), series AS (
    SELECT g.tax_type,g.direction,m.month_start,coalesce(o.balance,0) initial,
      coalesce(v.added,0) added,coalesce(v.settled,0) settled,coalesce(v.corrected,0) corrected
    FROM groups g CROSS JOIN months m LEFT JOIN opening o USING(tax_type,direction)
    LEFT JOIN movement v ON (v.tax_type,v.direction,v.month_start)=(g.tax_type,g.direction,m.month_start)
  ), balances AS (
    SELECT *,initial+coalesce(sum(added-settled-corrected) OVER
      (PARTITION BY tax_type,direction ORDER BY month_start ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) opening
    FROM series
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('month',month_start,'tax_type',tax_type,'direction',direction,
    'opening',opening::text,'added',added::text,'settled',settled::text,'corrected',corrected::text,
    'closing',(opening+added-settled-corrected)::text) ORDER BY month_start,tax_type,direction),'[]'::jsonb)
  INTO result FROM balances WHERE opening<>0 OR added<>0 OR settled<>0 OR corrected<>0;
  RETURN jsonb_build_object('rows',result);
END $$;
REVOKE ALL ON FUNCTION public.accounting_tax_reconciliation(uuid,uuid,text,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_tax_reconciliation(uuid,uuid,text,uuid,date,date) TO service_role;
COMMIT;
