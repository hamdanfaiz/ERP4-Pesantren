-- Student deposits are liabilities. Approved movements post through the existing ledger.
BEGIN;
CREATE TABLE public.student_savings_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  cash_account_id uuid NOT NULL, liability_account_id uuid NOT NULL,
  minimum_balance numeric(14,0) NOT NULL DEFAULT 0 CHECK (minimum_balance >= 0),
  withdrawal_months integer[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  created_by uuid NOT NULL, approved_by uuid, approved_at timestamptz,
  UNIQUE (tenant_id,id), UNIQUE (tenant_id,entity_id,id), UNIQUE (tenant_id,entity_id,code),
  FOREIGN KEY (tenant_id,entity_id,cash_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,entity_id,liability_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,approved_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK (cash_account_id<>liability_account_id),
  CHECK (withdrawal_months <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]),
  CHECK ((status='draft' AND approved_by IS NULL AND approved_at IS NULL) OR
    (status='approved' AND approved_by IS NOT NULL AND approved_by<>created_by AND approved_at IS NOT NULL))
);
CREATE TABLE public.student_savings_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL,
  program_id uuid NOT NULL, student_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('deposit','withdrawal')),
  amount numeric(14,0) NOT NULL CHECK (amount>0), reference text NOT NULL CHECK (length(btrim(reference)) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_by uuid NOT NULL, creator_role text NOT NULL CHECK (creator_role IN ('admin','super_admin')),
  reviewed_by uuid, reviewed_at timestamptz, journal_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,entity_id,journal_id),
  FOREIGN KEY (tenant_id,entity_id,program_id) REFERENCES public.student_savings_programs(tenant_id,entity_id,id),
  FOREIGN KEY (tenant_id,student_id) REFERENCES public.students(tenant_id,id),
  FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,reviewed_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY (tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  CHECK ((status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND journal_id IS NULL) OR
    (status='approved' AND reviewed_by IS NOT NULL AND reviewed_by<>created_by AND reviewed_at IS NOT NULL AND journal_id IS NOT NULL) OR
    (status='rejected' AND reviewed_by IS NOT NULL AND reviewed_by<>created_by AND reviewed_at IS NOT NULL AND journal_id IS NULL))
);
CREATE INDEX student_savings_balance ON public.student_savings_movements(tenant_id,entity_id,program_id,student_id) WHERE status='approved';
CREATE TABLE public.student_savings_requests (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id), request_id uuid NOT NULL, actor_id uuid NOT NULL,
  payload jsonb NOT NULL, result jsonb NOT NULL, PRIMARY KEY(tenant_id,request_id)
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['student_savings_programs','student_savings_movements','student_savings_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;
CREATE FUNCTION public.student_savings_accounts_valid(t uuid,e uuid,c uuid,l uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
  SELECT EXISTS(SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=c
    AND kind='asset' AND normal_side='debit' AND active AND posting_allowed)
  AND EXISTS(SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=l
    AND kind='liability' AND normal_side='credit' AND active AND posting_allowed)
$$;
CREATE FUNCTION public.student_savings_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='DELETE' OR OLD.status IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Catatan tabungan tidak dapat diubah' USING ERRCODE='55000';
  END IF;
  IF TG_TABLE_NAME='student_savings_programs' THEN
    IF (to_jsonb(NEW)-ARRAY['status','approved_by','approved_at']) IS DISTINCT FROM
       (to_jsonb(OLD)-ARRAY['status','approved_by','approved_at']) THEN
      RAISE EXCEPTION 'Konfigurasi tabungan tidak dapat diubah' USING ERRCODE='55000'; END IF;
  ELSE
    IF (to_jsonb(NEW)-ARRAY['status','reviewed_by','reviewed_at','journal_id']) IS DISTINCT FROM
       (to_jsonb(OLD)-ARRAY['status','reviewed_by','reviewed_at','journal_id']) THEN
      RAISE EXCEPTION 'Permintaan tabungan tidak dapat diubah' USING ERRCODE='55000'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_savings_program_guard BEFORE UPDATE OR DELETE ON public.student_savings_programs
  FOR EACH ROW EXECUTE FUNCTION public.student_savings_guard();
CREATE TRIGGER student_savings_movement_guard BEFORE UPDATE OR DELETE ON public.student_savings_movements
  FOR EACH ROW EXECUTE FUNCTION public.student_savings_guard();
CREATE FUNCTION public.student_savings_journal_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.reversal_of IS NOT NULL AND EXISTS(SELECT 1 FROM public.student_savings_movements
    WHERE tenant_id=NEW.tenant_id AND entity_id=NEW.entity_id AND journal_id=NEW.reversal_of) THEN
    RAISE EXCEPTION 'Gunakan transaksi tabungan berlawanan untuk koreksi jurnal' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_savings_journal_guard BEFORE INSERT ON public.accounting_journals
  FOR EACH ROW EXECUTE FUNCTION public.student_savings_journal_guard();
CREATE FUNCTION public.student_savings_snapshot(t uuid,a uuid,r text,e uuid,off integer DEFAULT 0,search text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF off<0 OR off>2147483547 OR NOT EXISTS(SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum atau halaman tidak valid' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object(
    'programs',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.code) FROM public.student_savings_programs p WHERE tenant_id=t AND entity_id=e),'[]'::jsonb),
    'movements',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC,m.id) FROM (
      SELECT x.*,s.name student_name,s.nis FROM public.student_savings_movements x
      JOIN public.students s ON (s.tenant_id,s.id)=(x.tenant_id,x.student_id)
      WHERE x.tenant_id=t AND x.entity_id=e ORDER BY x.created_at DESC,x.id LIMIT 101 OFFSET off) m),'[]'::jsonb),
    'balances',coalesce((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.student_name,b.program_id) FROM (
      SELECT x.program_id,x.student_id,s.name student_name,s.nis,
        sum(CASE WHEN x.kind='deposit' THEN x.amount ELSE -x.amount END)::text balance
      FROM public.student_savings_movements x JOIN public.students s ON (s.tenant_id,s.id)=(x.tenant_id,x.student_id)
      WHERE x.tenant_id=t AND x.entity_id=e AND x.status='approved'
      GROUP BY x.program_id,x.student_id,s.name,s.nis ORDER BY s.name,x.program_id LIMIT 101 OFFSET off) b),'[]'::jsonb),
    'students',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.name) FROM (
      SELECT id,name,nis FROM public.students WHERE tenant_id=t AND lower(status)='active' AND length(btrim(search)) BETWEEN 2 AND 100
      AND (position(lower(btrim(search)) in lower(name))>0 OR position(lower(btrim(search)) in lower(nis))>0)
      ORDER BY name LIMIT 50) s),'[]'::jsonb));
END $$;
CREATE FUNCTION public.student_savings_mutate(t uuid,a uuid,r text,req uuid,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(p->>'entityId')::uuid; act text:=p->>'action'; obj uuid; j uuid; result jsonb;
  prior public.student_savings_requests%ROWTYPE; pr public.student_savings_programs%ROWTYPE;
  m public.student_savings_movements%ROWTYPE; balance numeric; amt text; jr jsonb; dt date:=(now() AT TIME ZONE 'Asia/Jakarta')::date;
  months integer[];
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Permintaan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,71342));
  SELECT * INTO prior FROM public.student_savings_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload<>p THEN RAISE EXCEPTION 'Kode permintaan telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN prior.result||jsonb_build_object('alreadyApplied',true);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  CASE act
  WHEN 'create_program' THEN
    IF NOT public.student_savings_accounts_valid(t,e,(p->>'cashAccountId')::uuid,(p->>'liabilityAccountId')::uuid)
      OR coalesce(p->>'minimumBalance','0') !~ '^[0-9]{1,14}$'
      OR jsonb_typeof(coalesce(p->'withdrawalMonths','[]'::jsonb))<>'array' THEN
      RAISE EXCEPTION 'Pengaturan tabungan tidak valid' USING ERRCODE='23514'; END IF;
    SELECT coalesce(array_agg(value::integer),'{}'::integer[]) INTO months FROM jsonb_array_elements_text(coalesce(p->'withdrawalMonths','[]'::jsonb));
    INSERT INTO public.student_savings_programs(tenant_id,entity_id,code,name,cash_account_id,liability_account_id,minimum_balance,withdrawal_months,created_by)
      VALUES(t,e,btrim(p->>'code'),btrim(p->>'name'),(p->>'cashAccountId')::uuid,(p->>'liabilityAccountId')::uuid,
        coalesce(p->>'minimumBalance','0')::numeric,months,a) RETURNING id INTO obj;
  WHEN 'approve_program' THEN
    UPDATE public.student_savings_programs SET status='approved',approved_by=a,approved_at=now()
      WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid AND status='draft' AND created_by<>a
      AND public.student_savings_accounts_valid(t,e,cash_account_id,liability_account_id) RETURNING id INTO obj;
    IF NOT FOUND THEN RAISE EXCEPTION 'Program memerlukan persetujuan pengguna lain dan akun aktif' USING ERRCODE='55000'; END IF;
  WHEN 'request' THEN
    SELECT * INTO pr FROM public.student_savings_programs WHERE tenant_id=t AND entity_id=e AND id=(p->>'programId')::uuid AND status='approved';
    amt:=p->>'amount';
    IF NOT FOUND OR amt IS NULL OR amt !~ '^[0-9]{1,14}$' OR amt::numeric<=0
      OR NOT EXISTS(SELECT 1 FROM public.students WHERE tenant_id=t AND id=(p->>'studentId')::uuid AND lower(status)='active') THEN
      RAISE EXCEPTION 'Program, santri atau nominal tidak valid' USING ERRCODE='23514'; END IF;
    INSERT INTO public.student_savings_movements(tenant_id,entity_id,program_id,student_id,kind,amount,reference,created_by,creator_role)
      VALUES(t,e,pr.id,(p->>'studentId')::uuid,p->>'kind',amt::numeric,btrim(p->>'reference'),a,r) RETURNING id INTO obj;
  WHEN 'approve', 'reject' THEN
    SELECT * INTO m FROM public.student_savings_movements WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid AND status='pending';
    IF NOT FOUND OR m.created_by=a THEN RAISE EXCEPTION 'Permintaan memerlukan pemeriksa lain' USING ERRCODE='55000'; END IF;
    IF act='approve' THEN
      SELECT * INTO pr FROM public.student_savings_programs WHERE tenant_id=t AND entity_id=e AND id=m.program_id AND status='approved';
      IF NOT FOUND OR NOT public.student_savings_accounts_valid(t,e,pr.cash_account_id,pr.liability_account_id) THEN
        RAISE EXCEPTION 'Akun tabungan belum aktif' USING ERRCODE='55000'; END IF;
      IF m.kind='withdrawal' THEN
        SELECT coalesce(sum(CASE WHEN kind='deposit' THEN amount ELSE -amount END),0) INTO balance
          FROM public.student_savings_movements WHERE tenant_id=t AND entity_id=e AND program_id=m.program_id
          AND student_id=m.student_id AND status='approved';
        IF balance-m.amount<pr.minimum_balance OR (cardinality(pr.withdrawal_months)>0 AND NOT extract(month FROM dt)::integer=ANY(pr.withdrawal_months)) THEN
          RAISE EXCEPTION 'Saldo minimum atau jadwal penarikan tidak terpenuhi' USING ERRCODE='55000'; END IF;
      END IF;
      jr:=public.accounting_mutate(t,m.created_by,m.creator_role,gen_random_uuid(),jsonb_build_object(
        'action','create_journal','entityId',e,'date',dt,'description','Tabungan santri '||m.id::text,
        'lines',jsonb_build_array(
          jsonb_build_object('accountId',CASE WHEN m.kind='deposit' THEN pr.cash_account_id ELSE pr.liability_account_id END,'debit',m.amount::text,'credit','0'),
          jsonb_build_object('accountId',CASE WHEN m.kind='deposit' THEN pr.liability_account_id ELSE pr.cash_account_id END,'debit','0','credit',m.amount::text))));
      j:=(jr->>'id')::uuid;
      PERFORM public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
    END IF;
    UPDATE public.student_savings_movements SET status=CASE WHEN act='approve' THEN 'approved' ELSE 'rejected' END,
      reviewed_by=a,reviewed_at=now(),journal_id=j WHERE tenant_id=t AND entity_id=e AND id=m.id RETURNING id INTO obj;
  ELSE RAISE EXCEPTION 'Tindakan tidak dikenal' USING ERRCODE='22023'; END CASE;
  result:=jsonb_build_object('success',true,'id',obj,'journalId',j,'alreadyApplied',false);
  INSERT INTO public.student_savings_requests VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.student_savings_accounts_valid(uuid,uuid,uuid,uuid),public.student_savings_guard(),
  public.student_savings_journal_guard(),public.student_savings_snapshot(uuid,uuid,text,uuid,integer,text),
  public.student_savings_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.student_savings_snapshot(uuid,uuid,text,uuid,integer,text),
  public.student_savings_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
