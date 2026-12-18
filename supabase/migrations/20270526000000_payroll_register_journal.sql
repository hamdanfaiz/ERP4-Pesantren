-- Reviewed payroll register. Tax and deduction amounts are supplied by payroll staff.
BEGIN;
CREATE TABLE public.payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, entity_id uuid NOT NULL, unit_id uuid NOT NULL,
  month date NOT NULL CHECK (extract(day FROM month)=1),
  expense_account_id uuid NOT NULL, payable_account_id uuid NOT NULL, tax_account_id uuid NOT NULL, deduction_account_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_by uuid NOT NULL, reviewed_by uuid, reviewed_at timestamptz, review_note text, journal_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(tenant_id,id),
  FOREIGN KEY(tenant_id,entity_id,unit_id) REFERENCES public.accounting_entity_units(tenant_id,entity_id,unit_id),
  FOREIGN KEY(tenant_id,entity_id,expense_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,payable_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,tax_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,entity_id,deduction_account_id) REFERENCES public.accounting_accounts(tenant_id,entity_id,id),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,reviewed_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,entity_id,journal_id) REFERENCES public.accounting_journals(tenant_id,entity_id,id),
  CHECK (payable_account_id<>tax_account_id AND payable_account_id<>deduction_account_id AND tax_account_id<>deduction_account_id),
  CHECK ((status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND journal_id IS NULL) OR
    (status='approved' AND reviewed_by IS NOT NULL AND reviewed_by<>created_by AND reviewed_at IS NOT NULL AND journal_id IS NOT NULL) OR
    (status='rejected' AND reviewed_by IS NOT NULL AND reviewed_by<>created_by AND reviewed_at IS NOT NULL AND journal_id IS NULL AND review_note IS NOT NULL AND length(btrim(review_note))>=3))
);
CREATE UNIQUE INDEX payroll_one_active_month ON public.payroll_runs(tenant_id,entity_id,unit_id,month) WHERE status<>'rejected';
CREATE TABLE public.payroll_lines (
  tenant_id uuid NOT NULL, run_id uuid NOT NULL, employee_id uuid NOT NULL,
  basic numeric(14,0) NOT NULL CHECK (basic>=0), allowance numeric(14,0) NOT NULL CHECK (allowance>=0),
  bonus numeric(14,0) NOT NULL CHECK (bonus>=0), tax numeric(14,0) NOT NULL CHECK (tax>=0),
  deduction numeric(14,0) NOT NULL CHECK (deduction>=0),
  PRIMARY KEY(tenant_id,run_id,employee_id),
  FOREIGN KEY(tenant_id,run_id) REFERENCES public.payroll_runs(tenant_id,id),
  FOREIGN KEY(tenant_id,employee_id) REFERENCES public.hris_employees(tenant_id,id),
  CHECK (basic+allowance+bonus>0 AND tax+deduction<=basic+allowance+bonus)
);
CREATE TABLE public.payroll_requests (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id), request_id uuid NOT NULL, actor_id uuid NOT NULL,
  payload_hash text NOT NULL, result jsonb NOT NULL, PRIMARY KEY(tenant_id,request_id),
  FOREIGN KEY(tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['payroll_runs','payroll_lines','payroll_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',n);
  END LOOP;
END $$;

CREATE FUNCTION public.payroll_check_accounts(t uuid,e uuid,x uuid,p uuid,tx uuid,d uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF x IS NULL OR p IS NULL OR tx IS NULL OR d IS NULL OR p=tx OR p=d OR tx=d OR
    NOT EXISTS(SELECT 1 FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id=x AND kind='expense' AND active AND posting_allowed) OR
    (SELECT count(*) FROM public.accounting_accounts WHERE tenant_id=t AND entity_id=e AND id IN(p,tx,d) AND kind='liability' AND active AND posting_allowed)<>3 THEN
    RAISE EXCEPTION 'Akun penggajian tidak valid' USING ERRCODE='23514';
  END IF;
END $$;

CREATE FUNCTION public.payroll_snapshot(t uuid,a uuid,r text,e uuid,u uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS(SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) OR
    (u IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounting_entity_units WHERE tenant_id=t AND entity_id=e AND unit_id=u)) THEN
    RAISE EXCEPTION 'Badan hukum atau unit tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object(
    'employees',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.full_name,v.id) FROM (
      SELECT id,employee_number,full_name FROM public.hris_employees WHERE tenant_id=t AND organization_unit_id=u
        AND employment_status IN ('active','on_leave') ORDER BY full_name,id LIMIT 501) v),'[]'::jsonb),
    'runs',coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.month DESC,v.id) FROM (
      SELECT z.id,z.unit_id,z.month,z.status,z.created_by,z.reviewed_by,z.review_note,z.journal_id,
        (SELECT count(*) FROM public.payroll_lines l WHERE l.tenant_id=t AND l.run_id=z.id) employee_count,
        (SELECT coalesce(sum(basic+allowance+bonus-tax-deduction),0)::text FROM public.payroll_lines l WHERE l.tenant_id=t AND l.run_id=z.id) net
      FROM public.payroll_runs z WHERE z.tenant_id=t AND z.entity_id=e AND (u IS NULL OR z.unit_id=u)
      ORDER BY z.month DESC,z.id LIMIT 200) v),'[]'::jsonb));
END $$;

CREATE FUNCTION public.payroll_run_detail(t uuid,a uuid,r text,e uuid,run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS(SELECT 1 FROM public.payroll_runs WHERE tenant_id=t AND entity_id=e AND id=run) THEN
    RAISE EXCEPTION 'Penggajian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(jsonb_build_object('employeeId',h.id,'name',h.full_name,
    'number',h.employee_number,'basic',l.basic::text,'allowance',l.allowance::text,'bonus',l.bonus::text,
    'tax',l.tax::text,'deduction',l.deduction::text,'net',(l.basic+l.allowance+l.bonus-l.tax-l.deduction)::text)
    ORDER BY h.full_name,h.id) FROM public.payroll_lines l JOIN public.hris_employees h
      ON (h.tenant_id,h.id)=(l.tenant_id,l.employee_id) WHERE l.tenant_id=t AND l.run_id=run),'[]'::jsonb));
END $$;

CREATE FUNCTION public.payroll_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid; u uuid; run uuid; z public.payroll_runs%ROWTYPE; prior public.payroll_requests%ROWTYPE;
  item jsonb; emp uuid; m date; vals text[]; v numeric[]; gross numeric:=0; taxes numeric:=0; deductions numeric:=0;
  lines jsonb; journal jsonb; result jsonb; h text; n integer:=0; i integer;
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
  e:=(p->>'entityId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  CASE p->>'action'
  WHEN 'submit' THEN
    u:=(p->>'unitId')::uuid;
    IF coalesce(p->>'month','') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])-01$' OR
      jsonb_typeof(p->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'items') NOT BETWEEN 1 AND 500 THEN
      RAISE EXCEPTION 'Bulan atau daftar penggajian tidak valid' USING ERRCODE='22023'; END IF;
    m:=(p->>'month')::date;
    PERFORM public.payroll_check_accounts(t,e,(p->>'expenseAccountId')::uuid,(p->>'payableAccountId')::uuid,
      (p->>'taxAccountId')::uuid,(p->>'deductionAccountId')::uuid);
    INSERT INTO public.payroll_runs(tenant_id,entity_id,unit_id,month,expense_account_id,payable_account_id,tax_account_id,deduction_account_id,created_by)
      VALUES(t,e,u,m,(p->>'expenseAccountId')::uuid,(p->>'payableAccountId')::uuid,(p->>'taxAccountId')::uuid,(p->>'deductionAccountId')::uuid,a) RETURNING id INTO run;
    FOR item IN SELECT value FROM jsonb_array_elements(p->'items') LOOP
      emp:=(item->>'employeeId')::uuid;
      IF NOT EXISTS(SELECT 1 FROM public.hris_employees WHERE tenant_id=t AND id=emp AND organization_unit_id=u
        AND employment_status IN ('active','on_leave') FOR SHARE) THEN RAISE EXCEPTION 'Pegawai tidak sesuai unit aktif' USING ERRCODE='55000'; END IF;
      vals:=ARRAY[item->>'basic',item->>'allowance',item->>'bonus',item->>'tax',item->>'deduction'];
      FOR i IN 1..5 LOOP
        IF vals[i] IS NULL OR vals[i] !~ '^[0-9]{1,14}$' THEN RAISE EXCEPTION 'Nominal penggajian tidak valid' USING ERRCODE='22023'; END IF;
      END LOOP;
      v:=ARRAY[vals[1]::numeric,vals[2]::numeric,vals[3]::numeric,vals[4]::numeric,vals[5]::numeric];
      INSERT INTO public.payroll_lines VALUES(t,run,emp,v[1],v[2],v[3],v[4],v[5]);
      gross:=gross+v[1]+v[2]+v[3]; taxes:=taxes+v[4]; deductions:=deductions+v[5];
    END LOOP;
    IF gross>99999999999999 THEN RAISE EXCEPTION 'Total penggajian melebihi batas jurnal' USING ERRCODE='23514'; END IF;
  WHEN 'approve','reject' THEN
    SELECT * INTO z FROM public.payroll_runs WHERE tenant_id=t AND entity_id=e AND id=(p->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR z.status<>'pending' OR z.created_by=a THEN RAISE EXCEPTION 'Penggajian memerlukan pemeriksa lain' USING ERRCODE='55000'; END IF;
    run:=z.id;
    IF p->>'action'='reject' THEN
      IF length(btrim(coalesce(p->>'reason',''))) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Alasan diperlukan' USING ERRCODE='22023'; END IF;
      UPDATE public.payroll_runs SET status='rejected',reviewed_by=a,reviewed_at=now(),review_note=btrim(p->>'reason') WHERE id=run;
    ELSE
      PERFORM public.payroll_check_accounts(t,e,z.expense_account_id,z.payable_account_id,z.tax_account_id,z.deduction_account_id);
      PERFORM 1 FROM public.hris_employees hris JOIN public.payroll_lines l ON (hris.tenant_id,hris.id)=(l.tenant_id,l.employee_id)
        WHERE l.tenant_id=t AND l.run_id=run FOR SHARE OF hris;
      IF EXISTS(SELECT 1 FROM public.payroll_lines l JOIN public.hris_employees hris ON (hris.tenant_id,hris.id)=(l.tenant_id,l.employee_id)
        WHERE l.tenant_id=t AND l.run_id=run AND (hris.organization_unit_id IS DISTINCT FROM z.unit_id OR hris.employment_status NOT IN ('active','on_leave'))) THEN
        RAISE EXCEPTION 'Unit atau status pegawai berubah; tinjau ulang' USING ERRCODE='55000'; END IF;
      SELECT sum(basic+allowance+bonus),sum(tax),sum(deduction) INTO gross,taxes,deductions FROM public.payroll_lines WHERE tenant_id=t AND run_id=run;
      IF gross IS NULL OR gross<=0 OR gross>99999999999999 THEN RAISE EXCEPTION 'Total penggajian tidak valid' USING ERRCODE='23514'; END IF;
      lines:=jsonb_build_array(jsonb_build_object('accountId',z.expense_account_id,'unitId',z.unit_id,'debit',gross::text,'credit','0'));
      IF gross-taxes-deductions>0 THEN lines:=lines||jsonb_build_array(jsonb_build_object('accountId',z.payable_account_id,'unitId',z.unit_id,'debit','0','credit',(gross-taxes-deductions)::text)); END IF;
      IF taxes>0 THEN lines:=lines||jsonb_build_array(jsonb_build_object('accountId',z.tax_account_id,'unitId',z.unit_id,'debit','0','credit',taxes::text)); END IF;
      IF deductions>0 THEN lines:=lines||jsonb_build_array(jsonb_build_object('accountId',z.deduction_account_id,'unitId',z.unit_id,'debit','0','credit',deductions::text)); END IF;
      journal:=public.accounting_mutate(t,a,r,gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
        'date',((z.month+interval '1 month - 1 day')::date)::text,'description','Penggajian '||to_char(z.month,'YYYY-MM'),'lines',lines));
      UPDATE public.payroll_runs SET status='approved',reviewed_by=a,reviewed_at=now(),journal_id=(journal->>'id')::uuid WHERE id=run;
    END IF;
  ELSE RAISE EXCEPTION 'Tindakan tidak valid' USING ERRCODE='22023'; END CASE;
  result:=jsonb_build_object('success',true,'id',run,'alreadyApplied',false);
  INSERT INTO public.payroll_requests VALUES(t,req,a,h,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.payroll_check_accounts(uuid,uuid,uuid,uuid,uuid,uuid),public.payroll_snapshot(uuid,uuid,text,uuid,uuid),
  public.payroll_run_detail(uuid,uuid,text,uuid,uuid),
  public.payroll_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payroll_snapshot(uuid,uuid,text,uuid,uuid),public.payroll_run_detail(uuid,uuid,text,uuid,uuid),
  public.payroll_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
