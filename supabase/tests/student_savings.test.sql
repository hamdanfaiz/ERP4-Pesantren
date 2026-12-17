-- Synthetic lifecycle. No fixture persists after the transaction.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e5100000-0000-4000-8000-000000000009','student-savings-test','Savings Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e5100000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','savings-maker@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5100000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','savings-reviewer@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('e5100000-0000-4000-8000-000000000009','e5100000-0000-4000-8000-000000000011','savings-maker@test.invalid','Maker','admin','active'),
 ('e5100000-0000-4000-8000-000000000009','e5100000-0000-4000-8000-000000000012','savings-reviewer@test.invalid','Reviewer','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
 VALUES ('e5100000-0000-4000-8000-000000000009','academic_grade_level','SAVINGS_TEST','VII','Jenjang uji','active','07',
 'e5100000-0000-4000-8000-000000000011','e5100000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e5100000-0000-4000-8000-000000000101','e5100000-0000-4000-8000-000000000009','SAV-001','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e5100000-0000-4000-8000-000000000201','e5100000-0000-4000-8000-000000000009','e5100000-0000-4000-8000-000000000101','9190000001','Santri Uji','L','VII',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'active');
CREATE FUNCTION pg_temp.expect_error(expected text, statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected error %',expected;
END $$;
DO $$
DECLARE t uuid:='e5100000-0000-4000-8000-000000000009'; a uuid:='e5100000-0000-4000-8000-000000000011';
 b uuid:='e5100000-0000-4000-8000-000000000012'; s uuid:='e5100000-0000-4000-8000-000000000201';
 e uuid; cash uuid; liability uuid; program uuid; movement uuid; withdrawal uuid; request_id uuid:=gen_random_uuid(); payload jsonb; result jsonb;
BEGIN
 e:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"SAV","name":"Savings Test"}')->>'id')::uuid;
 cash:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 liability:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','201','name','Tabungan','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','Uji',
   'startsOn',(now() AT TIME ZONE 'Asia/Jakarta')::date-1,'endsOn',(now() AT TIME ZONE 'Asia/Jakarta')::date+1));
 program:=(public.student_savings_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_program','entityId',e,
   'code','SAV','name','Tabungan','cashAccountId',cash,'liabilityAccountId',liability,'minimumBalance','100','withdrawalMonths','[]'::jsonb))->>'id')::uuid;
 PERFORM pg_temp.expect_error('55000',format('SELECT public.student_savings_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',
   jsonb_build_object('action','approve_program','entityId',e,'id',program)));
 PERFORM public.student_savings_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve_program','entityId',e,'id',program));
 payload:=jsonb_build_object('action','request','entityId',e,'programId',program,'studentId',s,'kind','deposit','amount','1000','reference','Setoran uji');
 result:=public.student_savings_mutate(t,a,'admin',request_id,payload); movement:=(result->>'id')::uuid;
 IF public.student_savings_mutate(t,a,'admin',request_id,payload)->>'alreadyApplied'<>'true' THEN RAISE EXCEPTION 'Retry failed'; END IF;
 PERFORM pg_temp.expect_error('23505',format('SELECT public.student_savings_mutate(%L,%L,%L,%L,%L::jsonb)',t,a,'admin',request_id,payload||'{"amount":"2000"}'));
 PERFORM pg_temp.expect_error('55000',format('SELECT public.student_savings_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,a,'admin',jsonb_build_object('action','approve','entityId',e,'id',movement)));
 PERFORM public.student_savings_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',movement));
 IF NOT EXISTS(SELECT 1 FROM public.student_savings_movements m JOIN public.accounting_journals j
   ON (j.tenant_id,j.entity_id,j.id)=(m.tenant_id,m.entity_id,m.journal_id) WHERE m.id=movement AND j.status='posted') THEN RAISE EXCEPTION 'Missing posted journal'; END IF;
 IF (SELECT sum(l.debit) FROM public.accounting_journal_lines l JOIN public.student_savings_movements m
   ON (m.tenant_id,m.entity_id,m.journal_id)=(l.tenant_id,l.entity_id,l.journal_id) WHERE m.id=movement)<>1000 THEN RAISE EXCEPTION 'Wrong journal'; END IF;
 withdrawal:=(public.student_savings_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','request','entityId',e,
   'programId',program,'studentId',s,'kind','withdrawal','amount','950','reference','Penarikan uji'))->>'id')::uuid;
 PERFORM pg_temp.expect_error('55000',format('SELECT public.student_savings_mutate(%L,%L,%L,gen_random_uuid(),%L::jsonb)',t,b,'admin',jsonb_build_object('action','approve','entityId',e,'id',withdrawal)));
 PERFORM public.student_savings_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','reject','entityId',e,'id',withdrawal));
 IF (SELECT journal_id FROM public.student_savings_movements WHERE id=withdrawal) IS NOT NULL THEN RAISE EXCEPTION 'Rejected journal'; END IF;
 IF public.student_savings_snapshot(t,a,'admin',e,0,'Santri')->'balances'->0->>'balance'<>'1000' THEN RAISE EXCEPTION 'Wrong balance'; END IF;
 PERFORM pg_temp.expect_error('42501',format('SELECT public.student_savings_snapshot(%L,%L,%L,%L,0,%L)',t,gen_random_uuid(),'admin',e,'Santri'));
 IF has_table_privilege('authenticated','public.student_savings_movements','SELECT') OR
   has_function_privilege('authenticated','public.student_savings_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Direct access'; END IF;
END $$;
SELECT ok(true,'Student savings lifecycle, independent approval, ledger, balance, idempotency and isolation');
SELECT * FROM finish(true);
ROLLBACK;
