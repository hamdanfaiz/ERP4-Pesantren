-- Link existing General Affairs assets to reviewed GL basis lines.
-- No acquisition or operational asset is created or changed by this migration.
BEGIN;
CREATE TABLE public.accounting_fixed_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL, facility_id uuid NOT NULL,
  basis_journal_id uuid NOT NULL, basis_line integer NOT NULL, opening_journal_id uuid, opening_line integer,
  asset_account_id uuid NOT NULL, accumulated_account_id uuid NOT NULL, expense_account_id uuid NOT NULL,
  cost numeric(20,0) NOT NULL CHECK (cost>0), residual numeric(20,0) NOT NULL CHECK (residual>=0),
  opening_accumulated numeric(20,0) NOT NULL CHECK (opening_accumulated>=0),
  starts_on date NOT NULL CHECK (extract(day FROM starts_on)=1), remaining_months integer NOT NULL CHECK (remaining_months BETWEEN 1 AND 1200),
  evidence text NOT NULL CHECK (length(btrim(evidence)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')), created_by uuid NOT NULL, approved_by uuid,
  approved_at timestamptz,
  UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,facility_id),
  UNIQUE (tenant_id,entity_id,basis_journal_id,basis_line), UNIQUE (tenant_id,entity_id,opening_journal_id,opening_line),
  FOREIGN KEY (tenant_id,facility_id) REFERENCES public.ga_facilities(tenant_id,id),
  FOREIGN KEY (tenant_id,entity_id,basis_journal_id,basis_line)
    REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY (tenant_id,entity_id,opening_journal_id,opening_line)
    REFERENCES public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no),
  FOREIGN KEY (tenant_id,entity_id,asset_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,accumulated_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,expense_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (cost>=residual+opening_accumulated),
  CHECK ((opening_accumulated=0 AND opening_journal_id IS NULL AND opening_line IS NULL) OR
    (opening_accumulated>0 AND opening_journal_id IS NOT NULL AND opening_line IS NOT NULL)),
  CHECK ((status='draft' AND approved_by IS NULL AND approved_at IS NULL) OR
    (status='approved' AND approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.accounting_fixed_asset_events (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, asset_id uuid NOT NULL, journal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('depreciation','reverse_depreciation','disposal','reverse_disposal')),
  month_no integer, amount numeric(20,0) NOT NULL CHECK (amount>=0), target_journal_id uuid,
  PRIMARY KEY (tenant_id,entity_id,journal_id), UNIQUE (tenant_id,entity_id,target_journal_id),
  FOREIGN KEY (tenant_id,entity_id,asset_id) REFERENCES public.accounting_fixed_assets(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,target_journal_id) REFERENCES public.accounting_fixed_asset_events(tenant_id,entity_id,journal_id),
  CHECK ((kind IN ('reverse_depreciation','reverse_disposal'))=(target_journal_id IS NOT NULL)),
  CHECK ((kind IN ('depreciation','reverse_depreciation'))=(month_no IS NOT NULL))
);
CREATE INDEX accounting_fixed_asset_events_asset_idx ON public.accounting_fixed_asset_events(tenant_id,entity_id,asset_id);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['accounting_fixed_assets','accounting_fixed_asset_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;
CREATE FUNCTION public.accounting_guard_fixed_asset() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF OLD.status='approved' THEN RAISE EXCEPTION 'Register disetujui tidak dapat diubah' USING ERRCODE='55000'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_fixed_asset BEFORE UPDATE OR DELETE ON public.accounting_fixed_assets
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_fixed_asset();

CREATE FUNCTION public.accounting_fixed_asset_validate(t uuid,e uuid,id_asset uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE a public.accounting_fixed_assets%ROWTYPE; f public.ga_facilities%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.accounting_fixed_assets WHERE tenant_id=t AND entity_id=e AND id=id_asset;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aset tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT * INTO f FROM public.ga_facilities WHERE tenant_id=t AND id=a.facility_id FOR SHARE;
  IF NOT FOUND OR f.acquisition_value<>a.cost THEN RAISE EXCEPTION 'Nilai aset operasional berubah' USING ERRCODE='55000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_journal_lines l JOIN public.accounting_journals j
    ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND l.journal_id=a.basis_journal_id AND l.line_no=a.basis_line
      AND l.account_id=a.asset_account_id AND l.debit=a.cost AND j.status='posted'
      AND j.journal_date<a.starts_on
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e
        AND rev.reversal_of=j.id AND rev.status='posted')) THEN
    RAISE EXCEPTION 'Dasar perolehan belum cocok dengan jurnal terposting' USING ERRCODE='55000'; END IF;
  IF a.opening_accumulated>0 AND NOT EXISTS (SELECT 1 FROM public.accounting_journal_lines l JOIN public.accounting_journals j
    ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    JOIN public.accounting_journal_lines b ON (b.tenant_id,b.entity_id,b.journal_id,b.line_no)=(t,e,a.basis_journal_id,a.basis_line)
    WHERE l.tenant_id=t AND l.entity_id=e AND l.journal_id=a.opening_journal_id AND l.line_no=a.opening_line
      AND l.account_id=a.accumulated_account_id AND l.credit=a.opening_accumulated AND j.status='posted' AND j.journal_date<a.starts_on
      AND l.unit_id IS NOT DISTINCT FROM b.unit_id AND l.fund_id IS NOT DISTINCT FROM b.fund_id
      AND NOT EXISTS (SELECT 1 FROM public.accounting_journals rev WHERE rev.tenant_id=t AND rev.entity_id=e
        AND rev.reversal_of=j.id AND rev.status='posted')) THEN
    RAISE EXCEPTION 'Akumulasi awal belum cocok dengan jurnal terposting' USING ERRCODE='55000'; END IF;
  IF a.asset_account_id=a.accumulated_account_id OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts
    WHERE tenant_id=t AND entity_id=e AND id=a.asset_account_id AND kind='asset' AND active AND posting_allowed)
    OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=a.accumulated_account_id
      AND kind='asset' AND active AND posting_allowed)
    OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=a.expense_account_id
      AND kind='expense' AND active AND posting_allowed) THEN
    RAISE EXCEPTION 'Akun aset tidak valid' USING ERRCODE='23514'; END IF;
END $$;

-- Active posted depreciation is the sum of original and reversal events.
CREATE FUNCTION public.accounting_fixed_asset_state(t uuid,e uuid,id_asset uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object('months',count(*) FILTER (WHERE ev.kind='depreciation')-count(*) FILTER (WHERE ev.kind='reverse_depreciation'),
    'depreciation',coalesce(sum(CASE ev.kind WHEN 'depreciation' THEN ev.amount WHEN 'reverse_depreciation' THEN -ev.amount ELSE 0 END),0)::text,
    'disposed',count(*) FILTER (WHERE ev.kind='disposal')>count(*) FILTER (WHERE ev.kind='reverse_disposal'))
  FROM public.accounting_fixed_asset_events ev JOIN public.accounting_journals j
    ON (j.tenant_id,j.entity_id,j.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
  WHERE ev.tenant_id=t AND ev.entity_id=e AND ev.asset_id=id_asset AND j.status='posted'
$$;
CREATE FUNCTION public.accounting_guard_fixed_asset_post() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
DECLARE ev public.accounting_fixed_asset_events%ROWTYPE; target public.accounting_fixed_asset_events%ROWTYPE;
  a public.accounting_fixed_assets%ROWTYPE; state jsonb; months integer; expected numeric; dt date;
BEGIN
  IF OLD.status<>'draft' OR NEW.status<>'posted' THEN RETURN NEW; END IF;
  SELECT * INTO ev FROM public.accounting_fixed_asset_events WHERE tenant_id=NEW.tenant_id
    AND entity_id=NEW.entity_id AND journal_id=NEW.id;
  IF NOT FOUND THEN
    IF NEW.reversal_of IS NOT NULL AND (EXISTS (SELECT 1 FROM public.accounting_fixed_asset_events
      WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.reversal_of)
      OR EXISTS (SELECT 1 FROM public.accounting_fixed_assets WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id
        AND status='approved' AND (basis_journal_id=NEW.reversal_of OR opening_journal_id=NEW.reversal_of))) THEN
      RAISE EXCEPTION 'Jurnal menjadi dasar register aset' USING ERRCODE='55000'; END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO a FROM public.accounting_fixed_assets WHERE tenant_id=ev.tenant_id AND entity_id=ev.entity_id AND id=ev.asset_id FOR UPDATE;
  IF NOT FOUND OR a.status<>'approved' THEN RAISE EXCEPTION 'Register belum disetujui' USING ERRCODE='55000'; END IF;
  PERFORM public.accounting_fixed_asset_validate(ev.tenant_id,ev.entity_id,ev.asset_id);
  state:=public.accounting_fixed_asset_state(ev.tenant_id,ev.entity_id,ev.asset_id);
  months:=(state->>'months')::integer;
  IF ev.kind='depreciation' THEN
    dt:=(a.starts_on+make_interval(months=>months+1)-interval '1 day')::date;
    expected:=floor((a.cost-a.residual-a.opening_accumulated)*(months+1)/a.remaining_months)
      -floor((a.cost-a.residual-a.opening_accumulated)*months/a.remaining_months);
    IF (state->>'disposed')::boolean OR months>=a.remaining_months OR ev.month_no<>months+1
      OR NEW.journal_date<>dt OR ev.amount<>expected OR expected<=0 THEN
      RAISE EXCEPTION 'Penyusutan tidak sesuai urutan atau nilai' USING ERRCODE='55000'; END IF;
  ELSIF ev.kind='disposal' THEN
    IF (state->>'disposed')::boolean OR ev.amount<>a.cost-a.residual-a.opening_accumulated-(state->>'depreciation')::numeric+a.residual
      OR NOT EXISTS (SELECT 1 FROM public.ga_facilities WHERE tenant_id=ev.tenant_id AND id=a.facility_id AND status='disposed')
      OR months<>least(a.remaining_months,greatest(0,((extract(year FROM NEW.journal_date)-extract(year FROM a.starts_on))*12
        +extract(month FROM NEW.journal_date)-extract(month FROM a.starts_on))::integer)) THEN
      RAISE EXCEPTION 'Selesaikan penyusutan sampai bulan sebelum pelepasan' USING ERRCODE='55000'; END IF;
  ELSE
    SELECT * INTO target FROM public.accounting_fixed_asset_events WHERE tenant_id=ev.tenant_id AND entity_id=ev.entity_id
      AND asset_id=ev.asset_id AND journal_id=ev.target_journal_id;
    IF NOT FOUND OR NEW.reversal_of IS DISTINCT FROM target.journal_id OR target.amount<>ev.amount
      OR (ev.kind='reverse_depreciation' AND (target.kind<>'depreciation' OR (state->>'disposed')::boolean OR target.month_no<>months))
      OR (ev.kind='reverse_disposal' AND (target.kind<>'disposal' OR NOT (state->>'disposed')::boolean))
      OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=ev.tenant_id AND entity_id=ev.entity_id
        AND id=target.journal_id AND status='posted' AND journal_date=NEW.journal_date) THEN
      RAISE EXCEPTION 'Pembalikan harus pada tanggal asal dan urutan terakhir' USING ERRCODE='55000'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_fixed_asset_post BEFORE UPDATE OF status ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_fixed_asset_post();

CREATE FUNCTION public.accounting_fixed_asset_snapshot(t uuid,actor uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,actor,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'facilities',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'code',f.asset_code,
      'cost',trunc(f.acquisition_value)::text,'status',f.status) ORDER BY f.asset_code) FROM public.ga_facilities f
      WHERE f.tenant_id=t AND f.acquisition_value>0),'[]'::jsonb),
    'basisLines',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.journal_date DESC,x.number DESC,x.line_no) FROM (
      SELECT l.journal_id,l.line_no,l.account_id,l.debit::text debit,l.credit::text credit,l.unit_id,l.fund_id,
        j.journal_date,j.number::text number,ac.name account_name
      FROM public.accounting_journal_lines l JOIN public.accounting_journals j
        ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
        JOIN public.accounting_accounts ac ON (ac.tenant_id,ac.entity_id,ac.id)=(l.tenant_id,l.entity_id,l.account_id)
      WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND ac.kind='asset'
        AND (l.debit>0 OR l.credit>0) ORDER BY j.journal_date DESC,j.number DESC,l.line_no LIMIT 500
    ) x),'[]'::jsonb),
    'assets',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object('cost',x.cost::text,'residual',x.residual::text,
      'opening_accumulated',x.opening_accumulated::text) ORDER BY x.code) FROM (
      SELECT a.*,f.name,f.asset_code code,f.status facility_status,public.accounting_fixed_asset_state(t,e,a.id) state,
        coalesce((SELECT jsonb_agg(jsonb_build_object('journalId',ev.journal_id,'kind',ev.kind,'monthNo',ev.month_no,
          'amount',ev.amount::text,'date',j.journal_date,'status',j.status,'createdBy',j.created_by) ORDER BY j.journal_date,j.number)
          FROM public.accounting_fixed_asset_events ev JOIN public.accounting_journals j
            ON (j.tenant_id,j.entity_id,j.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
          WHERE ev.tenant_id=t AND ev.entity_id=e AND ev.asset_id=a.id),'[]'::jsonb) events
      FROM public.accounting_fixed_assets a JOIN public.ga_facilities f ON (f.tenant_id,f.id)=(a.tenant_id,a.facility_id)
      WHERE a.tenant_id=t AND a.entity_id=e
    ) x),'[]'::jsonb));
END $$;

CREATE FUNCTION public.accounting_fixed_asset_mutate(t uuid,u uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; act text:=p->>'action'; obj uuid; j uuid; id_asset uuid;
  a public.accounting_fixed_assets%ROWTYPE; ev public.accounting_fixed_asset_events%ROWTYPE;
  prior public.accounting_requests%ROWTYPE; jr jsonb; result jsonb; st jsonb; m integer; dt date;
  n numeric; proceeds numeric; book numeric; lines jsonb; dim record; facility public.ga_facilities%ROWTYPE;
BEGIN
  PERFORM public.accounting_check_actor(t,u,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.accounting_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>u OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF act='create_register' THEN
    IF (p->>'residual')::numeric<>trunc((p->>'residual')::numeric)
      OR (p->>'openingAccumulated')::numeric<>trunc((p->>'openingAccumulated')::numeric) THEN
      RAISE EXCEPTION 'Nominal aset harus bilangan bulat' USING ERRCODE='23514'; END IF;
    SELECT * INTO facility FROM public.ga_facilities WHERE tenant_id=t AND id=(p->>'facilityId')::uuid FOR SHARE;
    IF NOT FOUND OR facility.status<>'active' OR facility.acquisition_value<=0 OR facility.acquisition_value<>trunc(facility.acquisition_value)
      OR facility.acquisition_value>99999999999999 THEN RAISE EXCEPTION 'Aset operasional tidak valid' USING ERRCODE='23514'; END IF;
    INSERT INTO public.accounting_fixed_assets(tenant_id,entity_id,facility_id,basis_journal_id,basis_line,opening_journal_id,opening_line,
      asset_account_id,accumulated_account_id,expense_account_id,cost,residual,opening_accumulated,starts_on,remaining_months,evidence,created_by)
    VALUES(t,e,facility.id,(p->>'basisJournalId')::uuid,(p->>'basisLine')::integer,nullif(p->>'openingJournalId','')::uuid,
      nullif(p->>'openingLine','')::integer,(p->>'assetAccountId')::uuid,(p->>'accumulatedAccountId')::uuid,
      (p->>'expenseAccountId')::uuid,facility.acquisition_value,(p->>'residual')::numeric,(p->>'openingAccumulated')::numeric,
      (p->>'startsOn')::date,(p->>'remainingMonths')::integer,btrim(p->>'evidence'),u) RETURNING id INTO obj;
    PERFORM public.accounting_fixed_asset_validate(t,e,obj);
  ELSE
    id_asset:=(p->>'assetId')::uuid;
    SELECT * INTO a FROM public.accounting_fixed_assets WHERE tenant_id=t AND entity_id=e AND id=id_asset FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Register aset tidak ditemukan' USING ERRCODE='P0002'; END IF;
    IF act='approve_register' THEN
      IF a.status<>'draft' OR a.created_by=u THEN RAISE EXCEPTION 'Register perlu disetujui pengguna lain' USING ERRCODE='55000'; END IF;
      PERFORM public.accounting_fixed_asset_validate(t,e,id_asset);
      UPDATE public.accounting_fixed_assets SET status='approved',approved_by=u,approved_at=now() WHERE tenant_id=t AND entity_id=e AND id=id_asset;
      obj:=id_asset;
    ELSIF act='discard_register' THEN
      IF a.status<>'draft' OR a.created_by<>u THEN RAISE EXCEPTION 'Rancangan register tidak tersedia' USING ERRCODE='55000'; END IF;
      DELETE FROM public.accounting_fixed_assets WHERE tenant_id=t AND entity_id=e AND id=id_asset; obj:=id_asset;
    ELSIF act='discard_draft' THEN
      SELECT * INTO ev FROM public.accounting_fixed_asset_events WHERE tenant_id=t AND entity_id=e AND asset_id=id_asset
        AND journal_id=(p->>'journalId')::uuid;
      IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e
        AND id=ev.journal_id AND status='draft' AND created_by=u) THEN
        RAISE EXCEPTION 'Rancangan aset tidak tersedia' USING ERRCODE='55000'; END IF;
      DELETE FROM public.accounting_fixed_asset_events WHERE tenant_id=t AND entity_id=e AND journal_id=ev.journal_id;
      PERFORM public.accounting_mutate(t,u,r,gen_random_uuid(),jsonb_build_object('action','discard_journal','entityId',e,'id',ev.journal_id));
      obj:=ev.journal_id;
    ELSE
      IF a.status<>'approved' OR EXISTS (SELECT 1 FROM public.accounting_fixed_asset_events x JOIN public.accounting_journals y
        ON (y.tenant_id,y.entity_id,y.id)=(x.tenant_id,x.entity_id,x.journal_id)
        WHERE x.tenant_id=t AND x.entity_id=e AND x.asset_id=id_asset AND y.status='draft') THEN
        RAISE EXCEPTION 'Register belum disetujui atau masih ada rancangan' USING ERRCODE='55000'; END IF;
      PERFORM public.accounting_fixed_asset_validate(t,e,id_asset);
      st:=public.accounting_fixed_asset_state(t,e,id_asset);
      m:=(st->>'months')::integer; n:=(st->>'depreciation')::numeric;
      SELECT unit_id,fund_id INTO dim FROM public.accounting_journal_lines WHERE tenant_id=t AND entity_id=e
        AND journal_id=a.basis_journal_id AND line_no=a.basis_line;
      IF act='depreciate' THEN
        IF (st->>'disposed')::boolean OR m>=a.remaining_months THEN RAISE EXCEPTION 'Aset tidak dapat disusutkan' USING ERRCODE='55000'; END IF;
        dt:=(a.starts_on+make_interval(months=>m+1)-interval '1 day')::date;
        n:=floor((a.cost-a.residual-a.opening_accumulated)*(m+1)/a.remaining_months)
          -floor((a.cost-a.residual-a.opening_accumulated)*m/a.remaining_months);
        IF n<=0 THEN RAISE EXCEPTION 'Nominal penyusutan bulan ini nol' USING ERRCODE='55000'; END IF;
        lines:=jsonb_build_array(jsonb_build_object('accountId',a.expense_account_id,'unitId',dim.unit_id,'fundId',dim.fund_id,'debit',n::text,'credit','0'),
          jsonb_build_object('accountId',a.accumulated_account_id,'unitId',dim.unit_id,'fundId',dim.fund_id,'debit','0','credit',n::text));
        jr:=public.accounting_mutate(t,u,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
          'date',dt,'description','Penyusutan aset '||a.facility_id::text,'kind','adjustment','lines',lines));
        obj:=(jr->>'id')::uuid;
        INSERT INTO public.accounting_fixed_asset_events VALUES(t,e,id_asset,obj,'depreciation',m+1,n,NULL);
      ELSIF act='dispose' THEN
        dt:=(p->>'date')::date; proceeds:=(p->>'proceeds')::numeric;
        book:=a.cost-a.opening_accumulated-n;
        IF dt IS NULL OR dt<a.starts_on OR proceeds IS NULL OR proceeds<0 OR proceeds<>trunc(proceeds) OR proceeds>99999999999999
          OR (st->>'disposed')::boolean OR NOT EXISTS (SELECT 1 FROM public.ga_facilities WHERE tenant_id=t AND id=a.facility_id AND status='disposed')
          OR m<>least(a.remaining_months,greatest(0,((extract(year FROM dt)-extract(year FROM a.starts_on))*12
            +extract(month FROM dt)-extract(month FROM a.starts_on))::integer)) THEN
          RAISE EXCEPTION 'Pelepasan atau penyusutan belum sesuai' USING ERRCODE='55000'; END IF;
        lines:='[]'::jsonb;
        IF a.opening_accumulated+n>0 THEN lines:=lines||jsonb_build_array(jsonb_build_object('accountId',a.accumulated_account_id,
          'unitId',dim.unit_id,'fundId',dim.fund_id,'debit',(a.opening_accumulated+n)::text,'credit','0')); END IF;
        IF proceeds>0 THEN
          IF NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(p->>'cashAccountId')::uuid
            AND kind='asset' AND active AND posting_allowed) THEN RAISE EXCEPTION 'Akun kas tidak valid' USING ERRCODE='23514'; END IF;
          lines:=lines||jsonb_build_array(jsonb_build_object('accountId',p->>'cashAccountId','unitId',dim.unit_id,'fundId',dim.fund_id,'debit',proceeds::text,'credit','0'));
        END IF;
        IF book>proceeds THEN
          IF NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(p->>'lossAccountId')::uuid
            AND kind='expense' AND active AND posting_allowed) THEN RAISE EXCEPTION 'Akun rugi tidak valid' USING ERRCODE='23514'; END IF;
          lines:=lines||jsonb_build_array(jsonb_build_object('accountId',p->>'lossAccountId','unitId',dim.unit_id,'fundId',dim.fund_id,'debit',(book-proceeds)::text,'credit','0'));
        ELSIF proceeds>book THEN
          IF NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=(p->>'gainAccountId')::uuid
            AND kind='income' AND active AND posting_allowed) THEN RAISE EXCEPTION 'Akun laba tidak valid' USING ERRCODE='23514'; END IF;
          lines:=lines||jsonb_build_array(jsonb_build_object('accountId',p->>'gainAccountId','unitId',dim.unit_id,'fundId',dim.fund_id,'debit','0','credit',(proceeds-book)::text));
        END IF;
        lines:=lines||jsonb_build_array(jsonb_build_object('accountId',a.asset_account_id,'unitId',dim.unit_id,'fundId',dim.fund_id,'debit','0','credit',a.cost::text));
        jr:=public.accounting_mutate(t,u,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
          'date',dt,'description','Pelepasan aset '||a.facility_id::text,'kind','adjustment','lines',lines));
        obj:=(jr->>'id')::uuid;
        INSERT INTO public.accounting_fixed_asset_events VALUES(t,e,id_asset,obj,'disposal',NULL,book,NULL);
      ELSIF act='reverse_event' THEN
        SELECT * INTO ev FROM public.accounting_fixed_asset_events WHERE tenant_id=t AND entity_id=e AND asset_id=id_asset
          AND journal_id=(p->>'journalId')::uuid AND kind IN ('depreciation','disposal');
        IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi asal tidak ditemukan' USING ERRCODE='55000'; END IF;
        SELECT journal_date INTO dt FROM public.accounting_journals WHERE tenant_id=t AND entity_id=e AND id=ev.journal_id AND status='posted';
        IF dt IS NULL THEN RAISE EXCEPTION 'Jurnal asal belum terposting' USING ERRCODE='55000'; END IF;
        jr:=public.accounting_mutate(t,u,r,gen_random_uuid(),jsonb_build_object('action','reverse_journal','entityId',e,
          'id',ev.journal_id,'date',dt,'description',coalesce(nullif(btrim(p->>'reason'),''),'Pembalikan aset')));
        obj:=(jr->>'id')::uuid;
        INSERT INTO public.accounting_fixed_asset_events VALUES(t,e,id_asset,obj,
          CASE ev.kind WHEN 'depreciation' THEN 'reverse_depreciation' ELSE 'reverse_disposal' END,ev.month_no,ev.amount,ev.journal_id);
      ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023'; END IF;
    END IF;
  END IF;
  result:=jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,u,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_guard_fixed_asset(), public.accounting_fixed_asset_validate(uuid,uuid,uuid),
  public.accounting_fixed_asset_state(uuid,uuid,uuid), public.accounting_guard_fixed_asset_post(),
  public.accounting_fixed_asset_snapshot(uuid,uuid,text,uuid), public.accounting_fixed_asset_mutate(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_fixed_asset_snapshot(uuid,uuid,text,uuid),
  public.accounting_fixed_asset_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
