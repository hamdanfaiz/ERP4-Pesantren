-- Synthetic inconsistent operational receipts must never over-apply an accrual.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status,time_zone) VALUES
 ('a8210000-0000-4000-8000-000000000001','spp-cap-test','SPP Cap Test','active','Asia/Jakarta');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a8210000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-cap-a@example.invalid','',now(),'{}','{}',now(),now()),
 ('a8210000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','spp-cap-b@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('a8210000-0000-4000-8000-000000000011','a8210000-0000-4000-8000-000000000001','spp-cap-a@example.invalid','Pembuat','admin','active'),
 ('a8210000-0000-4000-8000-000000000012','a8210000-0000-4000-8000-000000000001','spp-cap-b@example.invalid','Pemeriksa','admin','active');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('a8210000-0000-4000-8000-000000000001','academic_grade_level','CAP-GRADE','VII','Jenjang uji','active','07','a8210000-0000-4000-8000-000000000011','a8210000-0000-4000-8000-000000000011'),
 ('a8210000-0000-4000-8000-000000000001','finance_fee_type','CAP-SPP','SPP','Biaya uji','active',NULL,'a8210000-0000-4000-8000-000000000011','a8210000-0000-4000-8000-000000000011');
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('a8210000-0000-4000-8000-000000000101','a8210000-0000-4000-8000-000000000001','CAP-UJI','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('a8210000-0000-4000-8000-000000000201','a8210000-0000-4000-8000-000000000001','a8210000-0000-4000-8000-000000000101','9840000002','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');
INSERT INTO public.organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('a8210000-0000-4000-8000-000000000021','a8210000-0000-4000-8000-000000000001','CAP','Unit Uji','pesantren','active','a8210000-0000-4000-8000-000000000011','a8210000-0000-4000-8000-000000000011');
INSERT INTO public.finance_bills(id,tenant_id,student_id,student_name,fee_type,period,amount,created_by_user_id,organization_unit_id,payment_type) VALUES
 ('a8210000-0000-4000-8000-000000000301','a8210000-0000-4000-8000-000000000001','a8210000-0000-4000-8000-000000000201','Santri Uji','SPP','Uji',100,'a8210000-0000-4000-8000-000000000011','a8210000-0000-4000-8000-000000000021','tuition');
DO $$
DECLARE t uuid:='a8210000-0000-4000-8000-000000000001'; a uuid:='a8210000-0000-4000-8000-000000000011';
 c uuid:='a8210000-0000-4000-8000-000000000012'; u uuid:='a8210000-0000-4000-8000-000000000021';
 b uuid:='a8210000-0000-4000-8000-000000000301'; e uuid; cash uuid; receivable uuid; income uuid; liability uuid;
 rule_id uuid; accr_rule uuid; adv_rule uuid; j uuid; first_j uuid; rev uuid; src uuid; src1 uuid; src2 uuid; n int;
 p jsonb; page_one jsonb; page_two jsonb; cursor_value jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"CAP","name":"Uji"}')->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','Uji','startsOn','2027-01-01','endsOn','2027-12-31'));
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','101','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 receivable:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','102','name','Piutang','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 income:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','401','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 liability:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','201','name','Uang muka','kind','liability','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 FOR n IN 1..2 LOOP
   p:=jsonb_build_object('action','create_rule','entityId',e,'event',CASE WHEN n=1 THEN 'accrual' ELSE 'advance' END,
     'effectiveOn','2027-01-01','debitAccountId',CASE WHEN n=1 THEN receivable ELSE cash END,
     'creditAccountId',CASE WHEN n=1 THEN income ELSE liability END,'rationale','Kebijakan uji');
   rule_id:=(accounting_spp_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
   PERFORM accounting_spp_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',rule_id));
   IF n=1 THEN accr_rule:=rule_id; ELSE adv_rule:=rule_id; END IF;
 END LOOP;
 -- Deliberately inconsistent receipts total 110 against an accrual of 100.
 FOR n IN 1..2 LOOP
   src:=gen_random_uuid();
   INSERT INTO public.finance_bill_installments(id,tenant_id,bill_id,amount,receipt_no,actor_user_id,business_date)
     VALUES(src,t,b,CASE WHEN n=1 THEN 60 ELSE 50 END,'CAP-'||n,a,'2027-01-15');
   INSERT INTO public.finance_ledger(tenant_id,source_id,source_type,entry_type,amount,posted_at,description,actor_user_id,installment_id,unit_id)
     VALUES(t,b,'bill','income',CASE WHEN n=1 THEN 60 ELSE 50 END,'2027-01-15 08:00+07','Uji',a,src,u)
     RETURNING id INTO src;
   IF n=1 THEN src1:=src; ELSE src2:=src; END IF;
 END LOOP;
 FOR n IN 1..3 LOOP
   p:=jsonb_build_object('action','create_from_source','entityId',e,'ruleId',CASE WHEN n=1 THEN accr_rule ELSE adv_rule END,
     'sourceId',CASE n WHEN 1 THEN b WHEN 2 THEN src1 ELSE src2 END,
     'date',CASE WHEN n=1 THEN '2027-02-01' ELSE '2027-01-15' END,'description','Jurnal uji');
   j:=(accounting_spp_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
   PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 END LOOP;
 page_one:=accounting_spp_advance_page(t,a,'admin',e,NULL,NULL,1);
 cursor_value:=page_one->'nextCursor';
 IF jsonb_array_length(page_one->'sources')<>1 OR cursor_value IS NULL OR cursor_value='null'::jsonb THEN
   RAISE EXCEPTION 'Halaman pertama penerimaan salah'; END IF;
 page_two:=accounting_spp_advance_page(t,a,'admin',e,(cursor_value->>'date')::date,(cursor_value->>'id')::uuid,1);
 IF jsonb_array_length(page_two->'sources')<>1 OR page_two->'nextCursor'<>'null'::jsonb
   OR page_one->'sources'->0->>'source_id'=page_two->'sources'->0->>'source_id' THEN
   RAISE EXCEPTION 'Halaman kedua penerimaan salah'; END IF;
 p:=jsonb_build_object('action','apply_advance','entityId',e,'sourceId',src1,'date','2027-02-02');
 first_j:=(accounting_spp_apply_advance(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
 IF jsonb_array_length(accounting_spp_advance_candidates(t,a,'admin',e))<>0 THEN
   RAISE EXCEPTION 'Over-cap candidate was offered'; END IF;
 BEGIN
   PERFORM accounting_spp_apply_advance(t,a,'admin',gen_random_uuid(),p||jsonb_build_object('sourceId',src2));
   RAISE EXCEPTION 'Over-cap application accepted' USING ERRCODE='PZ001';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 -- A discarded draft releases its reservation.
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','discard_journal','entityId',e,'id',first_j));
 IF jsonb_array_length(accounting_spp_advance_candidates(t,a,'admin',e))<>2 THEN RAISE EXCEPTION 'Reservation not released'; END IF;
END $$;
SELECT pass('Advance reservations cannot exceed accrued tuition');
SELECT * FROM finish(true);
ROLLBACK;
