-- Preserve the original report RPC for existing callers. Page the same
-- aggregated amounts in a deterministic order for the workspace.
BEGIN;
CREATE FUNCTION public.accounting_restricted_fund_report_page(
  t uuid,a uuid,r text,e uuid,cutoff date,skip integer
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF cutoff IS NULL OR NOT isfinite(cutoff) OR skip IS NULL OR skip<0 OR skip>2147483446 THEN
    RAISE EXCEPTION 'Tanggal atau halaman tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN (WITH expenses AS (
    SELECT l.fund_id,l.account_id,j.journal_date,l.debit-l.credit AS amount
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
      JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(l.tenant_id,l.entity_id,l.fund_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=cutoff
      AND ac.kind='expense' AND f.restriction='external'
  ), rules AS (
    SELECT * FROM public.accounting_fund_rules WHERE tenant_id=t AND entity_id=e AND approved_by IS NOT NULL AND starts_on<=cutoff
  ), mapped AS (
    SELECT x.*,q.id AS rule_id FROM expenses x LEFT JOIN rules q ON q.fund_id=x.fund_id
      AND q.account_id=x.account_id AND x.journal_date BETWEEN q.starts_on AND q.ends_on
  ), totals AS (
    SELECT q.id rule_id,q.fund_id,q.account_id,q.starts_on,q.ends_on,q.ceiling,q.evidence,
      coalesce(sum(m.amount),0) spent FROM rules q LEFT JOIN mapped m ON m.rule_id=q.id
    GROUP BY q.id,q.fund_id,q.account_id,q.starts_on,q.ends_on,q.ceiling,q.evidence
    UNION ALL
    SELECT NULL::uuid,fund_id,account_id,NULL::date,NULL::date,NULL::numeric,NULL::text,sum(amount)
      FROM mapped WHERE rule_id IS NULL GROUP BY fund_id,account_id
  ), report_rows AS (
    SELECT f.code fund_code,f.name fund_name,ac.code account_code,ac.name account_name,
      z.rule_id,z.starts_on,z.ends_on,z.ceiling::text ceiling,z.spent::text spent,
      (z.ceiling-z.spent)::text remaining,z.evidence
    FROM totals z JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(t,e,z.fund_id)
      JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(t,e,z.account_id)
  ), candidates AS (
    SELECT * FROM report_rows
    ORDER BY fund_code,account_code,starts_on NULLS LAST,rule_id NULLS LAST OFFSET skip LIMIT 201
  ), page AS (
    SELECT * FROM candidates ORDER BY fund_code,account_code,starts_on NULLS LAST,rule_id NULLS LAST LIMIT 200
  )
  SELECT jsonb_build_object('cutoff',cutoff,
    'revision',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E'\n'
      ORDER BY fund_code,account_code,starts_on NULLS LAST,rule_id NULLS LAST),'')) FROM report_rows x),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY fund_code,account_code,starts_on NULLS LAST,rule_id NULLS LAST)
      FROM page p),'[]'::jsonb),
    'nextOffset',CASE WHEN (SELECT count(*) FROM candidates)>200 THEN skip+200 ELSE NULL END));
END $$;
REVOKE ALL ON FUNCTION public.accounting_restricted_fund_report_page(uuid,uuid,text,uuid,date,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_restricted_fund_report_page(uuid,uuid,text,uuid,date,integer) TO service_role;
COMMIT;
