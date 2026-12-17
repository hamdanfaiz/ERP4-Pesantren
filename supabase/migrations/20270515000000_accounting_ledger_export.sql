-- Complete, paginated account ledger with a stable revision for report exports.
BEGIN;
CREATE FUNCTION public.accounting_ledger_report(t uuid,a uuid,r text,e uuid,acct uuid,per uuid,off integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE starts date; ends date; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF off IS NULL OR off<0 OR off>2147483547 OR NOT EXISTS
    (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=acct) THEN
    RAISE EXCEPTION 'Akun atau halaman tidak valid' USING ERRCODE='22023'; END IF;
  IF per IS NOT NULL THEN
    SELECT starts_on,ends_on INTO starts,ends FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND id=per;
    IF NOT FOUND THEN RAISE EXCEPTION 'Periode tidak valid' USING ERRCODE='22023'; END IF;
  END IF;
  WITH lines AS (
    SELECT j.id journal_id,j.journal_date,j.number,j.description,l.line_no,l.debit,l.credit
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=acct AND j.status='posted'
      AND (ends IS NULL OR j.journal_date<=ends)
  ), opening AS (
    SELECT coalesce(sum(debit-credit),0) balance FROM lines WHERE starts IS NOT NULL AND journal_date<starts
  ), movements AS (
    SELECT x.*,(SELECT balance FROM opening)+sum(debit-credit) OVER
      (ORDER BY journal_date,number,line_no ROWS UNBOUNDED PRECEDING) balance
    FROM lines x WHERE starts IS NULL OR journal_date>=starts
  ), page AS (
    SELECT * FROM movements ORDER BY journal_date,number,line_no LIMIT 100 OFFSET off
  )
  SELECT jsonb_build_object('count',(SELECT count(*) FROM movements),
    'opening',(SELECT balance::text FROM opening),
    'closing',((SELECT balance FROM opening)+coalesce((SELECT sum(debit-credit) FROM movements),0))::text,
    'revision',(SELECT md5(coalesce(string_agg(to_jsonb(x)::text,'|' ORDER BY journal_date,number,line_no),'')) FROM lines x),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(p)||jsonb_build_object('number',number::text,'debit',debit::text,
      'credit',credit::text,'balance',balance::text) ORDER BY journal_date,number,line_no) FROM page p),'[]'::jsonb))
  INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_ledger_report(uuid,uuid,text,uuid,uuid,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_ledger_report(uuid,uuid,text,uuid,uuid,uuid,integer) TO service_role;
COMMIT;
