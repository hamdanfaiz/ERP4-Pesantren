-- Retain the existing bank line anchor for one-to-one clients. Additional links
-- allow an explicitly selected group of posted GL lines to match one bank line.
BEGIN;
CREATE TABLE public.accounting_bank_match_lines (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, reconciliation_id uuid NOT NULL,
  bank_line_no integer NOT NULL, journal_id uuid NOT NULL, journal_line_no integer NOT NULL,
  PRIMARY KEY (tenant_id,entity_id,reconciliation_id,bank_line_no,journal_id,journal_line_no),
  UNIQUE (tenant_id,entity_id,journal_id,journal_line_no),
  FOREIGN KEY (tenant_id,entity_id,reconciliation_id,bank_line_no)
    REFERENCES public.accounting_bank_lines(tenant_id,entity_id,reconciliation_id,line_no),
  FOREIGN KEY (tenant_id,entity_id,journal_id,journal_line_no)
    REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no)
);
INSERT INTO public.accounting_bank_match_lines
  SELECT tenant_id,entity_id,reconciliation_id,line_no,journal_id,journal_line_no
  FROM public.accounting_bank_lines WHERE journal_id IS NOT NULL;
ALTER TABLE public.accounting_bank_match_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_bank_match_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.accounting_bank_match_lines FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_sync_bank_anchor() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF (OLD.journal_id,OLD.journal_line_no) IS NOT DISTINCT FROM (NEW.journal_id,NEW.journal_line_no) THEN RETURN NEW; END IF;
  DELETE FROM public.accounting_bank_match_lines WHERE (tenant_id,entity_id,reconciliation_id,bank_line_no)=
    (OLD.tenant_id,OLD.entity_id,OLD.reconciliation_id,OLD.line_no);
  IF NEW.journal_id IS NOT NULL THEN
    INSERT INTO public.accounting_bank_match_lines VALUES
      (NEW.tenant_id,NEW.entity_id,NEW.reconciliation_id,NEW.line_no,NEW.journal_id,NEW.journal_line_no);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_sync_bank_anchor AFTER UPDATE OF journal_id,journal_line_no ON public.accounting_bank_lines
  FOR EACH ROW EXECUTE FUNCTION public.accounting_sync_bank_anchor();

CREATE FUNCTION public.accounting_guard_bank_match() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP<>'INSERT' AND EXISTS (SELECT 1 FROM public.accounting_bank_reconciliations
    WHERE (tenant_id,entity_id,id)=(OLD.tenant_id,OLD.entity_id,OLD.reconciliation_id) AND status='approved') THEN
    RAISE EXCEPTION 'Pencocokan disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP<>'DELETE' AND EXISTS (SELECT 1 FROM public.accounting_bank_reconciliations
    WHERE (tenant_id,entity_id,id)=(NEW.tenant_id,NEW.entity_id,NEW.reconciliation_id) AND status='approved') THEN
    RAISE EXCEPTION 'Pencocokan disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_bank_match BEFORE INSERT OR UPDATE OR DELETE ON public.accounting_bank_match_lines
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_bank_match();

ALTER FUNCTION public.accounting_bank_snapshot(uuid,uuid,text,uuid,uuid) RENAME TO accounting_bank_snapshot_single;
ALTER FUNCTION public.accounting_bank_mutate(uuid,uuid,text,uuid,jsonb) RENAME TO accounting_bank_mutate_single;
REVOKE ALL ON FUNCTION public.accounting_bank_snapshot_single(uuid,uuid,text,uuid,uuid),
  public.accounting_bank_mutate_single(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.accounting_bank_snapshot(t uuid,a uuid,r text,e uuid,rec uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; header public.accounting_bank_reconciliations%ROWTYPE;
BEGIN
  result:=public.accounting_bank_snapshot_single(t,a,r,e,rec);
  IF rec IS NULL THEN RETURN result; END IF;
  SELECT * INTO header FROM public.accounting_bank_reconciliations WHERE tenant_id=t AND entity_id=e AND id=rec;
  RETURN result||jsonb_build_object(
    'matchCounts',coalesce((SELECT jsonb_object_agg(bank_line_no,n) FROM (
      SELECT bank_line_no,count(*) n FROM public.accounting_bank_match_lines
      WHERE tenant_id=t AND entity_id=e AND reconciliation_id=rec GROUP BY bank_line_no) x),'{}'::jsonb),
    'unmatchedGl',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.journal_date,x.number,x.line_no) FROM (
      SELECT j.id journal_id,j.journal_date,j.number::text number,l.line_no,(l.debit-l.credit)::text amount
      FROM public.accounting_journal_lines l JOIN public.accounting_journals j
        ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=header.account_id AND j.status='posted'
        AND j.journal_date BETWEEN header.starts_on AND header.ends_on
        AND NOT EXISTS (SELECT 1 FROM public.accounting_bank_match_lines m
          WHERE (m.tenant_id,m.entity_id,m.journal_id,m.journal_line_no)=(t,e,l.journal_id,l.line_no))
    ) x),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_bank_mutate(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE act text:=payload->>'action'; e uuid; rec public.accounting_bank_reconciliations%ROWTYPE;
  bank public.accounting_bank_lines%ROWTYPE; prior public.accounting_requests%ROWTYPE;
  item jsonb; j uuid; ln integer; first_j uuid; first_ln integer; amt numeric; total numeric:=0;
  gl numeric; movement numeric; matched bigint; expected bigint; result jsonb;
BEGIN
  IF act NOT IN ('match_group','approve') OR act IS NULL THEN
    RETURN public.accounting_bank_mutate_single(t,a,r,req,payload);
  END IF;
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  e:=(payload->>'entityId')::uuid;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  SELECT * INTO rec FROM public.accounting_bank_reconciliations
    WHERE tenant_id=t AND entity_id=e AND id=(payload->>'id')::uuid;
  IF NOT FOUND OR rec.status<>'draft' THEN RAISE EXCEPTION 'Rekonsiliasi rancangan tidak ditemukan' USING ERRCODE='55000'; END IF;
  IF act='match_group' THEN
    IF jsonb_typeof(payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'lines') NOT BETWEEN 2 AND 50 THEN
      RAISE EXCEPTION 'Pilih dua sampai lima puluh baris buku besar' USING ERRCODE='22023'; END IF;
    SELECT * INTO bank FROM public.accounting_bank_lines WHERE tenant_id=t AND entity_id=e
      AND reconciliation_id=rec.id AND line_no=(payload->>'lineNo')::integer AND journal_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Baris bank tidak tersedia' USING ERRCODE='55000'; END IF;
    IF (SELECT count(DISTINCT ((v->>'journalId')::uuid,(v->>'journalLine')::integer))
      FROM jsonb_array_elements(payload->'lines') v)<>jsonb_array_length(payload->'lines') THEN
      RAISE EXCEPTION 'Baris buku besar berulang' USING ERRCODE='23514'; END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(payload->'lines') LOOP
      j:=(item->>'journalId')::uuid; ln:=(item->>'journalLine')::integer;
      SELECT l.debit-l.credit INTO amt FROM public.accounting_journal_lines l JOIN public.accounting_journals h
        ON (h.tenant_id,h.entity_id,h.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE (l.tenant_id,l.entity_id,l.journal_id,l.line_no)=(t,e,j,ln) AND l.account_id=rec.account_id
        AND h.status='posted' AND h.journal_date BETWEEN rec.starts_on AND rec.ends_on
        AND NOT EXISTS (SELECT 1 FROM public.accounting_bank_match_lines m
          WHERE (m.tenant_id,m.entity_id,m.journal_id,m.journal_line_no)=(t,e,j,ln));
      IF NOT FOUND OR sign(amt)<>sign(bank.amount) THEN
        RAISE EXCEPTION 'Baris buku besar tidak cocok atau sudah digunakan' USING ERRCODE='23514'; END IF;
      total:=total+amt;
      IF first_j IS NULL THEN first_j:=j; first_ln:=ln; END IF;
    END LOOP;
    IF total<>bank.amount THEN RAISE EXCEPTION 'Jumlah buku besar tidak sama dengan mutasi bank' USING ERRCODE='23514'; END IF;
    UPDATE public.accounting_bank_lines SET journal_id=first_j,journal_line_no=first_ln
      WHERE (tenant_id,entity_id,reconciliation_id,line_no)=(t,e,rec.id,bank.line_no);
    FOR item IN SELECT value FROM jsonb_array_elements(payload->'lines') LOOP
      j:=(item->>'journalId')::uuid; ln:=(item->>'journalLine')::integer;
      IF (j,ln) IS DISTINCT FROM (first_j,first_ln) THEN
        INSERT INTO public.accounting_bank_match_lines VALUES (t,e,rec.id,bank.line_no,j,ln);
      END IF;
    END LOOP;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=t AND entity_id=e AND status='closed'
      AND starts_on<=rec.starts_on AND ends_on>=rec.ends_on) THEN
      RAISE EXCEPTION 'Tutup periode sebelum menyetujui rekonsiliasi' USING ERRCODE='55000'; END IF;
    IF rec.created_by=a OR EXISTS (SELECT 1 FROM public.accounting_bank_lines WHERE tenant_id=t AND entity_id=e
      AND reconciliation_id=rec.id AND journal_id IS NULL) THEN
      RAISE EXCEPTION 'Persetujuan memerlukan pencocokan lengkap dan pengguna lain' USING ERRCODE='55000'; END IF;
    SELECT coalesce(sum(l.debit-l.credit) FILTER (WHERE h.journal_date<rec.starts_on),0),
      coalesce(sum(l.debit-l.credit) FILTER (WHERE h.journal_date BETWEEN rec.starts_on AND rec.ends_on),0),
      count(*) FILTER (WHERE h.journal_date BETWEEN rec.starts_on AND rec.ends_on)
    INTO gl,movement,expected FROM public.accounting_journal_lines l JOIN public.accounting_journals h
      ON (h.tenant_id,h.entity_id,h.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND l.account_id=rec.account_id AND h.status='posted' AND h.journal_date<=rec.ends_on;
    SELECT count(*) INTO matched FROM public.accounting_bank_match_lines
      WHERE tenant_id=t AND entity_id=e AND reconciliation_id=rec.id;
    IF gl<>rec.opening OR gl+movement<>rec.closing OR matched<>expected OR EXISTS (
      SELECT 1 FROM public.accounting_bank_lines b WHERE b.tenant_id=t AND b.entity_id=e AND b.reconciliation_id=rec.id
      AND b.amount IS DISTINCT FROM (SELECT sum(l.debit-l.credit) FROM public.accounting_bank_match_lines m
        JOIN public.accounting_journal_lines l ON (l.tenant_id,l.entity_id,l.journal_id,l.line_no)=
          (m.tenant_id,m.entity_id,m.journal_id,m.journal_line_no)
        WHERE (m.tenant_id,m.entity_id,m.reconciliation_id,m.bank_line_no)=(t,e,rec.id,b.line_no))
    ) THEN RAISE EXCEPTION 'Saldo atau mutasi buku besar belum cocok' USING ERRCODE='55000'; END IF;
    UPDATE public.accounting_bank_reconciliations SET status='approved',approved_by=a,approved_at=now()
      WHERE tenant_id=t AND entity_id=e AND id=rec.id;
  END IF;
  result:=jsonb_build_object('success',true,'id',rec.id,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,payload,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_sync_bank_anchor(),public.accounting_guard_bank_match(),
  public.accounting_bank_snapshot(uuid,uuid,text,uuid,uuid),public.accounting_bank_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_bank_snapshot(uuid,uuid,text,uuid,uuid),
  public.accounting_bank_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
