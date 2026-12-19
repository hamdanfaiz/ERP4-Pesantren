BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES ('e5400000-0000-4000-8000-000000000001','payroll-settle-test','Payroll Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e5400000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','settle-maker@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5400000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','settle-review@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e5400000-0000-4000-8000-000000000001','e5400000-0000-4000-8000-000000000011','settle-maker@test.invalid','Maker','admin','active'),
 ('e5400000-0000-4000-8000-000000000001','e5400000-0000-4000-8000-000000000012','settle-review@test.invalid','Reviewer','admin','active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('e5400000-0000-4000-8000-000000000021','e5400000-0000-4000-8000-000000000001','PAY','Unit Uji','pesantren','active','e5400000-0000-4000-8000-000000000011','e5400000-0000-4000-8000-000000000011');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,created_by_user_id,updated_by_user_id) VALUES
 ('e5400000-0000-4000-8000-000000000001','hris_job_title','PAY','Petugas Uji','Jabatan pengujian payroll','e5400000-0000-4000-8000-000000000011','e5400000-0000-4000-8000-000000000011');
INSERT INTO public.hris_employees(id,tenant_id,employee_number,full_name,job_title,department,organization_unit_id,created_by_user_id,updated_by_user_id) VALUES
 ('e5400000-0000-4000-8000-000000000031','e5400000-0000-4000-8000-000000000001','PAY-01','Pegawai Uji','Petugas Uji','Unit Uji','e5400000-0000-4000-8000-000000000021','e5400000-0000-4000-8000-000000000011','e5400000-0000-4000-8000-000000000011');
CREATE FUNCTION pg_temp.expect_settlement_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
DO $$ DECLARE
  t uuid:='e5400000-0000-4000-8000-000000000001'; a uuid:='e5400000-0000-4000-8000-000000000011';
  b uuid:='e5400000-0000-4000-8000-000000000012'; u uuid:='e5400000-0000-4000-8000-000000000021';
  emp uuid:='e5400000-0000-4000-8000-000000000031';
  e uuid; ex uuid; pay uuid; tax uuid; ded uuid; cash uuid; run uuid; src uuid; j uuid; j2 uuid; rev uuid; req uuid:=gen_random_uuid(); p jsonb;
BEGIN
  e:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"PAY","name":"Payroll"}')->>'id')::uuid;
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
  ex:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','501','name','Gaji','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  pay:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','201','name','Utang gaji','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  tax:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','202','name','Pajak','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  ded:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','203','name','Potongan','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  cash:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Bank','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  p:=jsonb_build_object('action','submit','entityId',e,'unitId',u,'month','2027-01-01','expenseAccountId',ex,'payableAccountId',pay,
    'taxAccountId',tax,'deductionAccountId',ded,'items',jsonb_build_array(jsonb_build_object('employeeId',emp,'basic','1000','allowance','100','bonus','50','tax','100','deduction','50')));
  run:=(public.payroll_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
  PERFORM public.payroll_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',run));
  SELECT journal_id INTO src FROM public.payroll_runs WHERE tenant_id=t AND id=run;
  p:=jsonb_build_object('action','settle','entityId',e,'runId',run,'component','net','cashAccountId',cash,'amount','600','date','2027-02-01');
  PERFORM pg_temp.expect_settlement_error('55000',format('SELECT public.payroll_settlement_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p));
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',src));
  j:=(public.payroll_settlement_mutate(t,a,'admin',req,p)->>'id')::uuid;
  IF public.payroll_settlement_mutate(t,a,'admin',req,p)->>'alreadyApplied'<>'true' THEN RAISE EXCEPTION 'Retry'; END IF;
  j2:=(public.payroll_settlement_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
  PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
  PERFORM pg_temp.expect_settlement_error('55000',format('SELECT public.accounting_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,b,'admin',jsonb_build_object('action','post_journal','entityId',e,'id',j2)));
  PERFORM public.payroll_settlement_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','cancel','entityId',e,'runId',run,'journalId',j2));
  IF public.payroll_settled_amount(t,e,run,'net')<>600 THEN RAISE EXCEPTION 'Balance'; END IF;
  rev:=(public.payroll_settlement_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','reverse','entityId',e,'runId',run,'journalId',j,'date','2027-02-02'))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',rev));
  IF public.payroll_settled_amount(t,e,run,'net')<>0 THEN RAISE EXCEPTION 'Reversal balance'; END IF;
  IF (public.payroll_settlement_snapshot(t,a,'admin',e,run)->>'sourcePosted')<>'true' THEN RAISE EXCEPTION 'Snapshot'; END IF;
  IF has_function_privilege('authenticated','public.payroll_settlement_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE')
    OR NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.payroll_settlement_events'::regclass)
    THEN RAISE EXCEPTION 'Access'; END IF;
END $$;
SELECT pass('Pelunasan penggajian, batas saldo, pembalikan, dan akses tervalidasi');
SELECT * FROM finish();
ROLLBACK;
