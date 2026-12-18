BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES ('e5300000-0000-4000-8000-000000000001','payroll-test','Payroll Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e5300000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','payroll-maker@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5300000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','payroll-review@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e5300000-0000-4000-8000-000000000001','e5300000-0000-4000-8000-000000000011','payroll-maker@test.invalid','Maker','admin','active'),
 ('e5300000-0000-4000-8000-000000000001','e5300000-0000-4000-8000-000000000012','payroll-review@test.invalid','Reviewer','admin','active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('e5300000-0000-4000-8000-000000000021','e5300000-0000-4000-8000-000000000001','PAY','Unit Uji','pesantren','active','e5300000-0000-4000-8000-000000000011','e5300000-0000-4000-8000-000000000011');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,created_by_user_id,updated_by_user_id) VALUES
 ('e5300000-0000-4000-8000-000000000001','hris_job_title','PAY','Petugas Uji','Jabatan pengujian payroll','e5300000-0000-4000-8000-000000000011','e5300000-0000-4000-8000-000000000011');
INSERT INTO public.hris_employees(id,tenant_id,employee_number,full_name,job_title,department,organization_unit_id,created_by_user_id,updated_by_user_id) VALUES
 ('e5300000-0000-4000-8000-000000000031','e5300000-0000-4000-8000-000000000001','PAY-01','Pegawai Uji','Petugas Uji','Unit Uji','e5300000-0000-4000-8000-000000000021','e5300000-0000-4000-8000-000000000011','e5300000-0000-4000-8000-000000000011');
CREATE FUNCTION pg_temp.expect_payroll_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
DO $$ DECLARE t uuid:='e5300000-0000-4000-8000-000000000001'; a uuid:='e5300000-0000-4000-8000-000000000011';
  b uuid:='e5300000-0000-4000-8000-000000000012'; u uuid:='e5300000-0000-4000-8000-000000000021';
  emp uuid:='e5300000-0000-4000-8000-000000000031'; e uuid; ex uuid; pay uuid; tax uuid; ded uuid; run uuid; journal uuid;
  req uuid:=gen_random_uuid(); p jsonb; result jsonb;
BEGIN
  e:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"PAY","name":"Payroll"}')->>'id')::uuid;
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
  ex:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','501','name','Gaji','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  pay:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','201','name','Utang gaji','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  tax:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','202','name','Utang pajak','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  ded:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','203','name','Potongan','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  p:=jsonb_build_object('action','submit','entityId',e,'unitId',u,'month','2027-01-01','expenseAccountId',ex,'payableAccountId',pay,
    'taxAccountId',tax,'deductionAccountId',ded,'employerAmount','75','employerExpenseAccountId',ex,'employerLiabilityAccountId',ded,'items',jsonb_build_array(jsonb_build_object('employeeId',emp,'basic','1000','allowance','100','bonus','50','tax','100','deduction','50')));
  PERFORM pg_temp.expect_payroll_error('42501',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,gen_random_uuid(),'admin',p));
  PERFORM pg_temp.expect_payroll_error('23514',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p||jsonb_build_object('items',jsonb_build_array(jsonb_build_object('employeeId',emp,'basic','10','allowance','0','bonus','0','tax','11','deduction','0')))));
  PERFORM pg_temp.expect_payroll_error('23514',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p));
  p:=p||jsonb_build_object('employerLiabilityAccountId',ex);
  PERFORM pg_temp.expect_payroll_error('23514',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p));
  ded:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','204','name','Iuran pemberi kerja','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  p:=p||jsonb_build_object('employerLiabilityAccountId',ded);
  PERFORM pg_temp.expect_payroll_error('22023',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
    p||jsonb_build_object('employerAllocations',jsonb_build_array(jsonb_build_object('employeeId',emp,'amount','-1')))));
  PERFORM pg_temp.expect_payroll_error('23514',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
    p||jsonb_build_object('employerAllocations',jsonb_build_array(jsonb_build_object('employeeId',emp,'amount','74')))));
  PERFORM pg_temp.expect_payroll_error('23514',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
    p||jsonb_build_object('employerAllocations',jsonb_build_array(jsonb_build_object('employeeId',gen_random_uuid(),'amount','75')))));
  p:=p||jsonb_build_object('employerAllocations',jsonb_build_array(jsonb_build_object('employeeId',emp,'amount','75')));
  result:=public.payroll_mutate(t,a,'admin',req,p); run:=(result->>'id')::uuid;
  IF public.payroll_mutate(t,a,'admin',req,p)->>'alreadyApplied'<>'true' THEN RAISE EXCEPTION 'Retry'; END IF;
  PERFORM pg_temp.expect_payroll_error('23505',format('SELECT public.payroll_mutate(%L,%L,%L,%L,%L::jsonb)',t,a,'admin',req,p||'{"month":"2027-02-01"}'));
  PERFORM pg_temp.expect_payroll_error('55000',format('SELECT public.payroll_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',jsonb_build_object('action','approve','entityId',e,'id',run)));
  IF public.payroll_snapshot(t,b,'admin',e,u)->'runs'->0->>'employerAmount'<>'75' THEN RAISE EXCEPTION 'Employer snapshot'; END IF;
  IF public.payroll_run_detail(t,b,'admin',e,run)->'items'->0->>'net'<>'1000' THEN RAISE EXCEPTION 'Net'; END IF;
  IF public.payroll_run_detail(t,b,'admin',e,run)->'items'->0->>'employerAllocation'<>'75' THEN RAISE EXCEPTION 'Allocation'; END IF;
  result:=public.payroll_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',run));
  SELECT journal_id INTO journal FROM public.payroll_runs WHERE id=run;
  IF journal IS NULL OR (SELECT sum(debit) FROM public.accounting_journal_lines WHERE journal_id=journal)<>1225 OR
    (SELECT sum(credit) FROM public.accounting_journal_lines WHERE journal_id=journal)<>1225 THEN RAISE EXCEPTION 'Journal'; END IF;
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',journal));
  IF has_function_privilege('authenticated','public.payroll_run_detail(uuid,uuid,text,uuid,uuid)','EXECUTE') OR
     has_table_privilege('authenticated','public.payroll_lines','SELECT') THEN RAISE EXCEPTION 'Direct access'; END IF;
  result:=public.payroll_annual_register(t,b,'admin',e,u,2027);
  IF jsonb_array_length(result->'items')<>1 OR result->'items'->0->>'months'<>'1'
    OR result->'items'->0->>'basic'<>'1000' OR result->'items'->0->>'tax'<>'100'
    OR result->'items'->0->>'net'<>'1000' THEN RAISE EXCEPTION 'Annual totals'; END IF;
  PERFORM public.payroll_mutate(t,a,'admin',gen_random_uuid(),p||jsonb_build_object('month','2027-02-01'));
  IF public.payroll_annual_register(t,b,'admin',e,u,2027)->'items' IS DISTINCT FROM result->'items'
    THEN RAISE EXCEPTION 'Pending payroll included'; END IF;
  SELECT id INTO run FROM public.payroll_runs WHERE tenant_id=t AND entity_id=e AND unit_id=u AND month='2027-02-01';
  PERFORM public.payroll_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',run));
  result:=public.payroll_annual_register(t,b,'admin',e,u,2027);
  IF result->'items'->0->>'months'<>'2' OR result->'items'->0->>'basic'<>'2000'
    OR result->'items'->0->>'tax'<>'200' OR result->'items'->0->>'net'<>'2000' THEN RAISE EXCEPTION 'Annual aggregation'; END IF;
  IF jsonb_array_length(public.payroll_annual_register(t,b,'admin',e,u,2028)->'items')<>0
    THEN RAISE EXCEPTION 'Year scope'; END IF;
  PERFORM pg_temp.expect_payroll_error('42501',format('SELECT public.payroll_annual_register(%L,%L,%L,%L,%L,2027)',t,gen_random_uuid(),'admin',e,u));
  PERFORM pg_temp.expect_payroll_error('22023',format('SELECT public.payroll_annual_register(%L,%L,%L,%L,%L,2027)',t,b,'admin',e,gen_random_uuid()));
  IF has_function_privilege('authenticated','public.payroll_annual_register(uuid,uuid,text,uuid,uuid,integer)','EXECUTE')
    THEN RAISE EXCEPTION 'Direct annual access'; END IF;
END $$;
SELECT ok(true,'Rekap tahunan membatasi unit, tahun, status dan akses');
SELECT * FROM finish(true);
ROLLBACK;
