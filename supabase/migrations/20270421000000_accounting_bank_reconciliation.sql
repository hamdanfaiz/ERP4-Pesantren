-- Reconcile a statement to posted GL. No bank feed or operational ledger is modified.
BEGIN;
CREATE TABLE public.accounting_bank_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  account_id uuid NOT NULL, reference text NOT NULL CHECK (length(btrim(reference)) BETWEEN 1 AND 120),
  starts_on date NOT NULL, ends_on date NOT NULL, opening numeric(20,0) NOT NULL, closing numeric(20,0) NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), approved_by uuid, approved_at timestamptz,
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,account_id,reference),
  FOREIGN KEY (tenant_id,entity_id,account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (ends_on>=starts_on),
  CHECK ((status='draft' AND approved_by IS NULL AND approved_at IS NULL) OR
    (status='approved' AND approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.accounting_bank_lines (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, reconciliation_id uuid NOT NULL, line_no integer NOT NULL CHECK (line_no>0),
  line_date date NOT NULL, description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  amount numeric(20,0) NOT NULL CHECK (amount<>0), journal_id uuid, journal_line_no integer,
  PRIMARY KEY (tenant_id,entity_id,reconciliation_id,line_no),
  FOREIGN KEY (tenant_id,entity_id,reconciliation_id) REFERENCES public.accounting_bank_reconciliations(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id,journal_line_no) REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  UNIQUE (tenant_id,entity_id,journal_id,journal_line_no),
  CHECK ((journal_id IS NULL)=(journal_line_no IS NULL))
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_bank_reconciliations','accounting_bank_lines'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;
CREATE FUNCTION public.accounting_guard_bank_evidence() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_TABLE_NAME='accounting_bank_reconciliations' THEN
    IF OLD.status='approved' THEN RAISE EXCEPTION 'Rekonsiliasi disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  ELSE
    IF TG_OP<>'INSERT' AND EXISTS (SELECT 1 FROM public.accounting_bank_reconciliations
      WHERE (tenant_id,entity_id,id)=(OLD.tenant_id,OLD.entity_id,OLD.reconciliation_id) AND status='approved') THEN
      RAISE EXCEPTION 'Baris rekonsiliasi disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
    IF TG_OP<>'DELETE' AND EXISTS (SELECT 1 FROM public.accounting_bank_reconciliations
      WHERE (tenant_id,entity_id,id)=(NEW.tenant_id,NEW.entity_id,NEW.reconciliation_id) AND status='approved') THEN
      RAISE EXCEPTION 'Baris rekonsiliasi disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_bank_header BEFORE UPDATE OR DELETE ON public.accounting_bank_reconciliations
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_bank_evidence();
CREATE TRIGGER accounting_guard_bank_line BEFORE INSERT OR UPDATE OR DELETE ON public.accounting_bank_lines
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_bank_evidence();
CREATE FUNCTION public.accounting_guard_reconciled_period() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.status='closed' AND NEW.status='open' AND EXISTS (SELECT 1 FROM public.accounting_bank_reconciliations b
    WHERE b.tenant_id=OLD.tenant_id AND b.entity_id=OLD.entity_id AND b.status='approved'
      AND daterange(b.starts_on,b.ends_on,'[]') && daterange(OLD.starts_on,OLD.ends_on,'[]')) THEN
    RAISE EXCEPTION 'Periode memiliki rekonsiliasi bank disetujui' USING ERRCODE='55000'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_reconciled_period BEFORE UPDATE ON public.accounting_periods
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_reconciled_period();

CREATE FUNCTION public.accounting_bank_snapshot(t uuid,a uuid,r text,e uuid,rec uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF rec IS NULL THEN
    RETURN jsonb_build_object('reconciliations',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('opening',x.opening::text,'closing',x.closing::text) ORDER BY x.ends_on DESC,x.reference)
      FROM public.accounting_bank_reconciliations x WHERE tenant_id=t AND entity_id=e),'[]'::jsonb));
  END IF;
  SELECT to_jsonb(x)||jsonb_build_object('opening',x.opening::text,'closing',x.closing::text) INTO result
    FROM public.accounting_bank_reconciliations x WHERE tenant_id=t AND entity_id=e AND id=rec;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rekonsiliasi tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN result||jsonb_build_object('lines',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('amount',x.amount::text) ORDER BY x.line_no)
    FROM public.accounting_bank_lines x WHERE tenant_id=t AND entity_id=e AND reconciliation_id=rec),'[]'::jsonb),
    'unmatchedGl',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.journal_date,x.number,x.line_no) FROM (
      SELECT j.id journal_id,j.journal_date,j.number::text number,l.line_no,(l.debit-l.credit)::text amount
      FROM public.accounting_journal_lines l JOIN public.accounting_journals j
        ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=(result->>'account_id')::uuid
        AND j.status='posted' AND j.journal_date BETWEEN (result->>'starts_on')::date AND (result->>'ends_on')::date
        AND NOT EXISTS (SELECT 1 FROM public.accounting_bank_lines b
          WHERE (b.tenant_id,b.entity_id,b.journal_id,b.journal_line_no)=(t,e,l.journal_id,l.line_no))
    ) x),'[]'::jsonb));
END $$;
CREATE FUNCTION public.accounting_bank_mutate(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(payload->>'entityId')::uuid; act text:=payload->>'action'; obj uuid; rec public.accounting_bank_reconciliations%ROWTYPE;
  prior public.accounting_requests%ROWTYPE; line jsonb; n integer:=0; amt numeric; total numeric:=0;
  gl numeric; matched bigint; result jsonb; j uuid; ln integer;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF act='create' THEN
    IF NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e
      AND id=(payload->>'accountId')::uuid AND kind='asset' AND active AND posting_allowed) THEN
      RAISE EXCEPTION 'Akun kas atau bank tidak valid' USING ERRCODE='23514'; END IF;
    IF jsonb_typeof(payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'lines') NOT BETWEEN 1 AND 500
      OR coalesce(payload->>'opening','') !~ '^-?[0-9]{1,19}$' OR coalesce(payload->>'closing','') !~ '^-?[0-9]{1,19}$' THEN
      RAISE EXCEPTION 'Mutasi atau saldo tidak valid' USING ERRCODE='22023'; END IF;
    INSERT INTO public.accounting_bank_reconciliations(tenant_id,entity_id,account_id,reference,starts_on,ends_on,opening,closing,created_by)
      VALUES(t,e,(payload->>'accountId')::uuid,btrim(payload->>'reference'),(payload->>'startsOn')::date,
        (payload->>'endsOn')::date,(payload->>'opening')::numeric,(payload->>'closing')::numeric,a) RETURNING * INTO rec;
    obj:=rec.id;
    FOR line IN SELECT value FROM jsonb_array_elements(payload->'lines') LOOP
      n:=n+1;
      IF coalesce(line->>'amount','') !~ '^-?[0-9]{1,19}$' OR (line->>'date')::date NOT BETWEEN rec.starts_on AND rec.ends_on THEN
        RAISE EXCEPTION 'Baris rekening koran tidak valid' USING ERRCODE='23514'; END IF;
      amt:=(line->>'amount')::numeric; total:=total+amt;
      INSERT INTO public.accounting_bank_lines(tenant_id,entity_id,reconciliation_id,line_no,line_date,description,amount)
        VALUES(t,e,obj,n,(line->>'date')::date,btrim(line->>'description'),amt);
    END LOOP;
    IF rec.opening+total<>rec.closing THEN RAISE EXCEPTION 'Saldo rekening koran tidak seimbang' USING ERRCODE='23514'; END IF;
  ELSE
    SELECT * INTO rec FROM public.accounting_bank_reconciliations WHERE tenant_id=t AND entity_id=e AND id=(payload->>'id')::uuid;
    IF NOT FOUND OR rec.status<>'draft' THEN RAISE EXCEPTION 'Rekonsiliasi rancangan tidak ditemukan' USING ERRCODE='55000'; END IF;
    obj:=rec.id;
    CASE act
    WHEN 'match' THEN
      j:=(payload->>'journalId')::uuid; ln:=(payload->>'journalLine')::integer;
      IF NOT EXISTS (SELECT 1 FROM public.accounting_journal_lines l JOIN public.accounting_journals h
        ON (h.tenant_id,h.entity_id,h.id)=(l.tenant_id,l.entity_id,l.journal_id)
        JOIN public.accounting_bank_lines b ON (b.tenant_id,b.entity_id,b.reconciliation_id,b.line_no)=(t,e,obj,(payload->>'lineNo')::integer)
        WHERE (l.tenant_id,l.entity_id,l.journal_id,l.line_no)=(t,e,j,ln) AND l.account_id=rec.account_id AND h.status='posted'
          AND h.journal_date BETWEEN rec.starts_on AND rec.ends_on AND l.debit-l.credit=b.amount AND b.journal_id IS NULL) THEN
        RAISE EXCEPTION 'Baris buku besar tidak cocok' USING ERRCODE='23514'; END IF;
      UPDATE public.accounting_bank_lines SET journal_id=j,journal_line_no=ln WHERE tenant_id=t AND entity_id=e
        AND reconciliation_id=obj AND line_no=(payload->>'lineNo')::integer;
    WHEN 'unmatch' THEN
      UPDATE public.accounting_bank_lines SET journal_id=NULL,journal_line_no=NULL WHERE tenant_id=t AND entity_id=e
        AND reconciliation_id=obj AND line_no=(payload->>'lineNo')::integer;
      IF NOT FOUND THEN RAISE EXCEPTION 'Baris tidak ditemukan' USING ERRCODE='P0002'; END IF;
    WHEN 'approve' THEN
      IF NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND status='closed'
        AND starts_on<=rec.starts_on AND ends_on>=rec.ends_on) THEN
        RAISE EXCEPTION 'Tutup periode sebelum menyetujui rekonsiliasi' USING ERRCODE='55000'; END IF;
      IF rec.created_by=a OR EXISTS (SELECT 1 FROM public.accounting_bank_lines WHERE tenant_id=t AND entity_id=e
        AND reconciliation_id=obj AND journal_id IS NULL) THEN
        RAISE EXCEPTION 'Persetujuan memerlukan pencocokan lengkap dan pengguna lain' USING ERRCODE='55000'; END IF;
      SELECT coalesce(sum(l.debit-l.credit) FILTER (WHERE h.journal_date<rec.starts_on),0),
        coalesce(sum(l.debit-l.credit) FILTER (WHERE h.journal_date BETWEEN rec.starts_on AND rec.ends_on),0)
        INTO gl,total FROM public.accounting_journal_lines l JOIN public.accounting_journals h
          ON (h.tenant_id,h.entity_id,h.id)=(l.tenant_id,l.entity_id,l.journal_id)
        WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=rec.account_id AND h.status='posted' AND h.journal_date<=rec.ends_on;
      SELECT count(*) INTO matched FROM public.accounting_bank_lines WHERE tenant_id=t AND entity_id=e AND reconciliation_id=obj;
      IF gl<>rec.opening OR gl+total<>rec.closing OR matched<>(SELECT count(*) FROM public.accounting_journal_lines l
        JOIN public.accounting_journals h ON (h.tenant_id,h.entity_id,h.id)=(l.tenant_id,l.entity_id,l.journal_id)
        WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=rec.account_id AND h.status='posted'
          AND h.journal_date BETWEEN rec.starts_on AND rec.ends_on) THEN
        RAISE EXCEPTION 'Saldo atau mutasi buku besar belum cocok' USING ERRCODE='55000'; END IF;
      UPDATE public.accounting_bank_reconciliations SET status='approved',approved_by=a,approved_at=now()
        WHERE tenant_id=t AND entity_id=e AND id=obj;
    ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023'; END CASE;
  END IF;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,payload,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_bank_evidence(),public.accounting_guard_reconciled_period(),public.accounting_bank_snapshot(uuid,uuid,text,uuid,uuid),
  public.accounting_bank_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_bank_snapshot(uuid,uuid,text,uuid,uuid),
  public.accounting_bank_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
