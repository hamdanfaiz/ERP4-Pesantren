-- Recognition requires dated evidence and reuses the existing journal controls.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('a8240000-0000-4000-8000-000000000001','spp-recognition-test','SPP Uji','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a8240000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-rec-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('a8240000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-rec-b@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('a8240000-0000-4000-8000-000000000011','a8240000-0000-4000-8000-000000000001','spp-rec-a@example.invalid','Pembuat','admin','active'),
 ('a8240000-0000-4000-8000-000000000012','a8240000-0000-4000-8000-000000000001','spp-rec-b@example.invalid','Pemeriksa','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('a8240000-0000-4000-8000-000000000001','academic_grade_level','REC-GRADE','VII','Jenjang uji','active','07','a8240000-0000-4000-8000-000000000011','a8240000-0000-4000-8000-000000000011'),
 ('a8240000-0000-4000-8000-000000000001','finance_fee_type','REC-SPP','SPP','Biaya uji','active',NULL,'a8240000-0000-4000-8000-000000000011','a8240000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('a8240000-0000-4000-8000-000000000101','a8240000-0000-4000-8000-000000000001','REC-UJI','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('a8240000-0000-4000-8000-000000000201','a8240000-0000-4000-8000-000000000001','a8240000-0000-4000-8000-000000000101','9840000004','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('a8240000-0000-4000-8000-000000000021','a8240000-0000-4000-8000-000000000001','REC','Unit Uji','pesantren','active','a8240000-0000-4000-8000-000000000011','a8240000-0000-4000-8000-000000000011');
INSERT INTO public.finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id,organization_unit_id,payment_type,bill_date) VALUES
 ('a8240000-0000-4000-8000-000000000301','a8240000-0000-4000-8000-000000000001','a8240000-0000-4000-8000-000000000201','Santri Uji','SPP','Uji',100,'a8240000-0000-4000-8000-000000000011','a8240000-0000-4000-8000-000000000021','tuition',(now() AT TIME ZONE 'Asia/Jakarta')::date);
DO $$
DECLARE t uuid:='a8240000-0000-4000-8000-000000000001'; a uuid:='a8240000-0000-4000-8000-000000000011';
 c uuid:='a8240000-0000-4000-8000-000000000012'; u uuid:='a8240000-0000-4000-8000-000000000021';
 b uuid:='a8240000-0000-4000-8000-000000000301'; e uuid; cash uuid; income uuid; rule uuid;
 d date:=(now() AT TIME ZONE 'Asia/Jakarta')::date; req uuid:=gen_random_uuid(); p jsonb; result jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"REC","name":"Uji"}')->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
   'name','Tahun uji','startsOn',date_trunc('year',d)::date,'endsOn',(date_trunc('year',d)+interval '1 year - 1 day')::date));
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Piutang','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 income:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','401','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 rule:=(accounting_spp_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,'event','accrual',
   'effectiveOn',d,'debitAccountId',cash,'creditAccountId',income,'rationale','Kebijakan uji'))->>'id')::uuid;
 PERFORM accounting_spp_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',rule));
 p:=jsonb_build_object('action','recognize_accrual','entityId',e,'ruleId',rule,'sourceId',b,'date',d,'evidence','Berita acara uji');
 IF has_function_privilege('service_role','public.accounting_spp_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE') THEN
   RAISE EXCEPTION 'Jalur lama masih dapat diakses layanan'; END IF;
 BEGIN
   PERFORM accounting_spp_mutate_guarded(t,a,'admin',gen_random_uuid(),
     jsonb_build_object('action','create_from_source','entityId',e,'ruleId',rule,'sourceId',b,'date',d,'description','Tanpa bukti'));
   RAISE EXCEPTION 'Akrual tanpa bukti diterima' USING ERRCODE='PZ001';
 EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 BEGIN
   PERFORM accounting_spp_recognize_accrual(t,a,'admin',gen_random_uuid(),p||jsonb_build_object('evidence',''));
   RAISE EXCEPTION 'Bukti kosong diterima' USING ERRCODE='PZ001';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM accounting_spp_recognize_accrual(t,a,'admin',gen_random_uuid(),p||jsonb_build_object('date',d+1));
   RAISE EXCEPTION 'Tanggal mendatang diterima' USING ERRCODE='PZ001';
 EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
 result:=accounting_spp_recognize_accrual(t,a,'admin',req,p);
 IF NOT (accounting_spp_recognize_accrual(t,a,'admin',req,p)->>'alreadyApplied')::boolean
   OR NOT EXISTS (SELECT 1 FROM accounting_requests WHERE tenant_id=t AND request_id=req AND payload->>'recognitionEvidence'='Berita acara uji')
   OR NOT EXISTS (SELECT 1 FROM accounting_journals WHERE tenant_id=t AND id=(result->>'id')::uuid AND status='draft') THEN
   RAISE EXCEPTION 'Pengakuan, bukti, atau idempotensi tidak tercatat'; END IF;
END $$;
SELECT pass('Pengakuan mencatat bukti dan menghasilkan rancangan idempoten');
SELECT * FROM finish(true);
ROLLBACK;
