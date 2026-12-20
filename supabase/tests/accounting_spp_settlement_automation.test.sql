-- Exercise new receipts, independent approval, review and disable without posting.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('a8260000-0000-4000-8000-000000000001','spp-auto-test','SPP Uji','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a8260000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-auto-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('a8260000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-auto-b@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('a8260000-0000-4000-8000-000000000011','a8260000-0000-4000-8000-000000000001','spp-auto-a@example.invalid','Pembuat','admin','active'),
 ('a8260000-0000-4000-8000-000000000012','a8260000-0000-4000-8000-000000000001','spp-auto-b@example.invalid','Pemeriksa','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('a8260000-0000-4000-8000-000000000001','academic_grade_level','AUTO-GRADE','VII','Jenjang uji','active','07','a8260000-0000-4000-8000-000000000011','a8260000-0000-4000-8000-000000000011'),
 ('a8260000-0000-4000-8000-000000000001','finance_fee_type','AUTO-SPP','SPP','Biaya uji','active',NULL,'a8260000-0000-4000-8000-000000000011','a8260000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('a8260000-0000-4000-8000-000000000101','a8260000-0000-4000-8000-000000000001','AUTO-UJI','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('a8260000-0000-4000-8000-000000000201','a8260000-0000-4000-8000-000000000001','a8260000-0000-4000-8000-000000000101','9840000006','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('a8260000-0000-4000-8000-000000000021','a8260000-0000-4000-8000-000000000001','AUTO','Unit Uji','pesantren','active','a8260000-0000-4000-8000-000000000011','a8260000-0000-4000-8000-000000000011');
DO $$
DECLARE t uuid:='a8260000-0000-4000-8000-000000000001'; a uuid:='a8260000-0000-4000-8000-000000000011';
 c uuid:='a8260000-0000-4000-8000-000000000012'; u uuid:='a8260000-0000-4000-8000-000000000021';
 student uuid:='a8260000-0000-4000-8000-000000000201'; e uuid; cash uuid; receivable uuid; income uuid;
 accr_rule uuid; settle_rule uuid; j uuid; b uuid; ledger uuid; n integer; d date:=(now() AT TIME ZONE 'Asia/Jakarta')::date;
 p jsonb; req uuid:=gen_random_uuid();
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"AUTO","name":"Uji"}')->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','Uji',
   'startsOn',date_trunc('year',d)::date,'endsOn',(date_trunc('year',d)+interval '1 year - 1 day')::date));
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 receivable:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','102','name','Piutang','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 income:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','401','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 FOR n IN 1..2 LOOP
   j:=(accounting_spp_mutate_guarded(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,
     'event',CASE WHEN n=1 THEN 'accrual' ELSE 'settlement' END,'effectiveOn',d,
     'debitAccountId',CASE WHEN n=1 THEN receivable ELSE cash END,
     'creditAccountId',CASE WHEN n=1 THEN income ELSE receivable END,'rationale','Kebijakan uji'))->>'id')::uuid;
   PERFORM accounting_spp_mutate_guarded(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',j));
   IF n=1 THEN accr_rule:=j; ELSE settle_rule:=j; END IF;
 END LOOP;
 FOR n IN 1..3 LOOP
   b:=gen_random_uuid();
   INSERT INTO finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id,organization_unit_id,payment_type,bill_date)
     VALUES(b,t,student,'Santri Uji','SPP','Uji '||n,100,a,u,'tuition',d);
   IF n=1 THEN
     j:=(accounting_spp_recognize_accrual(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','recognize_accrual',
       'entityId',e,'ruleId',accr_rule,'sourceId',b,'date',d,'evidence','Bukti uji'))->>'id')::uuid;
     PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
   END IF;
   IF n=2 THEN
     p:=jsonb_build_object('action','configure_settlement_automation','entityId',e,'ruleId',settle_rule,'enabled',true);
     PERFORM accounting_spp_automation_set(t,a,'admin',req,p);
     IF NOT (accounting_spp_automation_set(t,a,'admin',req,p)->>'alreadyApplied')::boolean THEN RAISE EXCEPTION 'Konfigurasi tidak idempoten'; END IF;
   END IF;
   INSERT INTO finance_ledger(tenant_id,source_id,source_type,entry_type,amount,posted_at,description,actor_user_id,unit_id)
     VALUES(t,b,'bill','income',100,clock_timestamp(),'Uji',a,u) RETURNING id INTO ledger;
   IF n=1 AND EXISTS(SELECT 1 FROM accounting_spp_automation_jobs WHERE tenant_id=t) THEN RAISE EXCEPTION 'Antrean dibuat sebelum diaktifkan'; END IF;
 END LOOP;
 PERFORM accounting_process_spp_settlements();
 IF (SELECT count(*) FROM accounting_spp_automation_jobs WHERE tenant_id=t AND status='review')<>2 THEN RAISE EXCEPTION 'Penerimaan tanpa akrual harus ditinjau'; END IF;
 -- A new receipt against the accrued bill is prepared once.
 SELECT bill_id INTO b FROM accounting_source_links WHERE tenant_id=t AND source_kind='bill';
 INSERT INTO finance_bill_installments(id,tenant_id,bill_id,amount,receipt_no,actor_user_id,business_date)
   VALUES(gen_random_uuid(),t,b,60,'AUTO-60',a,d) RETURNING id INTO j;
 INSERT INTO finance_ledger(tenant_id,source_id,source_type,entry_type,amount,posted_at,description,actor_user_id,unit_id,installment_id)
   VALUES(t,b,'bill','income',60,clock_timestamp(),'Uji',a,u,j) RETURNING id INTO ledger;
 PERFORM accounting_process_spp_settlements(); PERFORM accounting_process_spp_settlements();
 IF NOT EXISTS(SELECT 1 FROM accounting_spp_automation_jobs q JOIN accounting_journals x
   ON (x.tenant_id,x.entity_id,x.id)=(q.tenant_id,q.entity_id,q.journal_id)
   WHERE q.tenant_id=t AND q.source_id=ledger AND q.status='done' AND x.status='draft')
   OR (SELECT count(*) FROM accounting_source_links WHERE tenant_id=t AND source_kind='ledger' AND source_id=ledger)<>1 THEN
   RAISE EXCEPTION 'Rancangan otomatis atau idempotensi salah'; END IF;
 -- A second receipt cannot reserve more than the remaining accrual.
 INSERT INTO finance_bill_installments(id,tenant_id,bill_id,amount,receipt_no,actor_user_id,business_date)
   VALUES(gen_random_uuid(),t,b,50,'AUTO-50',a,d) RETURNING id INTO j;
 INSERT INTO finance_ledger(tenant_id,source_id,source_type,entry_type,amount,posted_at,description,actor_user_id,unit_id,installment_id)
   VALUES(t,b,'bill','income',50,clock_timestamp(),'Uji',a,u,j) RETURNING id INTO ledger;
 PERFORM accounting_process_spp_settlements();
 IF NOT EXISTS(SELECT 1 FROM accounting_spp_automation_jobs WHERE tenant_id=t AND source_id=ledger AND status='review')
   OR EXISTS(SELECT 1 FROM accounting_source_links WHERE tenant_id=t AND source_kind='ledger' AND source_id=ledger) THEN
   RAISE EXCEPTION 'Batas akrual tidak dijaga'; END IF;
 -- Disabling prevents queued work from creating a journal.
 INSERT INTO finance_bill_installments(id,tenant_id,bill_id,amount,receipt_no,actor_user_id,business_date)
   VALUES(gen_random_uuid(),t,b,20,'AUTO-20',a,d) RETURNING id INTO j;
 INSERT INTO finance_ledger(tenant_id,source_id,source_type,entry_type,amount,posted_at,description,actor_user_id,unit_id,installment_id)
   VALUES(t,b,'bill','income',20,clock_timestamp(),'Uji',a,u,j) RETURNING id INTO ledger;
 PERFORM accounting_spp_automation_set(t,a,'admin',gen_random_uuid(),p||'{"enabled":false}'::jsonb);
 PERFORM accounting_process_spp_settlements();
 IF NOT EXISTS(SELECT 1 FROM accounting_spp_automation_jobs WHERE tenant_id=t AND source_id=ledger AND status='review')
   OR EXISTS(SELECT 1 FROM accounting_source_links WHERE tenant_id=t AND source_kind='ledger' AND source_id=ledger) THEN
   RAISE EXCEPTION 'Antrean tetap diproses setelah dinonaktifkan'; END IF;
 IF (accounting_spp_automation_snapshot(t,a,'admin',e)->'config'->>'enabled')::boolean THEN RAISE EXCEPTION 'Otomatisasi masih aktif'; END IF;
 UPDATE profiles SET module_permissions='{"erp.action.create-journal":false}' WHERE tenant_id=t AND user_id=a;
 BEGIN
   PERFORM accounting_check_spp_automation_actor(t,a,'admin');
   RAISE EXCEPTION 'Izin yang dicabut masih diterima' USING ERRCODE='PZ001';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pass('Otomatisasi pelunasan opt-in, idempoten dan ditinjau sebelum posting');
SELECT * FROM finish(true);
ROLLBACK;
