-- Extend the disclosure register to explicitly allocated lines in compound journals.
BEGIN;
ALTER TABLE public.accounting_restricted_releases
  ADD COLUMN debit_line_no integer, ADD COLUMN credit_line_no integer, ADD COLUMN amount numeric(20,0);
-- Existing disclosures were limited to exactly two lines by accounting_release_source.
UPDATE public.accounting_restricted_releases q SET
  debit_line_no=d.line_no,credit_line_no=c.line_no,amount=d.debit
FROM public.accounting_journal_lines d, public.accounting_journal_lines c
WHERE (d.tenant_id,d.entity_id,d.journal_id)=(q.tenant_id,q.entity_id,q.journal_id) AND d.debit>0
  AND (c.tenant_id,c.entity_id,c.journal_id)=(q.tenant_id,q.entity_id,q.journal_id) AND c.credit=d.debit;
ALTER TABLE public.accounting_restricted_releases
  ALTER COLUMN debit_line_no SET NOT NULL, ALTER COLUMN credit_line_no SET NOT NULL, ALTER COLUMN amount SET NOT NULL,
  ADD CHECK (amount>0 AND debit_line_no<>credit_line_no),
  ADD FOREIGN KEY (tenant_id,entity_id,journal_id,debit_line_no)
    REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  ADD FOREIGN KEY (tenant_id,entity_id,journal_id,credit_line_no)
    REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no);
DROP INDEX public.accounting_restricted_release_active_idx;
CREATE INDEX accounting_release_allocations_idx ON public.accounting_restricted_releases
  (tenant_id,entity_id,journal_id,debit_line_no,credit_line_no) WHERE status<>'discarded';

CREATE FUNCTION public.accounting_release_line_source(t uuid,e uuid,jid uuid,dno integer,cno integer,amt numeric) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object('journal_id',j.id,'number',j.number,'date',j.journal_date,
    'from_fund',f.name,'to_fund',g.name,'amount',amt::text,'debit_line_no',d.line_no,'credit_line_no',c.line_no)
  FROM public.accounting_journals j
  JOIN public.accounting_journal_lines d ON (d.tenant_id,d.entity_id,d.journal_id,d.line_no)=(t,e,j.id,dno)
  JOIN public.accounting_journal_lines c ON (c.tenant_id,c.entity_id,c.journal_id,c.line_no)=(t,e,j.id,cno)
  JOIN public.accounting_accounts da ON (da.tenant_id,da.entity_id,da.id)=(t,e,d.account_id) AND da.kind='net_asset'
  JOIN public.accounting_accounts ca ON (ca.tenant_id,ca.entity_id,ca.id)=(t,e,c.account_id) AND ca.kind='net_asset'
  JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(t,e,d.fund_id) AND f.restriction='external'
  JOIN public.accounting_funds g ON (g.tenant_id,g.entity_id,g.id)=(t,e,c.fund_id) AND g.restriction='unrestricted'
  WHERE (j.tenant_id,j.entity_id,j.id)=(t,e,jid) AND j.status='posted' AND j.kind IN ('general','adjustment')
    AND amt>0 AND amt=trunc(amt) AND d.debit>=amt AND c.credit>=amt
$$;
CREATE OR REPLACE FUNCTION public.accounting_release_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; jid uuid; rid uuid; dno integer; cno integer; amt numeric; maxd numeric; maxc numeric;
  usedd numeric; usedc numeric; prior public.accounting_requests%ROWTYPE; result jsonb; item public.accounting_restricted_releases%ROWTYPE;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  e:=(p->>'entityId')::uuid;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF p->>'action'='create' THEN
    jid:=(p->>'journalId')::uuid;
    IF p ? 'debitLine' OR p ? 'creditLine' OR p ? 'amount' THEN
      IF coalesce(p->>'debitLine','') !~ '^[0-9]{1,6}$' OR coalesce(p->>'creditLine','') !~ '^[0-9]{1,6}$'
        OR coalesce(p->>'amount','') !~ '^[0-9]{1,20}$' THEN RAISE EXCEPTION 'Alokasi tidak valid' USING ERRCODE='22023'; END IF;
      dno:=(p->>'debitLine')::integer; cno:=(p->>'creditLine')::integer; amt:=(p->>'amount')::numeric;
    ELSE
      -- Compatibility for the earlier two-line workflow.
      IF public.accounting_release_source(t,e,jid) IS NULL THEN RAISE EXCEPTION 'Jurnal tidak memenuhi syarat' USING ERRCODE='55000'; END IF;
      SELECT line_no,debit INTO dno,amt FROM public.accounting_journal_lines WHERE (tenant_id,entity_id,journal_id)=(t,e,jid) AND debit>0;
      SELECT line_no INTO cno FROM public.accounting_journal_lines WHERE (tenant_id,entity_id,journal_id)=(t,e,jid) AND credit>0;
    END IF;
    IF public.accounting_release_line_source(t,e,jid,dno,cno,amt) IS NULL OR EXISTS (
      SELECT 1 FROM public.accounting_journals WHERE (tenant_id,entity_id,reversal_of)=(t,e,jid) AND status='posted'
    ) THEN RAISE EXCEPTION 'Jurnal reklasifikasi tidak memenuhi syarat' USING ERRCODE='55000'; END IF;
    SELECT debit INTO maxd FROM public.accounting_journal_lines WHERE (tenant_id,entity_id,journal_id,line_no)=(t,e,jid,dno);
    SELECT credit INTO maxc FROM public.accounting_journal_lines WHERE (tenant_id,entity_id,journal_id,line_no)=(t,e,jid,cno);
    SELECT coalesce(sum(amount) FILTER (WHERE debit_line_no=dno),0),coalesce(sum(amount) FILTER (WHERE credit_line_no=cno),0)
      INTO usedd,usedc FROM public.accounting_restricted_releases WHERE (tenant_id,entity_id,journal_id)=(t,e,jid) AND status<>'discarded';
    IF usedd+amt>maxd OR usedc+amt>maxc THEN RAISE EXCEPTION 'Nominal alokasi melampaui baris jurnal' USING ERRCODE='55000'; END IF;
    INSERT INTO public.accounting_restricted_releases(tenant_id,entity_id,journal_id,debit_line_no,credit_line_no,amount,evidence,created_by)
      VALUES(t,e,jid,dno,cno,amt,btrim(p->>'evidence'),a) RETURNING id INTO rid;
  ELSIF p->>'action' IN ('approve','discard') THEN
    SELECT * INTO item FROM public.accounting_restricted_releases WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR item.status<>'draft' OR item.created_by=a THEN
      RAISE EXCEPTION 'Diperlukan pemeriksa lain untuk rancangan aktif' USING ERRCODE='55000'; END IF;
    IF p->>'action'='approve' AND (public.accounting_release_line_source(t,e,item.journal_id,item.debit_line_no,item.credit_line_no,item.amount) IS NULL OR EXISTS (
      SELECT 1 FROM public.accounting_journals WHERE (tenant_id,entity_id,reversal_of)=(t,e,item.journal_id) AND status='posted'
    )) THEN RAISE EXCEPTION 'Jurnal telah berubah atau dibalik' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_restricted_releases SET status=CASE WHEN p->>'action'='approve' THEN 'approved' ELSE 'discarded' END,
      reviewed_by=a,reviewed_at=now() WHERE id=item.id RETURNING id INTO rid;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',rid);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.accounting_release_report(t uuid,a uuid,r text,e uuid,from_on date,to_on date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE entries jsonb; candidates jsonb; allocations jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF from_on IS NULL OR to_on IS NULL OR NOT isfinite(from_on) OR NOT isfinite(to_on)
    OR to_on<from_on OR to_on-from_on>365 THEN RAISE EXCEPTION 'Rentang laporan tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'date',x->>'number'),'[]'::jsonb) INTO entries FROM (
    SELECT public.accounting_release_line_source(t,e,q.journal_id,q.debit_line_no,q.credit_line_no,q.amount)
      ||jsonb_build_object('id',q.id,'status',q.status,'evidence',q.evidence,'created_by',q.created_by,
        'reviewed_by',q.reviewed_by,'reversal_date',rev.journal_date) x
    FROM public.accounting_restricted_releases q JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(t,e,q.journal_id)
    LEFT JOIN public.accounting_journals rev ON (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted'
    WHERE q.tenant_id=t AND q.entity_id=e AND q.status<>'discarded'
      AND (j.journal_date BETWEEN from_on AND to_on OR rev.journal_date BETWEEN from_on AND to_on OR q.status='draft')
    LIMIT 5001
  ) s;
  IF jsonb_array_length(entries)>5000 THEN RAISE EXCEPTION 'Laporan melampaui batas' USING ERRCODE='55000'; END IF;
  -- Available amounts account for both pending and approved allocations on each source line.
  WITH used AS (
    SELECT journal_id,debit_line_no,credit_line_no,amount FROM public.accounting_restricted_releases
      WHERE tenant_id=t AND entity_id=e AND status<>'discarded'
  ), pairs AS (
    SELECT j.id,d.line_no dno,c.line_no cno,
      least(d.debit-coalesce((SELECT sum(amount) FROM used u WHERE u.journal_id=j.id AND u.debit_line_no=d.line_no),0),
        c.credit-coalesce((SELECT sum(amount) FROM used u WHERE u.journal_id=j.id AND u.credit_line_no=c.line_no),0)) available
    FROM public.accounting_journals j
    JOIN public.accounting_journal_lines d ON (d.tenant_id,d.entity_id,d.journal_id)=(t,e,j.id) AND d.debit>0
    JOIN public.accounting_journal_lines c ON (c.tenant_id,c.entity_id,c.journal_id)=(t,e,j.id) AND c.credit>0
    JOIN public.accounting_accounts da ON (da.tenant_id,da.entity_id,da.id)=(t,e,d.account_id) AND da.kind='net_asset'
    JOIN public.accounting_accounts ca ON (ca.tenant_id,ca.entity_id,ca.id)=(t,e,c.account_id) AND ca.kind='net_asset'
    JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(t,e,d.fund_id) AND f.restriction='external'
    JOIN public.accounting_funds g ON (g.tenant_id,g.entity_id,g.id)=(t,e,c.fund_id) AND g.restriction='unrestricted'
    WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted' AND j.kind IN ('general','adjustment')
      AND j.journal_date BETWEEN from_on AND to_on AND NOT EXISTS (
        SELECT 1 FROM public.accounting_journals rev WHERE (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted')
  ), available AS (
    SELECT public.accounting_release_line_source(t,e,id,dno,cno,available) x FROM pairs WHERE available>0 LIMIT 5001
  )
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'date',x->>'number'),'[]'::jsonb) INTO allocations FROM available;
  IF jsonb_array_length(allocations)>5000 THEN RAISE EXCEPTION 'Kandidat melampaui batas' USING ERRCODE='55000'; END IF;
  -- Preserve the earlier two-line response for clients during deployment.
  SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO candidates FROM (
    SELECT public.accounting_release_source(t,e,j.id) x FROM public.accounting_journals j
    WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted' AND j.journal_date BETWEEN from_on AND to_on
      AND NOT EXISTS (SELECT 1 FROM public.accounting_restricted_releases q WHERE (q.tenant_id,q.entity_id,q.journal_id)=(t,e,j.id) AND q.status<>'discarded')
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted')
  ) s WHERE x IS NOT NULL;
  RETURN jsonb_build_object('entries',entries,'candidates',candidates,'allocation_candidates',allocations,'from',from_on,'to',to_on);
END $$;
REVOKE ALL ON FUNCTION public.accounting_release_line_source(uuid,uuid,uuid,integer,integer,numeric)
  FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
