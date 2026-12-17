-- Tax register reconciles approved tax records to existing posted journal lines.
-- Rates and legal treatment are reviewed per entity; no statutory rate is assumed.
BEGIN;
CREATE TABLE public.accounting_tax_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  tax_type text NOT NULL CHECK(tax_type IN ('pph21','pph23','pph_final','pph_other','ppn_input','ppn_output','other')),
  direction text NOT NULL CHECK(direction IN ('payable','receivable')),
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 3 AND 160),
  legal_basis text NOT NULL CHECK(length(btrim(legal_basis)) BETWEEN 3 AND 2000),
  starts_on date NOT NULL, ends_on date, created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  UNIQUE(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK(ends_on IS NULL OR ends_on>=starts_on),
  CHECK(tax_type<>'ppn_input' OR direction='receivable'), CHECK(tax_type<>'ppn_output' OR direction='payable'),
  CHECK((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.accounting_tax_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  rule_id uuid NOT NULL, journal_id uuid NOT NULL, line_no integer NOT NULL, tax_date date NOT NULL,
  base_amount numeric(20,0) NOT NULL CHECK(base_amount>=0), tax_amount numeric(20,0) NOT NULL CHECK(tax_amount>0),
  evidence text NOT NULL CHECK(length(btrim(evidence)) BETWEEN 3 AND 1000),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  UNIQUE(tenant_id,entity_id,id), UNIQUE(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY(tenant_id,entity_id,rule_id) REFERENCES public.accounting_tax_rules(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,journal_id,line_no) REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK((approved_by IS NULL AND approved_at IS NULL) OR
    (approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.accounting_tax_settlements (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, entry_id uuid NOT NULL, journal_id uuid NOT NULL, line_no integer NOT NULL,
  amount numeric(20,0) NOT NULL CHECK(amount>0), evidence text NOT NULL CHECK(length(btrim(evidence)) BETWEEN 3 AND 1000),
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY(tenant_id,entity_id,entry_id) REFERENCES public.accounting_tax_entries(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,journal_id,line_no) REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id)
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_tax_rules','accounting_tax_entries','accounting_tax_settlements'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;

CREATE FUNCTION public.accounting_tax_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; obj uuid; rule public.accounting_tax_rules%ROWTYPE; entry public.accounting_tax_entries%ROWTYPE;
  ln public.accounting_journal_lines%ROWTYPE; orig public.accounting_journal_lines%ROWTYPE; d date; n numeric;
  prior public.accounting_requests%ROWTYPE; result jsonb; act text:=p->>'action';
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  e := nullif(p->>'entityId','')::uuid;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF act='create_rule' THEN
    INSERT INTO public.accounting_tax_rules(tenant_id,entity_id,tax_type,direction,name,legal_basis,starts_on,ends_on,created_by)
    VALUES(t,e,p->>'taxType',p->>'direction',btrim(p->>'name'),btrim(p->>'legalBasis'),
      (p->>'startsOn')::date,nullif(p->>'endsOn','')::date,a) RETURNING id INTO obj;
  ELSIF act='approve_rule' THEN
    UPDATE public.accounting_tax_rules SET approved_by=a,approved_at=now()
      WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid AND approved_by IS NULL AND created_by<>a RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Kebijakan memerlukan penyetuju lain' USING ERRCODE='55000'; END IF;
  ELSIF act='create_entry' THEN
    d := (p->>'date')::date;
    SELECT * INTO rule FROM public.accounting_tax_rules WHERE tenant_id=t AND entity_id=e AND id=(p->>'ruleId')::uuid
      AND approved_by IS NOT NULL AND starts_on<=d AND (ends_on IS NULL OR ends_on>=d);
    IF NOT FOUND THEN RAISE EXCEPTION 'Kebijakan pajak belum berlaku' USING ERRCODE='23514'; END IF;
    SELECT l.* INTO ln FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND l.journal_id=(p->>'journalId')::uuid
        AND l.line_no=(p->>'lineNo')::integer AND j.status='posted' AND j.journal_date<=d;
    IF NOT FOUND OR (rule.direction='payable' AND ln.credit<=0) OR (rule.direction='receivable' AND ln.debit<=0) THEN
      RAISE EXCEPTION 'Baris pajak terposting tidak sesuai' USING ERRCODE='23514'; END IF;
    IF coalesce(p->>'baseAmount','') !~ '^[0-9]{1,20}$' OR coalesce(p->>'taxAmount','') !~ '^[0-9]{1,20}$' THEN
      RAISE EXCEPTION 'Nominal pajak tidak valid' USING ERRCODE='22023'; END IF;
    n := (p->>'taxAmount')::numeric;
    IF n IS DISTINCT FROM (CASE WHEN rule.direction='payable' THEN ln.credit ELSE ln.debit END) THEN
      RAISE EXCEPTION 'Nominal harus sama dengan baris akun pajak' USING ERRCODE='23514'; END IF;
    INSERT INTO public.accounting_tax_entries(tenant_id,entity_id,rule_id,journal_id,line_no,tax_date,base_amount,tax_amount,evidence,created_by)
      VALUES(t,e,rule.id,ln.journal_id,ln.line_no,d,(p->>'baseAmount')::numeric,n,btrim(p->>'evidence'),a) RETURNING id INTO obj;
  ELSIF act='approve_entry' THEN
    UPDATE public.accounting_tax_entries SET approved_by=a,approved_at=now() WHERE tenant_id=t AND entity_id=e
      AND id=(p->>'id')::uuid AND approved_by IS NULL AND created_by<>a RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Catatan memerlukan penyetuju lain' USING ERRCODE='55000'; END IF;
  ELSIF act='settle' THEN
    SELECT * INTO entry FROM public.accounting_tax_entries WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid
      AND approved_by IS NOT NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Catatan pajak belum disetujui' USING ERRCODE='55000'; END IF;
    SELECT * INTO rule FROM public.accounting_tax_rules WHERE tenant_id=t AND entity_id=e AND id=entry.rule_id;
    SELECT * INTO orig FROM public.accounting_journal_lines WHERE tenant_id=t AND entity_id=e
      AND journal_id=entry.journal_id AND line_no=entry.line_no;
    SELECT l.* INTO ln FROM public.accounting_journal_lines l JOIN public.accounting_journals j
      ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND l.journal_id=(p->>'journalId')::uuid
        AND l.line_no=(p->>'lineNo')::integer AND j.status='posted' AND j.journal_date>=entry.tax_date;
    IF NOT FOUND OR ln.account_id<>orig.account_id OR
      (rule.direction='payable' AND ln.debit<=0) OR (rule.direction='receivable' AND ln.credit<=0) THEN
      RAISE EXCEPTION 'Baris pelunasan tidak sesuai akun pajak' USING ERRCODE='23514'; END IF;
    n := CASE WHEN rule.direction='payable' THEN ln.debit ELSE ln.credit END;
    IF n + coalesce((SELECT sum(amount) FROM public.accounting_tax_settlements WHERE tenant_id=t AND entity_id=e AND entry_id=entry.id),0)>entry.tax_amount THEN
      RAISE EXCEPTION 'Pelunasan melebihi pajak' USING ERRCODE='23514'; END IF;
    INSERT INTO public.accounting_tax_settlements(tenant_id,entity_id,entry_id,journal_id,line_no,amount,evidence,created_by)
      VALUES(t,e,entry.id,ln.journal_id,ln.line_no,n,btrim(p->>'evidence'),a);
    obj := entry.id;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',obj);
  INSERT INTO public.accounting_requests VALUES(t,req,a,p,result,now());
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_tax_report(t uuid,a uuid,r text,e uuid,starts date,ends date,off integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF starts IS NULL OR ends IS NULL OR starts>ends OR off IS NULL OR off<0 OR off>2147483547 OR NOT EXISTS
    (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Parameter laporan tidak valid' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object(
    'rules',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY starts_on DESC,name) FROM public.accounting_tax_rules x
      WHERE tenant_id=t AND entity_id=e),'[]'::jsonb),
    'count',(SELECT count(*) FROM public.accounting_tax_entries WHERE tenant_id=t AND entity_id=e AND tax_date BETWEEN starts AND ends),
    'revision',(SELECT md5(coalesce(string_agg(to_jsonb(z)::text,'|' ORDER BY z.id),''))
      FROM public.accounting_tax_entries z WHERE z.tenant_id=t AND z.entity_id=e AND z.tax_date BETWEEN starts AND ends)
      || ':' || (SELECT md5(coalesce(string_agg(to_jsonb(s)::text,'|' ORDER BY s.journal_id,s.line_no),''))
      FROM public.accounting_tax_settlements s JOIN public.accounting_tax_entries z
        ON (z.tenant_id,z.entity_id,z.id)=(s.tenant_id,s.entity_id,s.entry_id)
      WHERE z.tenant_id=t AND z.entity_id=e AND z.tax_date BETWEEN starts AND ends),
    'entries',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('base_amount',base_amount::text,
      'tax_amount',tax_amount::text,'settled',settled::text,'outstanding',(tax_amount-settled)::text) ORDER BY tax_date,id)
      FROM (SELECT z.*,q.tax_type,q.direction,q.name rule_name,coalesce((SELECT sum(s.amount)
        FROM public.accounting_tax_settlements s JOIN public.accounting_journals j
          ON (j.tenant_id,j.entity_id,j.id)=(s.tenant_id,s.entity_id,s.journal_id)
        WHERE s.tenant_id=t AND s.entity_id=e AND s.entry_id=z.id AND j.journal_date<=ends),0) settled
        FROM public.accounting_tax_entries z JOIN public.accounting_tax_rules q
          ON (q.tenant_id,q.entity_id,q.id)=(z.tenant_id,z.entity_id,z.rule_id)
        WHERE z.tenant_id=t AND z.entity_id=e AND z.tax_date BETWEEN starts AND ends
        ORDER BY z.tax_date,z.id LIMIT 100 OFFSET off) x),'[]'::jsonb));
END $$;
CREATE FUNCTION public.accounting_tax_journal_lines(t uuid,a uuid,r text,e uuid,search text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF length(btrim(coalesce(search,''))) NOT BETWEEN 1 AND 80 OR NOT EXISTS
    (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Pencarian tidak valid' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('lines',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY journal_date DESC,number DESC,line_no)
    FROM (SELECT j.id journal_id,j.journal_date,j.number::text number,j.description,l.line_no,ac.name account,
      l.debit::text debit,l.credit::text credit
      FROM public.accounting_journals j JOIN public.accounting_journal_lines l
        ON (l.tenant_id,l.entity_id,l.journal_id)=(j.tenant_id,j.entity_id,j.id)
      JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
      WHERE j.tenant_id=t AND j.entity_id=e AND j.status='posted'
        AND (position(lower(search) in lower(j.number::text))>0 OR position(lower(search) in lower(j.description))>0)
      ORDER BY j.journal_date DESC,j.number DESC,l.line_no LIMIT 100) x),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.accounting_tax_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_tax_report(uuid,uuid,text,uuid,date,date,integer),public.accounting_tax_journal_lines(uuid,uuid,text,uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_tax_mutate(uuid,uuid,text,uuid,jsonb),
  public.accounting_tax_report(uuid,uuid,text,uuid,date,date,integer),public.accounting_tax_journal_lines(uuid,uuid,text,uuid,text) TO service_role;
COMMIT;
