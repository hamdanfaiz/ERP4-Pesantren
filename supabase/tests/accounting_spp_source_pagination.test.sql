-- A large synthetic tenant can reach older unlinked sources.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('a8220000-0000-4000-8000-000000000001','spp-page-test','SPP Page Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a8220000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-page-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('a8220000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-page-b@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('a8220000-0000-4000-8000-000000000011','a8220000-0000-4000-8000-000000000001','spp-page-a@example.invalid','Pembuat','admin','active'),
 ('a8220000-0000-4000-8000-000000000012','a8220000-0000-4000-8000-000000000001','spp-page-b@example.invalid','Pemeriksa','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('a8220000-0000-4000-8000-000000000001','academic_grade_level','PAGE-GRADE','VII','Jenjang uji','active','07','a8220000-0000-4000-8000-000000000011','a8220000-0000-4000-8000-000000000011'),
 ('a8220000-0000-4000-8000-000000000001','finance_fee_type','PAGE-SPP','SPP','Biaya uji','active',NULL,'a8220000-0000-4000-8000-000000000011','a8220000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('a8220000-0000-4000-8000-000000000101','a8220000-0000-4000-8000-000000000001','PAGE-UJI','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('a8220000-0000-4000-8000-000000000201','a8220000-0000-4000-8000-000000000001','a8220000-0000-4000-8000-000000000101','9840000003','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('a8220000-0000-4000-8000-000000000021','a8220000-0000-4000-8000-000000000001','PAGE','Unit Uji','pesantren','active','a8220000-0000-4000-8000-000000000011','a8220000-0000-4000-8000-000000000011');
INSERT INTO public.finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id,organization_unit_id,payment_type,bill_date)
SELECT gen_random_uuid(),'a8220000-0000-4000-8000-000000000001','a8220000-0000-4000-8000-000000000201',
 'Santri Uji','SPP','Halaman '||n,100,'a8220000-0000-4000-8000-000000000011',
 'a8220000-0000-4000-8000-000000000021','tuition','2027-01-15'::date FROM generate_series(1,205) n;
DO $$
DECLARE t uuid:='a8220000-0000-4000-8000-000000000001'; a uuid:='a8220000-0000-4000-8000-000000000011';
 c uuid:='a8220000-0000-4000-8000-000000000012'; u uuid:='a8220000-0000-4000-8000-000000000021';
 e uuid; cash uuid; income uuid; rule_id uuid; linked uuid; first_page jsonb; second_page jsonb; cur jsonb; n int;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"PAGE","name":"Uji"}')->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','Uji','startsOn','2027-01-01','endsOn','2027-12-31'));
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Piutang','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 income:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','401','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 rule_id:=(accounting_spp_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,'event','accrual','effectiveOn','2027-01-01','debitAccountId',cash,'creditAccountId',income,'rationale','Kebijakan uji'))->>'id')::uuid;
 PERFORM accounting_spp_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',rule_id));
 SELECT id INTO linked FROM finance_bills WHERE tenant_id=t AND period='Halaman 1';
 PERFORM accounting_spp_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_from_source','entityId',e,'ruleId',rule_id,'sourceId',linked,'date','2027-01-15','description','Uji'));
 first_page:=accounting_spp_catalog_page(t,a,'admin',e,NULL,NULL,NULL);
 cur:=first_page->'nextCursor';
 IF jsonb_array_length(first_page->'sources')<>200 OR cur IS NULL OR cur='null'::jsonb THEN RAISE EXCEPTION 'Halaman pertama salah'; END IF;
 second_page:=accounting_spp_catalog_page(t,a,'admin',e,(cur->>'date')::date,(cur->>'id')::uuid,cur->>'kind');
 IF jsonb_array_length(second_page->'sources')<>4 OR second_page->'nextCursor'<>'null'::jsonb THEN RAISE EXCEPTION 'Halaman kedua salah'; END IF;
 SELECT count(DISTINCT x->>'source_id') INTO n FROM jsonb_array_elements((first_page->'sources')||(second_page->'sources')) x;
 IF n<>204 OR EXISTS(SELECT 1 FROM jsonb_array_elements((first_page->'sources')||(second_page->'sources')) x WHERE x->>'source_id'=linked::text) THEN
   RAISE EXCEPTION 'Sumber berulang atau telah terhubung'; END IF;
 BEGIN
   PERFORM accounting_spp_catalog_page(t,gen_random_uuid(),'admin',e,NULL,NULL,NULL);
   RAISE EXCEPTION 'Akses lintas akun diterima' USING ERRCODE='PZ001';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pass('Halaman sumber stabil, lengkap, dan terisolasi');
SELECT * FROM finish(true);
ROLLBACK;
