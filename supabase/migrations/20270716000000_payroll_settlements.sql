-- Link payroll liability settlements to reviewed journal drafts.
BEGIN;
CREATE TABLE public.payroll_settlement_events (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, run_id uuid NOT NULL,
  journal_id uuid NOT NULL, component text NOT NULL CHECK (component IN ('net','tax','deduction','employer')),
  amount numeric(14,0) NOT NULL CHECK (amount>0), reverses_journal_id uuid,
  PRIMARY KEY (tenant_id,entity_id,journal_id), UNIQUE (tenant_id,entity_id,reverses_journal_id),
  FOREIGN KEY (tenant_id,run_id) REFERENCES public.payroll_runs(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,reverses_journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id)
);
CREATE INDEX payroll_settlement_run_idx ON public.payroll_settlement_events(tenant_id,run_id,component);
ALTER TABLE public.payroll_settlement_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_settlement_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_settlement_events FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.payroll_component_amount(z public.payroll_runs, c text) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT CASE c WHEN 'net' THEN coalesce(sum(basic+allowance+bonus-tax-deduction),0)
    WHEN 'tax' THEN coalesce(sum(tax),0) WHEN 'deduction' THEN coalesce(sum(deduction),0)
    WHEN 'employer' THEN (z).employer_amount END
  FROM public.payroll_lines WHERE tenant_id=(z).tenant_id AND run_id=(z).id
$$;
CREATE FUNCTION public.payroll_settled_amount(t uuid,e uuid,run uuid,c text) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT coalesce(sum(CASE WHEN x.reverses_journal_id IS NULL THEN x.amount ELSE -x.amount END),0)
  FROM public.payroll_settlement_events x JOIN public.accounting_journals j
    ON (j.tenant_id,j.entity_id,j.id)=(x.tenant_id,x.entity_id,x.journal_id)
  WHERE x.tenant_id=t AND x.entity_id=e AND x.run_id=run AND x.component=c AND j.status='posted'
$$;
CREATE FUNCTION public.payroll_guard_settlement_post() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
DECLARE x public.payroll_settlement_events%ROWTYPE; target public.payroll_settlement_events%ROWTYPE;
  z public.payroll_runs%ROWTYPE; balance numeric; latest date;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  SELECT * INTO x FROM public.payroll_settlement_events
    WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF NOT FOUND THEN
    IF NEW.reversal_of IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO z FROM public.payroll_runs WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id
      AND journal_id=NEW.reversal_of FOR UPDATE;
    IF FOUND AND EXISTS (
      SELECT 1 FROM public.payroll_settlement_events s JOIN public.accounting_journals j
        ON (j.tenant_id,j.entity_id,j.id)=(s.tenant_id,s.entity_id,s.journal_id)
      WHERE s.tenant_id=z.tenant_id AND s.run_id=z.id AND s.reverses_journal_id IS NULL
        AND (j.status='draft' OR (j.status='posted' AND NOT EXISTS (
          SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=j.tenant_id
            AND rev.entity_id=j.entity_id AND rev.reversal_of=j.id AND rev.status='posted')))
    ) THEN RAISE EXCEPTION 'Balik pelunasan terlebih dahulu' USING ERRCODE='55000'; END IF;
    IF EXISTS (SELECT 1 FROM public.payroll_settlement_events WHERE tenant_id=NEW.tenant_id
      AND entity_id=NEW.entity_id AND journal_id=NEW.reversal_of) THEN
      RAISE EXCEPTION 'Gunakan pembalikan dari daftar pelunasan' USING ERRCODE='55000'; END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO z FROM public.payroll_runs WHERE tenant_id=x.tenant_id AND entity_id=x.entity_id AND id=x.run_id FOR UPDATE;
  IF NOT FOUND OR z.status<>'approved' OR NOT EXISTS (
    SELECT 1 FROM public.accounting_journals WHERE tenant_id=z.tenant_id AND entity_id=z.entity_id
      AND id=z.journal_id AND status='posted' AND journal_date<=NEW.journal_date
  ) OR EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=z.tenant_id AND entity_id=z.entity_id
      AND reversal_of=z.journal_id AND status='posted') THEN
    RAISE EXCEPTION 'Jurnal penggajian belum diposting atau telah dibalik' USING ERRCODE='55000'; END IF;
  SELECT max(j.journal_date) INTO latest FROM public.payroll_settlement_events s JOIN public.accounting_journals j
    ON (j.tenant_id,j.entity_id,j.id)=(s.tenant_id,s.entity_id,s.journal_id)
    WHERE s.tenant_id=x.tenant_id AND s.entity_id=x.entity_id AND s.run_id=x.run_id
      AND s.component=x.component AND j.status='posted';
  IF latest IS NOT NULL AND NEW.journal_date<latest THEN
    RAISE EXCEPTION 'Tanggal mendahului pelunasan terposting terakhir' USING ERRCODE='55000'; END IF;
  balance:=public.payroll_settled_amount(x.tenant_id,x.entity_id,x.run_id,x.component);
  IF x.reverses_journal_id IS NULL THEN
    IF NEW.reversal_of IS NOT NULL OR balance+x.amount>public.payroll_component_amount(z,x.component) THEN
      RAISE EXCEPTION 'Pelunasan melebihi kewajiban' USING ERRCODE='55000'; END IF;
  ELSE
    SELECT * INTO target FROM public.payroll_settlement_events WHERE tenant_id=x.tenant_id AND entity_id=x.entity_id
      AND run_id=x.run_id AND journal_id=x.reverses_journal_id AND reverses_journal_id IS NULL;
    IF NOT FOUND OR target.component<>x.component OR target.amount<>x.amount OR NEW.reversal_of IS DISTINCT FROM target.journal_id
      OR balance<x.amount OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=x.tenant_id
        AND entity_id=x.entity_id AND id=target.journal_id AND status='posted' AND journal_date<=NEW.journal_date) THEN
      RAISE EXCEPTION 'Pembalikan pelunasan tidak sesuai' USING ERRCODE='55000'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payroll_guard_settlement_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.payroll_guard_settlement_post();

CREATE FUNCTION public.payroll_settlement_snapshot(t uuid,a uuid,r text,e uuid,run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE z public.payroll_runs%ROWTYPE; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  SELECT * INTO z FROM public.payroll_runs WHERE tenant_id=t AND entity_id=e AND id=run AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Penggajian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT jsonb_build_object(
    'sourcePosted',EXISTS(SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=z.journal_id AND status='posted')
      AND NOT EXISTS(SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND reversal_of=z.journal_id AND status='posted'),
    'components',(SELECT jsonb_agg(jsonb_build_object('component',c,'amount',public.payroll_component_amount(z,c)::text,
      'settled',public.payroll_settled_amount(t,e,run,c)::text) ORDER BY c)
      FROM unnest(ARRAY['net','tax','deduction','employer']) c),
    'events',coalesce((SELECT jsonb_agg(jsonb_build_object('journalId',x.journal_id,'component',x.component,
      'amount',x.amount::text,'reversesJournalId',x.reverses_journal_id,'status',j.status,'date',j.journal_date,
      'createdBy',j.created_by,'number',j.number::text) ORDER BY j.journal_date,j.number)
      FROM public.payroll_settlement_events x JOIN public.accounting_journals j
        ON (j.tenant_id,j.entity_id,j.id)=(x.tenant_id,x.entity_id,x.journal_id)
      WHERE x.tenant_id=t AND x.entity_id=e AND x.run_id=run),'[]'::jsonb)) INTO result;
  RETURN result;
END $$;

CREATE FUNCTION public.payroll_settlement_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; run uuid; z public.payroll_runs%ROWTYPE; x public.payroll_settlement_events%ROWTYPE;
  prior public.payroll_requests%ROWTYPE; h text; j uuid; c text; n numeric; liability uuid; cash uuid; dt date;
  jr jsonb; result jsonb; act text; source_date date; target_date date;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  h:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
  SELECT * INTO prior FROM public.payroll_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload_hash<>h THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  e:=(p->>'entityId')::uuid; run:=(p->>'runId')::uuid; act:=p->>'action';
  SELECT * INTO z FROM public.payroll_runs WHERE tenant_id=t AND entity_id=e AND id=run AND status='approved' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Penggajian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF act IN ('settle','reverse') THEN
    dt:=(p->>'date')::date;
    SELECT journal_date INTO source_date FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e
      AND id=z.journal_id AND status='posted';
    IF source_date IS NULL OR dt IS NULL OR dt<source_date OR EXISTS (SELECT 1 FROM public.accounting_journals
      WHERE tenant_id=t AND entity_id=e AND reversal_of=z.journal_id AND status='posted') THEN
      RAISE EXCEPTION 'Jurnal sumber belum terposting atau tanggal tidak sesuai' USING ERRCODE='55000'; END IF;
  END IF;
  IF act='settle' THEN
    c:=p->>'component'; cash:=(p->>'cashAccountId')::uuid;
    IF c NOT IN ('net','tax','deduction','employer') OR c IS NULL OR coalesce(p->>'amount','') !~ '^[0-9]{1,14}$' THEN
      RAISE EXCEPTION 'Komponen atau nominal tidak valid' USING ERRCODE='22023'; END IF;
    n:=(p->>'amount')::numeric;
    liability:=CASE c WHEN 'net' THEN z.payable_account_id WHEN 'tax' THEN z.tax_account_id
      WHEN 'deduction' THEN z.deduction_account_id WHEN 'employer' THEN z.employer_liability_account_id END;
    IF n<=0 OR liability IS NULL OR n>public.payroll_component_amount(z,c)-public.payroll_settled_amount(t,e,run,c)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=liability
        AND kind='liability' AND active AND posting_allowed)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=cash
        AND kind='asset' AND active AND posting_allowed) THEN
      RAISE EXCEPTION 'Nominal atau akun pelunasan tidak sesuai' USING ERRCODE='55000'; END IF;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
      'date',dt,'description','Pelunasan penggajian '||to_char(z.month,'YYYY-MM')||' '||c,'lines',jsonb_build_array(
        jsonb_build_object('accountId',liability,'unitId',z.unit_id,'debit',n::text,'credit','0'),
        jsonb_build_object('accountId',cash,'unitId',z.unit_id,'debit','0','credit',n::text))));
    j:=(jr->>'id')::uuid;
    INSERT INTO public.payroll_settlement_events VALUES(t,e,run,j,c,n,NULL);
  ELSIF act='reverse' THEN
    SELECT * INTO x FROM public.payroll_settlement_events WHERE tenant_id=t AND entity_id=e AND run_id=run
      AND journal_id=(p->>'journalId')::uuid AND reverses_journal_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pelunasan tidak ditemukan' USING ERRCODE='P0002'; END IF;
    SELECT journal_date INTO target_date FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=x.journal_id AND status='posted';
    IF target_date IS NULL OR dt<target_date THEN RAISE EXCEPTION 'Pelunasan belum terposting atau tanggal tidak sesuai' USING ERRCODE='55000'; END IF;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','reverse_journal','entityId',e,
      'id',x.journal_id,'date',dt,'description','Pembalikan pelunasan penggajian'));
    j:=(jr->>'id')::uuid;
    INSERT INTO public.payroll_settlement_events VALUES(t,e,run,j,x.component,x.amount,x.journal_id);
  ELSIF act='cancel' THEN
    SELECT * INTO x FROM public.payroll_settlement_events WHERE tenant_id=t AND entity_id=e AND run_id=run
      AND journal_id=(p->>'journalId')::uuid;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e
      AND id=x.journal_id AND status='draft' AND created_by=a) THEN
      RAISE EXCEPTION 'Rancangan tidak dapat dibatalkan' USING ERRCODE='55000'; END IF;
    j:=x.journal_id;
    DELETE FROM public.payroll_settlement_events WHERE tenant_id=t AND entity_id=e AND journal_id=j;
    PERFORM public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','discard_journal','entityId',e,'id',j));
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',j,'alreadyApplied',false);
  INSERT INTO public.payroll_requests VALUES(t,req,a,h,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.payroll_component_amount(public.payroll_runs,text),public.payroll_settled_amount(uuid,uuid,uuid,text),
  public.payroll_guard_settlement_post(),public.payroll_settlement_snapshot(uuid,uuid,text,uuid,uuid),
  public.payroll_settlement_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payroll_settlement_snapshot(uuid,uuid,text,uuid,uuid),
  public.payroll_settlement_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
