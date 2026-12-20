-- Reconcile the fixed asset register with its mapped general ledger accounts.
BEGIN;
CREATE FUNCTION public.accounting_fixed_asset_reconciliation(t uuid,a uuid,r text,e uuid,cutoff date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE report jsonb; rows jsonb;
BEGIN
  IF cutoff IS NULL OR NOT isfinite(cutoff) OR cutoff<date '1900-01-01' THEN
    RAISE EXCEPTION 'Tanggal laporan tidak valid' USING ERRCODE='22023'; END IF;
  report:=public.accounting_fixed_asset_rollforward(t,a,r,e,date_trunc('year',cutoff)::date,cutoff);
  WITH register AS (
    SELECT f.asset_account_id,f.accumulated_account_id,x."closingCost"::numeric AS cost,
      x."closingAccum"::numeric AS accum
    FROM jsonb_to_recordset(report->'rows') AS x(id uuid,"closingCost" text,"closingAccum" text)
    JOIN public.accounting_fixed_assets f ON (f.tenant_id,f.entity_id,f.id)=(t,e,x.id)
  ), balances AS (
    SELECT account_id,sum(amount) AS balance FROM (
      SELECT asset_account_id AS account_id,cost AS amount FROM register
      UNION ALL SELECT accumulated_account_id,-accum FROM register
    ) b GROUP BY account_id
  ), ledger AS (
    SELECT l.account_id,sum(l.debit-l.credit) AS balance FROM public.accounting_journal_lines l
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN balances b ON b.account_id=l.account_id
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=cutoff
    GROUP BY l.account_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',ac.id,'code',ac.code,'name',ac.name,
    'registerBalance',b.balance::text,'ledgerBalance',coalesce(l.balance,0)::text,
    'difference',(coalesce(l.balance,0)-b.balance)::text) ORDER BY ac.code,ac.id),'[]'::jsonb)
  INTO rows FROM balances b JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(t,e,b.account_id)
    LEFT JOIN ledger l ON l.account_id=b.account_id;
  RETURN jsonb_build_object('cutoff',cutoff,'rows',rows);
END $$;
REVOKE ALL ON FUNCTION public.accounting_fixed_asset_reconciliation(uuid,uuid,text,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_fixed_asset_reconciliation(uuid,uuid,text,uuid,date) TO service_role;
COMMIT;
