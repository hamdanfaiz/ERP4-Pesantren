-- Explicit disclosure of approved restricted-to-unrestricted transfers.
-- This register annotates posted journals; it never creates or changes a journal.
BEGIN;
CREATE TABLE public.accounting_restricted_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  journal_id uuid NOT NULL, evidence text NOT NULL CHECK(length(btrim(evidence)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','discarded')),
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid, reviewed_at timestamptz,
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,reviewed_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK ((status='draft' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
    (status IN ('approved','discarded') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND reviewed_by<>created_by))
);
CREATE UNIQUE INDEX accounting_restricted_release_active_idx ON public.accounting_restricted_releases
  (tenant_id,entity_id,journal_id) WHERE status<>'discarded';
ALTER TABLE public.accounting_restricted_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_restricted_releases FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_restricted_releases FROM PUBLIC,anon,authenticated,service_role;

-- Only a two-line, posted net-asset transfer with explicit fund dimensions is eligible.
CREATE FUNCTION public.accounting_release_source(t uuid,e uuid,jid uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object('journal_id',j.id,'number',j.number,'date',j.journal_date,
    'from_fund',f.name,'to_fund',g.name,'amount',d.debit::text)
  FROM public.accounting_journals j
  JOIN public.accounting_journal_lines d ON (d.tenant_id,d.entity_id,d.journal_id)=(t,e,j.id) AND d.debit>0
  JOIN public.accounting_journal_lines c ON (c.tenant_id,c.entity_id,c.journal_id)=(t,e,j.id) AND c.credit=d.debit
  JOIN public.accounting_accounts da ON (da.tenant_id,da.entity_id,da.id)=(t,e,d.account_id) AND da.kind='net_asset'
  JOIN public.accounting_accounts ca ON (ca.tenant_id,ca.entity_id,ca.id)=(t,e,c.account_id) AND ca.kind='net_asset'
  JOIN public.accounting_funds f ON (f.tenant_id,f.entity_id,f.id)=(t,e,d.fund_id) AND f.restriction='external'
  JOIN public.accounting_funds g ON (g.tenant_id,g.entity_id,g.id)=(t,e,c.fund_id) AND g.restriction='unrestricted'
  WHERE (j.tenant_id,j.entity_id,j.id)=(t,e,jid) AND j.status='posted' AND j.kind IN ('general','adjustment')
    AND (SELECT count(*) FROM public.accounting_journal_lines l WHERE (l.tenant_id,l.entity_id,l.journal_id)=(t,e,j.id))=2
$$;
CREATE FUNCTION public.accounting_release_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; jid uuid; rid uuid; prior public.accounting_requests%ROWTYPE; result jsonb; item public.accounting_restricted_releases%ROWTYPE;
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
    IF public.accounting_release_source(t,e,jid) IS NULL OR EXISTS (
      SELECT 1 FROM public.accounting_journals WHERE (tenant_id,entity_id,reversal_of)=(t,e,jid) AND status='posted'
    ) THEN RAISE EXCEPTION 'Jurnal reklasifikasi tidak memenuhi syarat' USING ERRCODE='55000'; END IF;
    INSERT INTO public.accounting_restricted_releases(tenant_id,entity_id,journal_id,evidence,created_by)
      VALUES(t,e,jid,btrim(p->>'evidence'),a) RETURNING id INTO rid;
  ELSIF p->>'action' IN ('approve','discard') THEN
    SELECT * INTO item FROM public.accounting_restricted_releases WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR item.status<>'draft' OR item.created_by=a THEN
      RAISE EXCEPTION 'Diperlukan pemeriksa lain untuk rancangan aktif' USING ERRCODE='55000'; END IF;
    IF p->>'action'='approve' AND (public.accounting_release_source(t,e,item.journal_id) IS NULL OR EXISTS (
      SELECT 1 FROM public.accounting_journals WHERE (tenant_id,entity_id,reversal_of)=(t,e,item.journal_id) AND status='posted'
    )) THEN RAISE EXCEPTION 'Jurnal telah berubah atau dibalik' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_restricted_releases SET status=CASE WHEN p->>'action'='approve' THEN 'approved' ELSE 'discarded' END,
      reviewed_by=a,reviewed_at=now() WHERE id=item.id RETURNING id INTO rid;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',rid);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_release_report(t uuid,a uuid,r text,e uuid,from_on date,to_on date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE entries jsonb; candidates jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF from_on IS NULL OR to_on IS NULL OR NOT isfinite(from_on) OR NOT isfinite(to_on)
    OR to_on<from_on OR to_on-from_on>365 THEN RAISE EXCEPTION 'Rentang laporan tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'date',x->>'number'),'[]'::jsonb) INTO entries FROM (
    SELECT public.accounting_release_source(t,e,q.journal_id)||jsonb_build_object('id',q.id,'status',q.status,
      'evidence',q.evidence,'created_by',q.created_by,'reviewed_by',q.reviewed_by,
      'reversal_date',rev.journal_date) x
    FROM public.accounting_restricted_releases q JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(t,e,q.journal_id)
    LEFT JOIN public.accounting_journals rev ON (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted'
    WHERE q.tenant_id=t AND q.entity_id=e AND q.status<>'discarded'
      AND (j.journal_date BETWEEN from_on AND to_on OR rev.journal_date BETWEEN from_on AND to_on OR q.status='draft')
    LIMIT 5001
  ) s;
  IF jsonb_array_length(entries)>5000 THEN RAISE EXCEPTION 'Laporan melampaui batas' USING ERRCODE='55000'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'date',x->>'number'),'[]'::jsonb) INTO candidates FROM (
    SELECT x FROM (SELECT public.accounting_release_source(t,e,j.id) x FROM public.accounting_journals j
    WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted' AND j.kind IN ('general','adjustment')
      AND j.journal_date BETWEEN from_on AND to_on
      AND NOT EXISTS (SELECT 1 FROM public.accounting_restricted_releases q WHERE (q.tenant_id,q.entity_id,q.journal_id)=(t,e,j.id) AND q.status<>'discarded')
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE (rev.tenant_id,rev.entity_id,rev.reversal_of)=(t,e,j.id) AND rev.status='posted')
    ) eligible WHERE x IS NOT NULL LIMIT 5001
  ) s;
  IF jsonb_array_length(candidates)>5000 THEN RAISE EXCEPTION 'Kandidat melampaui batas' USING ERRCODE='55000'; END IF;
  RETURN jsonb_build_object('entries',entries,'candidates',candidates,'from',from_on,'to',to_on);
END $$;
REVOKE ALL ON FUNCTION public.accounting_release_source(uuid,uuid,uuid),
  public.accounting_release_mutate(uuid,uuid,text,uuid,jsonb), public.accounting_release_report(uuid,uuid,text,uuid,date,date)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_release_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_release_report(uuid,uuid,text,uuid,date,date) TO service_role;
COMMIT;
