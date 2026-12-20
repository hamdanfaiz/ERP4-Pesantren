-- Independent policy versions per legal entity and unit, including posting guards.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('a8270000-0000-4000-8000-000000000001','coop-entity-test','Koperasi Uji','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a8270000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','coop-entity-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('a8270000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','coop-entity-b@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('a8270000-0000-4000-8000-000000000011','a8270000-0000-4000-8000-000000000001','coop-entity-a@example.invalid','Pembuat','admin','active'),
 ('a8270000-0000-4000-8000-000000000012','a8270000-0000-4000-8000-000000000001','coop-entity-b@example.invalid','Pemeriksa','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('a8270000-0000-4000-8000-000000000001','academic_grade_level','COOP-GRADE','VII','Jenjang uji','active','07','a8270000-0000-4000-8000-000000000011','a8270000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('a8270000-0000-4000-8000-000000000101','a8270000-0000-4000-8000-000000000001','COOP-UJI','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('a8270000-0000-4000-8000-000000000201','a8270000-0000-4000-8000-000000000001','a8270000-0000-4000-8000-000000000101','9840000007','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id)
 SELECT ('a8270000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'a8270000-0000-4000-8000-000000000001',
 'COOP-'||n,'Unit '||n,'pesantren','active','a8270000-0000-4000-8000-000000000011','a8270000-0000-4000-8000-000000000011'
 FROM generate_series(21,23) n;
DO $$
DECLARE t uuid:='a8270000-0000-4000-8000-000000000001'; a uuid:='a8270000-0000-4000-8000-000000000011';
 c uuid:='a8270000-0000-4000-8000-000000000012'; w uuid;
 e1 uuid; e2 uuid; e uuid; u uuid; cash uuid; liability uuid; rule_id uuid; first_rule uuid; later_rule uuid;
 ledger uuid; journal uuid; d date:=(now() AT TIME ZONE 'Asia/Jakarta')::date; n int;
BEGIN
 SELECT id INTO STRICT w FROM cooperative_wallets WHERE tenant_id=t AND student_id='a8270000-0000-4000-8000-000000000201';
 FOR n IN 1..2 LOOP
   e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_entity','code','COOP-'||n,'name','Badan '||n))->>'id')::uuid;
   IF n=1 THEN e1:=e; ELSE e2:=e; END IF;
   PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','Uji',
     'startsOn',date_trunc('year',d)::date,'endsOn',(date_trunc('year',d)+interval '1 year - 1 day')::date));
   cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
   liability:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','201','name','Titipan','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
   u:=CASE WHEN n=1 THEN 'a8270000-0000-4000-8000-000000000021'::uuid ELSE 'a8270000-0000-4000-8000-000000000023'::uuid END;
   PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
   rule_id:=(accounting_cooperative_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,'unitId',u,
     'event','topup','startsOn',d-2,'cashId',cash,'liabilityId',liability,'rationale','Kebijakan uji'))->>'id')::uuid;
   PERFORM accounting_cooperative_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',rule_id));
   IF n=1 THEN first_rule:=rule_id; END IF;
   IF n=1 THEN
     u:='a8270000-0000-4000-8000-000000000022';
     PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
     later_rule:=(accounting_cooperative_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,'unitId',u,
       'event','topup','startsOn',d-1,'cashId',cash,'liabilityId',liability,'rationale','Unit lain'))->>'id')::uuid;
     PERFORM accounting_cooperative_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',later_rule));
   END IF;
 END LOOP;
 rule_id:=(top_up_cooperative_wallet(t,a,w,100,'Uji koperasi',gen_random_uuid())->>'id')::uuid;
 SELECT id INTO ledger FROM finance_ledger WHERE tenant_id=t AND source_type='cooperative_wallet' AND source_id=rule_id;
 journal:=(accounting_cooperative_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e1,
   'ruleId',first_rule,'ledgerId',ledger))->>'id')::uuid;
 PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e1,'id',journal));
 IF NOT EXISTS(SELECT 1 FROM accounting_journals WHERE tenant_id=t AND id=journal AND status='posted') THEN
   RAISE EXCEPTION 'Aturan entitas dan unit lain menghalangi posting'; END IF;
 rule_id:=(top_up_cooperative_wallet(t,a,w,100,'Uji versi berikutnya',gen_random_uuid())->>'id')::uuid;
 SELECT id INTO ledger FROM finance_ledger WHERE tenant_id=t AND source_type='cooperative_wallet' AND source_id=rule_id;
 journal:=(accounting_cooperative_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e1,
   'ruleId',first_rule,'ledgerId',ledger))->>'id')::uuid;
 SELECT unit_id,cash_id,liability_id INTO u,cash,liability FROM accounting_cooperative_rules WHERE id=first_rule;
 later_rule:=(accounting_cooperative_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e1,
   'unitId',u,'event','topup','startsOn',d-1,'cashId',cash,'liabilityId',liability,'rationale','Versi unit baru'))->>'id')::uuid;
 PERFORM accounting_cooperative_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e1,'id',later_rule));
 BEGIN
   PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e1,'id',journal));
   RAISE EXCEPTION 'Versi lama masih dapat diposting' USING ERRCODE='PZ001';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
 BEGIN
   PERFORM accounting_cooperative_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e1,
     'ruleId',first_rule,'ledgerId',ledger));
   RAISE EXCEPTION 'Versi lama masih dapat digunakan' USING ERRCODE='PZ001';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
END $$;
SELECT pass('Aturan koperasi independen per entitas dan unit');
SELECT * FROM finish(true);
ROLLBACK;
