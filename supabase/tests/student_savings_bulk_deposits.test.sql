BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e5200000-0000-4000-8000-000000000009','bulk-savings-test','Bulk Savings Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e5200000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bulk-maker@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5200000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bulk-reviewer@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e5200000-0000-4000-8000-000000000009','e5200000-0000-4000-8000-000000000011','bulk-maker@test.invalid','Maker','admin','active'),
 ('e5200000-0000-4000-8000-000000000009','e5200000-0000-4000-8000-000000000012','bulk-reviewer@test.invalid','Reviewer','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
 VALUES ('e5200000-0000-4000-8000-000000000009','academic_grade_level','BULK_TEST','VII','Jenjang uji','active','07',
 'e5200000-0000-4000-8000-000000000011','e5200000-0000-4000-8000-000000000011');
INSERT INTO public.master_data_records(tenant_id,category,id,name,status,grade) VALUES
 ('e5200000-0000-4000-8000-000000000009','Kelas','BULK-VII','Kelas VII','Active','VII'),
 ('e5200000-0000-4000-8000-000000000009','Kelas','BULK-VIII','Kelas VIII','Active','VII');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e5200000-0000-4000-8000-000000000101','e5200000-0000-4000-8000-000000000009','BULK-001','Santri Satu',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
 ('e5200000-0000-4000-8000-000000000102','e5200000-0000-4000-8000-000000000009','BULK-002','Santri Dua',decode(repeat('ab',44),'hex'),decode(repeat('ce',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,class_id,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e5200000-0000-4000-8000-000000000201','e5200000-0000-4000-8000-000000000009','e5200000-0000-4000-8000-000000000101','9190000001','Santri Satu','L','VII','BULK-VII',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'active'),
 ('e5200000-0000-4000-8000-000000000202','e5200000-0000-4000-8000-000000000009','e5200000-0000-4000-8000-000000000102','9190000002','Santri Dua','L','VII','BULK-VII',decode(repeat('ab',44),'hex'),decode(repeat('ce',32),'hex'),'active');
CREATE FUNCTION pg_temp.expect_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
DO $$
DECLARE t uuid:='e5200000-0000-4000-8000-000000000009'; a uuid:='e5200000-0000-4000-8000-000000000011';
 b uuid:='e5200000-0000-4000-8000-000000000012'; s1 uuid:='e5200000-0000-4000-8000-000000000201';
 s2 uuid:='e5200000-0000-4000-8000-000000000202'; e uuid; cash uuid; liability uuid; program uuid;
 req uuid:=gen_random_uuid(); p jsonb; result jsonb;
BEGIN
 e:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"BULK","name":"Bulk Test"}')->>'id')::uuid;
 cash:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 liability:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','201','name','Tabungan','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 program:=(public.student_savings_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_program','entityId',e,'code','BULK','name','Tabungan','cashAccountId',cash,'liabilityAccountId',liability))->>'id')::uuid;
 PERFORM public.student_savings_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve_program','entityId',e,'id',program));
 IF jsonb_array_length(public.student_savings_class_options(t,a,'admin',e,'BULK-VII')->'students')<>2 THEN RAISE EXCEPTION 'Class options'; END IF;
 PERFORM pg_temp.expect_error('42501',format('SELECT public.student_savings_class_options(%L,%L,%L,%L,NULL)',t,gen_random_uuid(),'admin',e));
 p:=jsonb_build_object('action','bulk_deposit','entityId',e,'programId',program,'classId','BULK-VII','reference','Setoran kelas',
   'items',jsonb_build_array(jsonb_build_object('studentId',s1,'amount','1000'),jsonb_build_object('studentId',s2,'amount','2000')));
 PERFORM pg_temp.expect_error('55000',format('SELECT public.student_savings_bulk_deposits(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',p||'{"classId":"BULK-VIII"}'));
 PERFORM pg_temp.expect_error('22023',format('SELECT public.student_savings_bulk_deposits(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
   p||jsonb_build_object('items',jsonb_build_array(jsonb_build_object('studentId',s1,'amount','1000'),jsonb_build_object('studentId',s1,'amount','2000')))));
 result:=public.student_savings_bulk_deposits(t,a,'admin',req,p);
 IF (result->>'count')::integer<>2 OR jsonb_array_length(result->'ids')<>2 THEN RAISE EXCEPTION 'Batch count'; END IF;
 IF public.student_savings_bulk_deposits(t,a,'admin',req,p)->>'alreadyApplied'<>'true' THEN RAISE EXCEPTION 'Retry'; END IF;
 PERFORM pg_temp.expect_error('23505',format('SELECT public.student_savings_bulk_deposits(%L,%L,%L,%L,%L::jsonb)',t,a,'admin',req,p||'{"reference":"Changed"}'));
 IF (SELECT count(*) FROM public.student_savings_movements WHERE tenant_id=t AND status='pending' AND journal_id IS NULL)<>2 THEN RAISE EXCEPTION 'Pending movements'; END IF;
 IF has_function_privilege('authenticated','public.student_savings_bulk_deposits(uuid,uuid,text,uuid,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Direct access'; END IF;
END $$;
SELECT ok(true,'Setoran kelas, otorisasi, validasi dan pengulangan aman');
SELECT * FROM finish(true);
ROLLBACK;
