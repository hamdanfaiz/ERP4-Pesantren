-- Additive accounting foundation. Operational finance_ledger remains unchanged.
BEGIN;

CREATE TABLE public.accounting_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  next_journal_number bigint NOT NULL DEFAULT 1 CHECK (next_journal_number > 0),
  UNIQUE (tenant_id, id), UNIQUE (tenant_id, code)
);
CREATE TABLE public.accounting_entity_units (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, unit_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, entity_id, unit_id),
  UNIQUE (tenant_id, unit_id),
  FOREIGN KEY (tenant_id, entity_id) REFERENCES public.accounting_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, unit_id) REFERENCES public.organization_units(tenant_id, id)
);
CREATE TABLE public.accounting_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  kind text NOT NULL CHECK (kind IN ('asset','liability','net_asset','income','expense')),
  normal_side text NOT NULL CHECK (normal_side IN ('debit','credit')),
  parent_id uuid, posting_allowed boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, entity_id, id), UNIQUE (tenant_id, entity_id, code),
  FOREIGN KEY (tenant_id, entity_id) REFERENCES public.accounting_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, entity_id, parent_id) REFERENCES public.accounting_accounts(tenant_id, entity_id, id),
  CHECK (parent_id IS DISTINCT FROM id)
);
CREATE TABLE public.accounting_funds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  restriction text NOT NULL CHECK (restriction IN ('unrestricted','external','unclassified')),
  terms text NOT NULL DEFAULT '' CHECK (length(terms) <= 2000),
  UNIQUE (tenant_id, entity_id, id), UNIQUE (tenant_id, entity_id, code),
  FOREIGN KEY (tenant_id, entity_id) REFERENCES public.accounting_entities(tenant_id, id),
  CHECK (restriction <> 'external' OR length(btrim(terms)) > 0)
);
CREATE TABLE public.accounting_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  starts_on date NOT NULL, ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  UNIQUE (tenant_id, entity_id, id), UNIQUE (tenant_id, entity_id, name),
  FOREIGN KEY (tenant_id, entity_id) REFERENCES public.accounting_entities(tenant_id, id),
  CHECK (ends_on >= starts_on)
);
CREATE TABLE public.accounting_journals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  period_id uuid NOT NULL, number bigint NOT NULL CHECK (number > 0), journal_date date NOT NULL,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 1000),
  kind text NOT NULL CHECK (kind IN ('general','opening','adjustment','reversal')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted')),
  created_by uuid NOT NULL, posted_by uuid, posted_at timestamptz, reversal_of uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, entity_id, id), UNIQUE (tenant_id, entity_id, number),
  UNIQUE (tenant_id, entity_id, reversal_of),
  FOREIGN KEY (tenant_id, entity_id, period_id) REFERENCES public.accounting_periods(tenant_id, entity_id, id),
  FOREIGN KEY (tenant_id, created_by) REFERENCES public.profiles(tenant_id, user_id),
  FOREIGN KEY (tenant_id, posted_by) REFERENCES public.profiles(tenant_id, user_id),
  FOREIGN KEY (tenant_id, entity_id, reversal_of) REFERENCES public.accounting_journals(tenant_id, entity_id, id),
  CHECK ((kind = 'reversal') = (reversal_of IS NOT NULL)),
  CHECK ((status = 'draft' AND posted_by IS NULL AND posted_at IS NULL) OR
         (status = 'posted' AND posted_by IS NOT NULL AND posted_at IS NOT NULL AND posted_by <> created_by))
);
CREATE TABLE public.accounting_journal_lines (
  tenant_id uuid NOT NULL, entity_id uuid NOT NULL, journal_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no > 0), account_id uuid NOT NULL, unit_id uuid, fund_id uuid,
  debit numeric(20,0) NOT NULL DEFAULT 0, credit numeric(20,0) NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, entity_id, journal_id, line_no),
  FOREIGN KEY (tenant_id, entity_id, journal_id) REFERENCES public.accounting_journals(tenant_id, entity_id, id),
  FOREIGN KEY (tenant_id, entity_id, account_id) REFERENCES public.accounting_accounts(tenant_id, entity_id, id),
  FOREIGN KEY (tenant_id, entity_id, unit_id) REFERENCES public.accounting_entity_units(tenant_id, entity_id, unit_id),
  FOREIGN KEY (tenant_id, entity_id, fund_id) REFERENCES public.accounting_funds(tenant_id, entity_id, id),
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX accounting_journals_period_idx ON public.accounting_journals(tenant_id, entity_id, period_id, status, journal_date);
CREATE INDEX accounting_lines_account_idx ON public.accounting_journal_lines(tenant_id, entity_id, account_id);
CREATE TABLE public.accounting_requests (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id), request_id uuid NOT NULL,
  actor_id uuid NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (tenant_id, request_id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES public.profiles(tenant_id, user_id)
);

-- The service API is the only application entry point. No direct client table access.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['accounting_entities','accounting_entity_units','accounting_accounts',
    'accounting_funds','accounting_periods','accounting_journals','accounting_journal_lines','accounting_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);
  END LOOP;
END $$;

CREATE FUNCTION public.accounting_guard_line() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM public.accounting_journals
    WHERE tenant_id = OLD.tenant_id AND entity_id = OLD.entity_id AND id = OLD.journal_id AND status = 'posted') THEN
    RAISE EXCEPTION 'Jurnal terposting tidak dapat diubah' USING ERRCODE = '55000';
  END IF;
  IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM public.accounting_journals
    WHERE tenant_id = NEW.tenant_id AND entity_id = NEW.entity_id AND id = NEW.journal_id AND status = 'posted') THEN
    RAISE EXCEPTION 'Jurnal terposting tidak dapat diubah' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_line BEFORE INSERT OR UPDATE OR DELETE ON public.accounting_journal_lines
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_line();

CREATE FUNCTION public.accounting_guard_journal() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
DECLARE d numeric; c numeric; n bigint;
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.status = 'posted' THEN
    RAISE EXCEPTION 'Jurnal terposting tidak dapat diubah' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'INSERT' AND NEW.status <> 'draft' THEN
    RAISE EXCEPTION 'Jurnal harus dimulai sebagai rancangan' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.accounting_periods p WHERE p.tenant_id = NEW.tenant_id
    AND p.entity_id = NEW.entity_id AND p.id = NEW.period_id AND p.status = 'open'
    AND NEW.journal_date BETWEEN p.starts_on AND p.ends_on) THEN
    RAISE EXCEPTION 'Tanggal jurnal harus berada pada periode terbuka' USING ERRCODE = '55000';
  END IF;
  IF NEW.status = 'posted' THEN
    SELECT count(*), coalesce(sum(debit),0), coalesce(sum(credit),0) INTO n,d,c
    FROM public.accounting_journal_lines WHERE tenant_id = NEW.tenant_id AND entity_id = NEW.entity_id AND journal_id = NEW.id;
    IF n < 2 OR d <= 0 OR d <> c THEN RAISE EXCEPTION 'Debit dan kredit harus seimbang' USING ERRCODE = '23514'; END IF;
    IF EXISTS (SELECT 1 FROM public.accounting_journal_lines l JOIN public.accounting_accounts a
      ON (a.tenant_id,a.entity_id,a.id) = (l.tenant_id,l.entity_id,l.account_id)
      WHERE l.tenant_id = NEW.tenant_id AND l.entity_id = NEW.entity_id AND l.journal_id = NEW.id
      AND (NOT a.active OR NOT a.posting_allowed)) THEN
      RAISE EXCEPTION 'Akun tidak dapat menerima posting' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accounting_guard_journal BEFORE INSERT OR UPDATE OR DELETE ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.accounting_guard_journal();

CREATE FUNCTION public.accounting_check_actor(p_tenant uuid, p_actor uuid, p_role text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_role NOT IN ('admin','super_admin') OR p_role IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.tenants t ON t.id = p.tenant_id
    WHERE p.tenant_id = p_tenant AND p.user_id = p_actor AND p.status = 'active'
      AND lower(btrim(p.role::text)) = p_role AND t.status = 'active'
  ) THEN RAISE EXCEPTION 'Akses akuntansi ditolak' USING ERRCODE = '42501'; END IF;
END $$;

CREATE FUNCTION public.accounting_mutate(p_tenant uuid, p_actor uuid, p_role text, p_request uuid, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE act text := p_payload->>'action'; ent uuid; obj uuid; par uuid; per uuid; j uuid;
  r public.accounting_requests%ROWTYPE; n bigint; line jsonb; idx integer := 0;
  d text; c text; result jsonb; original public.accounting_journals%ROWTYPE;
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF p_request IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant::text, 71342));
  SELECT * INTO r FROM public.accounting_requests WHERE tenant_id = p_tenant AND request_id = p_request;
  IF FOUND THEN
    IF r.actor_id <> p_actor OR r.payload <> p_payload THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE = '23505'; END IF;
    RETURN r.result || jsonb_build_object('alreadyApplied',true);
  END IF;
  ent := nullif(p_payload->>'entityId','')::uuid;
  IF act <> 'create_entity' AND NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=p_tenant AND id=ent) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  CASE act
  WHEN 'create_entity' THEN
    INSERT INTO public.accounting_entities(tenant_id,code,name) VALUES(p_tenant,btrim(p_payload->>'code'),btrim(p_payload->>'name')) RETURNING id INTO obj;
  WHEN 'link_unit' THEN
    INSERT INTO public.accounting_entity_units VALUES(p_tenant,ent,(p_payload->>'unitId')::uuid);
    obj := (p_payload->>'unitId')::uuid;
  WHEN 'create_account' THEN
    par := nullif(p_payload->>'parentId','')::uuid;
    IF par IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=p_tenant AND entity_id=ent
      AND id=par AND NOT posting_allowed AND active AND kind=p_payload->>'kind') THEN
      RAISE EXCEPTION 'Akun induk tidak valid' USING ERRCODE = '23514'; END IF;
    INSERT INTO public.accounting_accounts(tenant_id,entity_id,code,name,kind,normal_side,parent_id,posting_allowed)
      VALUES(p_tenant,ent,btrim(p_payload->>'code'),btrim(p_payload->>'name'),p_payload->>'kind',p_payload->>'normalSide',par,
        coalesce((p_payload->>'postingAllowed')::boolean,false)) RETURNING id INTO obj;
  WHEN 'set_account_active' THEN
    UPDATE public.accounting_accounts SET active=(p_payload->>'active')::boolean
      WHERE tenant_id=p_tenant AND entity_id=ent AND id=(p_payload->>'id')::uuid RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Akun tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  WHEN 'create_fund' THEN
    INSERT INTO public.accounting_funds(tenant_id,entity_id,code,name,restriction,terms)
      VALUES(p_tenant,ent,btrim(p_payload->>'code'),btrim(p_payload->>'name'),p_payload->>'restriction',coalesce(p_payload->>'terms','')) RETURNING id INTO obj;
  WHEN 'create_period' THEN
    IF EXISTS (SELECT 1 FROM public.accounting_periods WHERE tenant_id=p_tenant AND entity_id=ent
      AND starts_on <= (p_payload->>'endsOn')::date AND ends_on >= (p_payload->>'startsOn')::date) THEN
      RAISE EXCEPTION 'Periode bertumpang tindih' USING ERRCODE = '23514'; END IF;
    INSERT INTO public.accounting_periods(tenant_id,entity_id,name,starts_on,ends_on)
      VALUES(p_tenant,ent,btrim(p_payload->>'name'),(p_payload->>'startsOn')::date,(p_payload->>'endsOn')::date) RETURNING id INTO obj;
  WHEN 'close_period', 'reopen_period' THEN
    IF length(btrim(coalesce(p_payload->>'reason',''))) < 3 THEN RAISE EXCEPTION 'Alasan perubahan periode diperlukan' USING ERRCODE = '22023'; END IF;
    per := (p_payload->>'id')::uuid;
    IF act='close_period' AND EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent AND period_id=per AND status='draft') THEN
      RAISE EXCEPTION 'Selesaikan jurnal rancangan sebelum menutup periode' USING ERRCODE = '55000'; END IF;
    UPDATE public.accounting_periods SET status=CASE WHEN act='close_period' THEN 'closed' ELSE 'open' END
      WHERE tenant_id=p_tenant AND entity_id=ent AND id=per AND status=CASE WHEN act='close_period' THEN 'open' ELSE 'closed' END RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Status periode tidak sesuai' USING ERRCODE = '55000'; END IF;
  WHEN 'create_journal', 'reverse_journal' THEN
    SELECT id INTO per FROM public.accounting_periods WHERE tenant_id=p_tenant AND entity_id=ent AND status='open'
      AND (p_payload->>'date')::date BETWEEN starts_on AND ends_on;
    IF per IS NULL THEN RAISE EXCEPTION 'Periode terbuka tidak ditemukan' USING ERRCODE = '55000'; END IF;
    IF act='reverse_journal' THEN
      SELECT * INTO original FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent
        AND id=(p_payload->>'id')::uuid AND status='posted' AND kind <> 'reversal';
      IF NOT FOUND THEN RAISE EXCEPTION 'Jurnal asal tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
    ELSIF coalesce(p_payload->>'kind','general') NOT IN ('general','opening','adjustment') THEN
      RAISE EXCEPTION 'Jenis jurnal tidak valid' USING ERRCODE = '22023';
    END IF;
    UPDATE public.accounting_entities SET next_journal_number=next_journal_number+1 WHERE tenant_id=p_tenant AND id=ent
      RETURNING next_journal_number-1 INTO n;
    INSERT INTO public.accounting_journals(tenant_id,entity_id,period_id,number,journal_date,description,kind,created_by,reversal_of)
      VALUES(p_tenant,ent,per,n,(p_payload->>'date')::date,btrim(p_payload->>'description'),
        CASE WHEN act='reverse_journal' THEN 'reversal' ELSE coalesce(p_payload->>'kind','general') END,p_actor,
        CASE WHEN act='reverse_journal' THEN original.id ELSE NULL END) RETURNING id INTO j;
    IF act='reverse_journal' THEN
      INSERT INTO public.accounting_journal_lines(tenant_id,entity_id,journal_id,line_no,account_id,unit_id,fund_id,debit,credit)
        SELECT p_tenant,ent,j,line_no,account_id,unit_id,fund_id,credit,debit FROM public.accounting_journal_lines
        WHERE tenant_id=p_tenant AND entity_id=ent AND journal_id=original.id;
    ELSE
      IF jsonb_typeof(p_payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'lines') NOT BETWEEN 2 AND 100 THEN
        RAISE EXCEPTION 'Jurnal memerlukan 2–100 baris' USING ERRCODE = '22023'; END IF;
      FOR line IN SELECT value FROM jsonb_array_elements(p_payload->'lines') LOOP
        idx := idx+1; d := coalesce(line->>'debit','0'); c := coalesce(line->>'credit','0');
        IF d !~ '^[0-9]{1,14}$' OR c !~ '^[0-9]{1,14}$' THEN RAISE EXCEPTION 'Nominal tidak valid' USING ERRCODE = '22023'; END IF;
        INSERT INTO public.accounting_journal_lines VALUES(p_tenant,ent,j,idx,(line->>'accountId')::uuid,
          nullif(line->>'unitId','')::uuid,nullif(line->>'fundId','')::uuid,d::numeric,c::numeric);
      END LOOP;
    END IF;
    IF (SELECT sum(debit) <> sum(credit) OR sum(debit) <= 0 FROM public.accounting_journal_lines
      WHERE tenant_id=p_tenant AND entity_id=ent AND journal_id=j) THEN
      RAISE EXCEPTION 'Debit dan kredit harus seimbang' USING ERRCODE = '23514'; END IF;
    obj := j;
  WHEN 'post_journal' THEN
    UPDATE public.accounting_journals SET status='posted', posted_by=p_actor, posted_at=now()
      WHERE tenant_id=p_tenant AND entity_id=ent AND id=(p_payload->>'id')::uuid AND status='draft' AND created_by<>p_actor
      RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Jurnal tidak tersedia atau harus disetujui pengguna lain' USING ERRCODE = '55000'; END IF;
  WHEN 'discard_journal' THEN
    SELECT id INTO obj FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent
      AND id=(p_payload->>'id')::uuid AND status='draft' AND created_by=p_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Rancangan tidak tersedia untuk dibatalkan' USING ERRCODE = '55000'; END IF;
    DELETE FROM public.accounting_journal_lines WHERE tenant_id=p_tenant AND entity_id=ent AND journal_id=obj;
    DELETE FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=ent AND id=obj;
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE = '22023';
  END CASE;
  result := jsonb_build_object('success',true,'id',obj,'alreadyApplied',false);
  INSERT INTO public.accounting_requests VALUES(p_tenant,p_request,p_actor,p_payload,result,now());
  RETURN result;
END $$;

CREATE FUNCTION public.accounting_snapshot(p_tenant uuid, p_actor uuid, p_role text, p_entity uuid, p_period uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF p_entity IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=p_tenant AND id=p_entity) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object(
    'entities',coalesce((SELECT jsonb_agg(to_jsonb(e)-'next_journal_number' ORDER BY e.code) FROM public.accounting_entities e WHERE tenant_id=p_tenant),'[]'::jsonb),
    'units',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'code',u.code,'entityId',m.entity_id) ORDER BY u.code)
      FROM public.organization_units u LEFT JOIN public.accounting_entity_units m ON (m.tenant_id,m.unit_id)=(u.tenant_id,u.id)
      WHERE u.tenant_id=p_tenant AND u.status='active'),'[]'::jsonb),
    'accounts',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.code) FROM public.accounting_accounts a WHERE tenant_id=p_tenant AND entity_id=p_entity),'[]'::jsonb),
    'funds',coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.code) FROM public.accounting_funds f WHERE tenant_id=p_tenant AND entity_id=p_entity),'[]'::jsonb),
    'periods',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.starts_on DESC) FROM public.accounting_periods p WHERE tenant_id=p_tenant AND entity_id=p_entity),'[]'::jsonb),
    'journals',coalesce((SELECT jsonb_agg(to_jsonb(j) || jsonb_build_object('number',j.number::text) ORDER BY j.journal_date DESC,j.number DESC)
      FROM (SELECT * FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=p_entity
        AND (p_period IS NULL OR period_id=p_period) ORDER BY journal_date DESC,number DESC LIMIT 200) j),'[]'::jsonb),
    'trialBalance',coalesce((SELECT jsonb_agg(jsonb_build_object('accountId',a.id,'code',a.code,'name',a.name,
      'debit',greatest(s.d-s.c,0)::text,'credit',greatest(s.c-s.d,0)::text) ORDER BY a.code) FROM (
        SELECT l.account_id,sum(l.debit) d,sum(l.credit) c FROM public.accounting_journal_lines l
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
        WHERE l.tenant_id=p_tenant AND l.entity_id=p_entity AND j.status='posted' AND (p_period IS NULL OR j.period_id=p_period)
        GROUP BY l.account_id) s JOIN public.accounting_accounts a ON a.id=s.account_id),'[]'::jsonb)
  );
END $$;

CREATE FUNCTION public.accounting_account_ledger(p_tenant uuid, p_actor uuid, p_role text,
  p_entity uuid, p_account uuid, p_period uuid, p_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF p_offset IS NULL OR p_offset < 0 OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts
    WHERE tenant_id=p_tenant AND entity_id=p_entity AND id=p_account) THEN
    RAISE EXCEPTION 'Akun atau halaman tidak valid' USING ERRCODE = '22023'; END IF;
  RETURN (SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('number',x.number::text)
      ORDER BY x.journal_date,x.number,x.line_no),'[]'::jsonb))
    FROM (SELECT j.id AS journal_id,j.journal_date,j.number,j.description,l.line_no,
      l.debit::text AS debit,l.credit::text AS credit,l.unit_id,l.fund_id
      FROM public.accounting_journal_lines l JOIN public.accounting_journals j
        ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
      WHERE l.tenant_id=p_tenant AND l.entity_id=p_entity AND l.account_id=p_account AND j.status='posted'
        AND (p_period IS NULL OR j.period_id=p_period)
      ORDER BY j.journal_date,j.number,l.line_no LIMIT 100 OFFSET p_offset) x);
END $$;

-- Read-only scenario preview. Recognition and account selection are explicit;
-- no operational bill or journal is written by this function.
CREATE FUNCTION public.accounting_spp_preview(p_tenant uuid, p_actor uuid, p_role text, p_entity uuid,
  p_bill uuid, p_event text, p_amount text, p_debit uuid, p_credit uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE b public.finance_bills%ROWTYPE; debit_kind text; credit_kind text; n numeric;
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=p_tenant AND id=p_entity) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF p_bill IS NULL THEN
    RETURN jsonb_build_object('bills',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.bill_date DESC,x.id)
      FROM (SELECT f.id,f.fee_type,f.period,f.bill_date,trunc(f.amount)::text AS amount FROM public.finance_bills f
        JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
        WHERE f.tenant_id=p_tenant AND u.entity_id=p_entity AND f.payment_type='tuition'
        ORDER BY f.bill_date DESC,f.id LIMIT 100) x),'[]'::jsonb));
  END IF;
  SELECT f.* INTO b FROM public.finance_bills f JOIN public.accounting_entity_units u
    ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
    WHERE f.tenant_id=p_tenant AND f.id=p_bill AND u.entity_id=p_entity AND f.payment_type='tuition';
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan pendidikan tidak terhubung ke badan hukum' USING ERRCODE='P0002'; END IF;
  CASE p_event
    WHEN 'accrual' THEN debit_kind := 'asset'; credit_kind := 'income';
    WHEN 'settlement' THEN debit_kind := 'asset'; credit_kind := 'asset';
    WHEN 'advance' THEN debit_kind := 'asset'; credit_kind := 'liability';
    WHEN 'recognition_advance' THEN debit_kind := 'liability'; credit_kind := 'income';
    ELSE RAISE EXCEPTION 'Skenario tidak valid' USING ERRCODE='22023';
  END CASE;
  IF p_amount IS NULL OR p_amount !~ '^[0-9]{1,14}$' THEN
    RAISE EXCEPTION 'Nominal tidak valid' USING ERRCODE='22023'; END IF;
  n := p_amount::numeric;
  IF n <= 0 OR n > b.amount OR p_debit IS NOT DISTINCT FROM p_credit OR NOT EXISTS (
    SELECT 1 FROM public.accounting_accounts WHERE tenant_id=p_tenant AND entity_id=p_entity
      AND id=p_debit AND kind=debit_kind AND active AND posting_allowed
  ) OR NOT EXISTS (SELECT 1 FROM public.accounting_accounts WHERE tenant_id=p_tenant AND entity_id=p_entity
      AND id=p_credit AND kind=credit_kind AND active AND posting_allowed) THEN
    RAISE EXCEPTION 'Akun atau nominal skenario tidak valid' USING ERRCODE='23514'; END IF;
  RETURN jsonb_build_object('previewOnly',true,'billId',b.id,'event',p_event,'unitId',b.organization_unit_id,
    'lines',jsonb_build_array(jsonb_build_object('accountId',p_debit,'debit',n::text,'credit','0'),
                             jsonb_build_object('accountId',p_credit,'debit','0','credit',n::text)));
END $$;

CREATE FUNCTION public.accounting_journal_detail(p_tenant uuid, p_actor uuid, p_role text, p_entity uuid, p_journal uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM public.accounting_check_actor(p_tenant,p_actor,p_role);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_journals WHERE tenant_id=p_tenant AND entity_id=p_entity AND id=p_journal) THEN
    RAISE EXCEPTION 'Jurnal tidak ditemukan' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('lines',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'lineNo',l.line_no,'accountId',l.account_id,'code',a.code,'name',a.name,'unitId',l.unit_id,
    'fundId',l.fund_id,'debit',l.debit::text,'credit',l.credit::text) ORDER BY l.line_no)
    FROM public.accounting_journal_lines l JOIN public.accounting_accounts a
      ON (a.tenant_id,a.entity_id,a.id)=(l.tenant_id,l.entity_id,l.account_id)
    WHERE l.tenant_id=p_tenant AND l.entity_id=p_entity AND l.journal_id=p_journal),'[]'::jsonb));
END $$;

REVOKE ALL ON FUNCTION public.accounting_guard_line(), public.accounting_guard_journal(), public.accounting_check_actor(uuid,uuid,text),
  public.accounting_mutate(uuid,uuid,text,uuid,jsonb), public.accounting_snapshot(uuid,uuid,text,uuid,uuid),
  public.accounting_account_ledger(uuid,uuid,text,uuid,uuid,uuid,integer),
  public.accounting_spp_preview(uuid,uuid,text,uuid,uuid,text,text,uuid,uuid),
  public.accounting_journal_detail(uuid,uuid,text,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accounting_mutate(uuid,uuid,text,uuid,jsonb), public.accounting_snapshot(uuid,uuid,text,uuid,uuid),
  public.accounting_account_ledger(uuid,uuid,text,uuid,uuid,uuid,integer),
  public.accounting_spp_preview(uuid,uuid,text,uuid,uuid,text,text,uuid,uuid),
  public.accounting_journal_detail(uuid,uuid,text,uuid,uuid) TO service_role;
COMMIT;
