-- Analytical movement of externally restricted funds, from posted journal lines.
BEGIN;
CREATE FUNCTION public.accounting_restricted_fund_activity(
  t uuid,a uuid,r text,e uuid,from_on date,to_on date,fund uuid DEFAULT NULL,skip integer DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE rows jsonb; detail jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF from_on IS NULL OR to_on IS NULL OR NOT isfinite(from_on) OR NOT isfinite(to_on)
    OR to_on<from_on OR to_on-from_on>365 OR skip IS NULL OR skip<0 OR skip>1000000 THEN
    RAISE EXCEPTION 'Rentang laporan tidak valid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002';
  END IF;
  IF fund IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_funds
    WHERE tenant_id=t AND entity_id=e AND id=fund AND restriction='external') THEN
    RAISE EXCEPTION 'Dana terikat tidak ditemukan' USING ERRCODE='P0002';
  END IF;
  WITH movements AS (
    SELECT l.fund_id, ac.kind, j.journal_date, l.debit, l.credit
    FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
      JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(l.tenant_id,l.entity_id,l.fund_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=to_on
      AND f.restriction='external' AND (fund IS NULL OR f.id=fund) AND ac.kind IN ('net_asset','income','expense')
  ), totals AS (
    SELECT fund_id,
      coalesce(sum(credit-debit) FILTER (WHERE journal_date<from_on),0) AS opening,
      coalesce(sum(credit-debit) FILTER (WHERE journal_date>=from_on AND kind='income'),0) AS income,
      coalesce(sum(debit-credit) FILTER (WHERE journal_date>=from_on AND kind='expense'),0) AS expense,
      coalesce(sum(credit-debit) FILTER (WHERE journal_date>=from_on AND kind='net_asset'),0) AS net_movement,
      sum(credit-debit) AS closing
    FROM movements GROUP BY fund_id
  )
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.code),'[]'::jsonb) INTO rows FROM (
    SELECT f.id,f.code,f.name,z.opening::text,z.income::text,z.expense::text,
      z.net_movement::text AS "netAssetMovement",z.closing::text
    FROM totals z JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(t,e,z.fund_id)
    ORDER BY f.code LIMIT 5001
  ) x;
  IF jsonb_array_length(rows)>5000 THEN RAISE EXCEPTION 'Laporan melebihi batas 5.000 dana' USING ERRCODE='55000'; END IF;
  IF fund IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x."date" DESC,x.number DESC,x.line_no),'[]'::jsonb) INTO detail FROM (
      SELECT j.id AS journal_id,j.number,j.journal_date AS "date",j.kind AS journal_kind,j.description,
        l.line_no,ac.code AS account_code,ac.name AS account_name,ac.kind AS account_kind,
        l.debit::text,l.credit::text
      FROM public.accounting_journal_lines l JOIN public.accounting_journals j
        ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
        JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND l.fund_id=fund AND j.status='posted'
        AND j.journal_date BETWEEN from_on AND to_on AND ac.kind IN ('net_asset','income','expense')
      ORDER BY j.journal_date DESC,j.number DESC,l.line_no LIMIT 101 OFFSET skip
    ) x;
  ELSE detail:='[]'::jsonb; END IF;
  RETURN jsonb_build_object('startsOn',from_on,'endsOn',to_on,'rows',rows,'detail',detail);
END $$;
REVOKE ALL ON FUNCTION public.accounting_restricted_fund_activity(uuid,uuid,text,uuid,date,date,uuid,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_restricted_fund_activity(uuid,uuid,text,uuid,date,date,uuid,integer) TO service_role;
COMMIT;
