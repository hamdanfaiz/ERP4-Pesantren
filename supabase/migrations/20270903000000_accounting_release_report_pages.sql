-- Page disclosure entries and available allocations independently. The revision
-- covers both collections so an export cannot mix different source states.
BEGIN;
CREATE FUNCTION public.accounting_release_report_page(
  t uuid,a uuid,r text,e uuid,from_on date,to_on date,skip integer
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF from_on IS NULL OR to_on IS NULL OR NOT isfinite(from_on) OR NOT isfinite(to_on)
    OR to_on<from_on OR to_on-from_on>365 OR skip IS NULL OR skip<0 OR skip>1000000 OR skip%200<>0 THEN
    RAISE EXCEPTION 'Periode atau posisi pengungkapan tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN (WITH entries AS (
    SELECT q.id,public.accounting_release_line_source(t,e,q.journal_id,q.debit_line_no,q.credit_line_no,q.amount)
      ||jsonb_build_object('id',q.id,'status',q.status,'evidence',q.evidence,'created_by',q.created_by,
        'reviewed_by',q.reviewed_by,'reversal_date',rev.journal_date) AS x
    FROM public.accounting_restricted_releases q JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(t,e,q.journal_id)
    LEFT JOIN public.accounting_journals rev ON (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted'
    WHERE q.tenant_id=t AND q.entity_id=e AND q.status<>'discarded'
      AND (j.journal_date BETWEEN from_on AND to_on OR rev.journal_date BETWEEN from_on AND to_on OR q.status='draft')
  ), used_d AS (
    SELECT journal_id,debit_line_no,sum(amount) AS amount FROM public.accounting_restricted_releases
    WHERE tenant_id=t AND entity_id=e AND status<>'discarded' GROUP BY journal_id,debit_line_no
  ), used_c AS (
    SELECT journal_id,credit_line_no,sum(amount) AS amount FROM public.accounting_restricted_releases
    WHERE tenant_id=t AND entity_id=e AND status<>'discarded' GROUP BY journal_id,credit_line_no
  ), pairs AS (
    SELECT j.id,d.line_no AS dno,c.line_no AS cno,
      least(d.debit-coalesce(ud.amount,0),c.credit-coalesce(uc.amount,0)) AS available
    FROM public.accounting_journals j
    JOIN public.accounting_journal_lines d ON (d.tenant_id,d.entity_id,d.journal_id)=(t,e,j.id) AND d.debit>0
    JOIN public.accounting_journal_lines c ON (c.tenant_id,c.entity_id,c.journal_id)=(t,e,j.id) AND c.credit>0
    JOIN public.accounting_accounts da ON (da.tenant_id,da.entity_id,da.id)=(t,e,d.account_id) AND da.kind='net_asset'
    JOIN public.accounting_accounts ca ON (ca.tenant_id,ca.entity_id,ca.id)=(t,e,c.account_id) AND ca.kind='net_asset'
    JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(t,e,d.fund_id) AND f.restriction='external'
    JOIN public.accounting_funds g ON (g.tenant_id,g.entity_id,g.id)=(t,e,c.fund_id) AND g.restriction='unrestricted'
    LEFT JOIN used_d ud ON (ud.journal_id,ud.debit_line_no)=(j.id,d.line_no)
    LEFT JOIN used_c uc ON (uc.journal_id,uc.credit_line_no)=(j.id,c.line_no)
    WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted' AND j.kind IN ('general','adjustment')
      AND j.journal_date BETWEEN from_on AND to_on AND NOT EXISTS (
        SELECT 1 FROM public.accounting_journals rev WHERE (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted')
  ), allocations AS (
    SELECT id,dno,cno,public.accounting_release_line_source(t,e,id,dno,cno,available) AS x FROM pairs WHERE available>0
  ), entry_page AS (
    SELECT x,id FROM entries ORDER BY x->>'date',x->>'number',id OFFSET skip LIMIT 200
  ), allocation_page AS (
    SELECT x,id,dno,cno FROM allocations ORDER BY x->>'date',x->>'number',id,dno,cno OFFSET skip LIMIT 200
  ), revision_inputs AS (
    SELECT jsonb_build_array('entry',id,x)::text AS value FROM entries
    UNION ALL SELECT jsonb_build_array('allocation',id,dno,cno,x)::text FROM allocations
  ), counts AS (SELECT (SELECT count(*) FROM entries) AS entries_count,(SELECT count(*) FROM allocations) AS allocations_count)
  SELECT jsonb_build_object('from',from_on,'to',to_on,
    'revision',(SELECT md5(coalesce(string_agg(value,E'\n' ORDER BY value),'')) FROM revision_inputs),
    'entriesCount',entries_count,'allocationsCount',allocations_count,
    'entries',coalesce((SELECT jsonb_agg(x ORDER BY x->>'date',x->>'number',id) FROM entry_page),'[]'::jsonb),
    'allocation_candidates',coalesce((SELECT jsonb_agg(x ORDER BY x->>'date',x->>'number',id,dno,cno) FROM allocation_page),'[]'::jsonb),
    'nextOffset',CASE WHEN greatest(entries_count,allocations_count)>skip+200 THEN skip+200 ELSE NULL END)
  FROM counts);
END $$;
REVOKE ALL ON FUNCTION public.accounting_release_report_page(uuid,uuid,text,uuid,date,date,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_release_report_page(uuid,uuid,text,uuid,date,date,integer) TO service_role;
COMMIT;
