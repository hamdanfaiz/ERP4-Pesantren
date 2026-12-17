-- Accounts payable is an additive accounting subledger. It never writes the
-- operational cashbook. Existing paid expenses must not be entered again.
BEGIN;
CREATE TABLE public.accounting_suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 180), created_by uuid NOT NULL,
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,code),
  FOREIGN KEY (tenant_id,entity_id) REFERENCES public.accounting_entities(tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE TABLE public.accounting_payables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  supplier_id uuid NOT NULL, reference text NOT NULL CHECK (length(btrim(reference)) BETWEEN 1 AND 120),
  invoice_date date NOT NULL, due_date date NOT NULL CHECK (due_date>=invoice_date),
  amount numeric(20,0) NOT NULL CHECK (amount>0), liability_account_id uuid NOT NULL,
  journal_id uuid NOT NULL, created_by uuid NOT NULL,
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,supplier_id,reference),
  UNIQUE (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,entity_id,supplier_id) REFERENCES public.accounting_suppliers(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,liability_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE TABLE public.accounting_payable_events (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, payable_id uuid NOT NULL, journal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('invoice','payment','reverse_invoice','reverse_payment')),
  target_journal_id uuid, amount numeric(20,0) NOT NULL CHECK (amount>0),
  PRIMARY KEY (tenant_id,entity_id,journal_id), UNIQUE (tenant_id,entity_id,target_journal_id),
  FOREIGN KEY (tenant_id,entity_id,payable_id) REFERENCES public.accounting_payables(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,target_journal_id) REFERENCES public.accounting_payable_events(tenant_id,entity_id,journal_id),
  CHECK ((kind IN ('reverse_invoice','reverse_payment')) = (target_journal_id IS NOT NULL))
);
CREATE INDEX accounting_payable_events_invoice_idx ON public.accounting_payable_events(tenant_id,entity_id,payable_id);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_suppliers','accounting_payables','accounting_payable_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;

-- Balance as of a date uses posted journals, including posted reversals.
CREATE FUNCTION public.accounting_payable_balance(t uuid,e uuid,p uuid,cutoff date) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT coalesce(sum(CASE ev.kind WHEN 'invoice' THEN ev.amount WHEN 'payment' THEN -ev.amount
    WHEN 'reverse_invoice' THEN -ev.amount WHEN 'reverse_payment' THEN ev.amount END),0)
  FROM public.accounting_payable_events ev JOIN public.accounting_journals j
    ON (j.tenant_id,j.entity_id,j.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
  WHERE ev.tenant_id=t AND ev.entity_id=e AND ev.payable_id=p AND j.status='posted'
    AND (cutoff IS NULL OR j.journal_date<=cutoff)
$$;

CREATE FUNCTION public.accounting_guard_payable_post() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
DECLARE ev public.accounting_payable_events%ROWTYPE; target public.accounting_payable_events%ROWTYPE;
  inv public.accounting_payables%ROWTYPE; bal numeric; invalid_balance boolean;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  SELECT * INTO ev FROM public.accounting_payable_events
    WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF NOT FOUND THEN
    IF NEW.reversal_of IS NOT NULL AND EXISTS (SELECT 1 FROM public.accounting_payable_events
      WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.reversal_of) THEN
      RAISE EXCEPTION 'Gunakan pembalikan dari daftar utang' USING ERRCODE='55000'; END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO inv FROM public.accounting_payables WHERE tenant_id=ev.tenant_id
    AND entity_id=ev.entity_id AND id=ev.payable_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='55000'; END IF;
  -- All posted events are considered, including future dated ones, so backdating
  -- cannot bypass the outstanding-balance ceiling.
  bal:=public.accounting_payable_balance(ev.tenant_id,ev.entity_id,ev.payable_id,NULL);
  IF ev.kind='invoice' THEN
    IF NEW.id<>inv.journal_id OR bal<>0 THEN RAISE EXCEPTION 'Tagihan sudah dicatat' USING ERRCODE='55000'; END IF;
  ELSIF ev.kind='payment' THEN
    IF NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=ev.tenant_id AND entity_id=ev.entity_id
      AND id=inv.journal_id AND status='posted' AND journal_date<=NEW.journal_date)
      OR ev.amount>bal OR bal<=0 THEN RAISE EXCEPTION 'Pembayaran melebihi saldo atau tanggal tidak sesuai' USING ERRCODE='55000'; END IF;
  ELSE
    SELECT * INTO target FROM public.accounting_payable_events WHERE tenant_id=ev.tenant_id AND entity_id=ev.entity_id
      AND journal_id=ev.target_journal_id AND payable_id=ev.payable_id;
    IF NOT FOUND OR target.amount<>ev.amount OR NEW.reversal_of IS DISTINCT FROM target.journal_id
      OR (ev.kind='reverse_invoice' AND target.kind<>'invoice')
      OR (ev.kind='reverse_payment' AND target.kind<>'payment')
      OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=ev.tenant_id AND entity_id=ev.entity_id
        AND id=target.journal_id AND status='posted' AND journal_date<=NEW.journal_date) THEN
      RAISE EXCEPTION 'Pembalikan tidak sesuai' USING ERRCODE='55000'; END IF;
    IF ev.kind='reverse_invoice' AND bal<>inv.amount THEN
      RAISE EXCEPTION 'Selesaikan pembalikan pembayaran sebelum membalik tagihan' USING ERRCODE='55000'; END IF;
  END IF;
  -- A backdated payment or reversal must leave every dated balance valid.
  SELECT coalesce(bool_or(running<0 OR running>inv.amount),false) INTO invalid_balance FROM (
    SELECT sum(delta) OVER (ORDER BY event_day ROWS UNBOUNDED PRECEDING) running FROM (
      SELECT event_day,sum(delta) delta FROM (
        SELECT j.journal_date AS event_day, CASE x.kind WHEN 'invoice' THEN x.amount WHEN 'payment' THEN -x.amount
          WHEN 'reverse_invoice' THEN -x.amount WHEN 'reverse_payment' THEN x.amount END delta
        FROM public.accounting_payable_events x JOIN public.accounting_journals j
          ON (j.tenant_id,j.entity_id,j.id)=(x.tenant_id,x.entity_id,x.journal_id)
        WHERE x.tenant_id=ev.tenant_id AND x.entity_id=ev.entity_id AND x.payable_id=ev.payable_id AND j.status='posted'
        UNION ALL SELECT NEW.journal_date,CASE ev.kind WHEN 'invoice' THEN ev.amount WHEN 'payment' THEN -ev.amount
          WHEN 'reverse_invoice' THEN -ev.amount WHEN 'reverse_payment' THEN ev.amount END
      ) entries GROUP BY event_day
    ) daily
  ) balances;
  IF invalid_balance THEN RAISE EXCEPTION 'Saldo utang pada tanggal terkait tidak valid' USING ERRCODE='55000'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_payable_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_payable_post();

CREATE FUNCTION public.accounting_payable_snapshot(t uuid,a uuid,r text,e uuid,cutoff date,page_offset integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF cutoff IS NULL OR page_offset IS NULL OR page_offset<0 OR page_offset>2147483547
    OR NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum atau tanggal tidak valid' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object(
    'count',(SELECT count(*) FROM public.accounting_payables WHERE tenant_id=t AND entity_id=e),
    'aging',(WITH balances AS (
      SELECT p.id,cutoff-p.due_date days,coalesce(sum(CASE WHEN j.status='posted' AND j.journal_date<=cutoff THEN
        CASE ev.kind WHEN 'invoice' THEN ev.amount WHEN 'payment' THEN -ev.amount
          WHEN 'reverse_invoice' THEN -ev.amount WHEN 'reverse_payment' THEN ev.amount END ELSE 0 END),0) balance
      FROM public.accounting_payables p LEFT JOIN public.accounting_payable_events ev
        ON (ev.tenant_id,ev.entity_id,ev.payable_id)=(p.tenant_id,p.entity_id,p.id)
      LEFT JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
      WHERE p.tenant_id=t AND p.entity_id=e GROUP BY p.id,p.due_date
    ) SELECT jsonb_build_object('current',coalesce(sum(balance) FILTER (WHERE days<=0),0)::text,
      'days1to30',coalesce(sum(balance) FILTER (WHERE days BETWEEN 1 AND 30),0)::text,
      'days31to60',coalesce(sum(balance) FILTER (WHERE days BETWEEN 31 AND 60),0)::text,
      'days61to90',coalesce(sum(balance) FILTER (WHERE days BETWEEN 61 AND 90),0)::text,
      'over90',coalesce(sum(balance) FILTER (WHERE days>90),0)::text) FROM balances),
    'suppliers',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.name) FROM public.accounting_suppliers s
      WHERE tenant_id=t AND entity_id=e),'[]'::jsonb),
    'payables',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.due_date,x.id) FROM (
      SELECT p.id,p.reference,p.invoice_date,p.due_date,p.supplier_id,p.journal_id,p.liability_account_id,
        p.amount::text amount,j.status,j.created_by,s.name supplier,
        public.accounting_payable_balance(t,e,p.id,cutoff)::text balance,
        greatest(cutoff-p.due_date,0) overdue_days,
        coalesce((SELECT jsonb_agg(jsonb_build_object('journalId',ev.journal_id,'kind',ev.kind,'amount',ev.amount::text,
          'status',ej.status,'date',ej.journal_date,'createdBy',ej.created_by) ORDER BY ej.journal_date,ej.number)
          FROM public.accounting_payable_events ev JOIN public.accounting_journals ej
            ON (ej.tenant_id,ej.entity_id,ej.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
          WHERE ev.tenant_id=t AND ev.entity_id=e AND ev.payable_id=p.id),'[]'::jsonb) events
      FROM public.accounting_payables p JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(p.tenant_id,p.entity_id,p.journal_id)
        JOIN public.accounting_suppliers s ON (s.tenant_id,s.entity_id,s.id)=(p.tenant_id,p.entity_id,p.supplier_id)
      WHERE p.tenant_id=t AND p.entity_id=e ORDER BY p.due_date,p.id LIMIT 100 OFFSET page_offset
    ) x),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_payable_mutate(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(payload->>'entityId')::uuid; act text:=payload->>'action'; obj uuid; j uuid; p uuid;
  inv public.accounting_payables%ROWTYPE; target public.accounting_payable_events%ROWTYPE;
  prior public.accounting_requests%ROWTYPE; jr jsonb; result jsonb; n numeric; dt date; event_kind text; target_id uuid;
  dim record;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF act='create_supplier' THEN
    INSERT INTO public.accounting_suppliers(tenant_id,entity_id,code,name,created_by)
      VALUES(t,e,btrim(payload->>'code'),btrim(payload->>'name'),a) RETURNING id INTO obj;
  ELSIF act='create_invoice' THEN
    n:=(payload->>'amount')::numeric; dt:=(payload->>'date')::date;
    IF n IS NULL OR n<=0 OR n<>trunc(n) OR n>99999999999999 OR dt IS NULL OR (payload->>'dueDate')::date<dt
      OR NOT EXISTS (SELECT 1 FROM public.accounting_suppliers WHERE tenant_id=t AND entity_id=e AND id=(payload->>'supplierId')::uuid)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(payload->>'debitAccountId')::uuid
        AND kind IN ('expense','asset') AND active AND posting_allowed)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(payload->>'liabilityAccountId')::uuid
        AND kind='liability' AND active AND posting_allowed) THEN
      RAISE EXCEPTION 'Tagihan atau pemetaan akun tidak valid' USING ERRCODE='23514'; END IF;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,'date',dt,
      'description','Utang pemasok '||(payload->>'reference'),'lines',jsonb_build_array(
        jsonb_build_object('accountId',payload->>'debitAccountId','unitId',payload->>'unitId','fundId',payload->>'fundId','debit',n::text,'credit','0'),
        jsonb_build_object('accountId',payload->>'liabilityAccountId','unitId',payload->>'unitId','fundId',payload->>'fundId','debit','0','credit',n::text))));
    j:=(jr->>'id')::uuid;
    INSERT INTO public.accounting_payables(tenant_id,entity_id,supplier_id,reference,invoice_date,due_date,amount,liability_account_id,journal_id,created_by)
      VALUES(t,e,(payload->>'supplierId')::uuid,btrim(payload->>'reference'),dt,(payload->>'dueDate')::date,n,
        (payload->>'liabilityAccountId')::uuid,j,a) RETURNING id INTO obj;
    INSERT INTO public.accounting_payable_events VALUES(t,e,obj,j,'invoice',NULL,n);
  ELSIF act='create_payment' THEN
    p:=(payload->>'payableId')::uuid; n:=(payload->>'amount')::numeric; dt:=(payload->>'date')::date;
    SELECT * INTO inv FROM public.accounting_payables WHERE tenant_id=t AND entity_id=e AND id=p FOR UPDATE;
    IF NOT FOUND OR n IS NULL OR n<=0 OR n<>trunc(n) OR n>public.accounting_payable_balance(t,e,p,NULL)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=inv.journal_id
        AND status='posted' AND journal_date<=dt)
      OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(payload->>'cashAccountId')::uuid
        AND kind='asset' AND active AND posting_allowed) THEN RAISE EXCEPTION 'Pembayaran tidak sesuai saldo atau akun' USING ERRCODE='55000'; END IF;
    SELECT unit_id,fund_id INTO dim FROM public.accounting_journal_lines
      WHERE tenant_id=t AND entity_id=e AND journal_id=inv.journal_id AND line_no=1;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,'date',dt,
      'description','Pembayaran utang '||inv.reference,'lines',jsonb_build_array(
        jsonb_build_object('accountId',inv.liability_account_id,'unitId',dim.unit_id,'fundId',dim.fund_id,'debit',n::text,'credit','0'),
        jsonb_build_object('accountId',payload->>'cashAccountId','unitId',dim.unit_id,'fundId',dim.fund_id,'debit','0','credit',n::text))));
    obj:=(jr->>'id')::uuid;
    INSERT INTO public.accounting_payable_events VALUES(t,e,p,obj,'payment',NULL,n);
  ELSIF act='reverse_event' THEN
    target_id:=(payload->>'journalId')::uuid; dt:=(payload->>'date')::date;
    SELECT * INTO target FROM public.accounting_payable_events WHERE tenant_id=t AND entity_id=e AND journal_id=target_id
      AND kind IN ('invoice','payment');
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=target_id
      AND status='posted' AND journal_date<=dt) THEN RAISE EXCEPTION 'Transaksi asal tidak tersedia' USING ERRCODE='55000'; END IF;
    IF target.kind='invoice' AND public.accounting_payable_balance(t,e,target.payable_id,NULL)<>target.amount THEN
      RAISE EXCEPTION 'Balik pembayaran terlebih dahulu' USING ERRCODE='55000'; END IF;
    jr:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','reverse_journal','entityId',e,'id',target_id,
      'date',dt,'description',coalesce(nullif(btrim(payload->>'reason'),''),'Pembalikan utang')));
    obj:=(jr->>'id')::uuid; event_kind:=CASE target.kind WHEN 'invoice' THEN 'reverse_invoice' ELSE 'reverse_payment' END;
    INSERT INTO public.accounting_payable_events VALUES(t,e,target.payable_id,obj,event_kind,target_id,target.amount);
  ELSIF act='discard_draft' THEN
    target_id:=(payload->>'journalId')::uuid;
    SELECT * INTO target FROM public.accounting_payable_events WHERE tenant_id=t AND entity_id=e AND journal_id=target_id;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e
      AND id=target_id AND status='draft' AND created_by=a) THEN RAISE EXCEPTION 'Rancangan tidak tersedia' USING ERRCODE='55000'; END IF;
    DELETE FROM public.accounting_payable_events WHERE tenant_id=t AND entity_id=e AND journal_id=target_id;
    IF target.kind='invoice' THEN DELETE FROM public.accounting_payables WHERE tenant_id=t AND entity_id=e AND id=target.payable_id; END IF;
    PERFORM public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','discard_journal','entityId',e,'id',target_id));
    obj:=target_id;
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023'; END IF;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,payload,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_payable_balance(uuid,uuid,uuid,date),public.accounting_guard_payable_post(),
  public.accounting_payable_snapshot(uuid,uuid,text,uuid,date,integer),public.accounting_payable_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_payable_snapshot(uuid,uuid,text,uuid,date,integer),
  public.accounting_payable_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
