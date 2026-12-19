BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(3);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('a7900000-0000-4000-8000-000000000001','donation-recon','Uji','active'),
 ('a7900000-0000-4000-8000-000000000002','donation-recon-other','Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('a7900000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'recon-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('a7900000-0000-4000-8000-000000000001','a7900000-0000-4000-8000-000000000011','recon-000000000011@example.invalid','Pembuat','admin','active'),
 ('a7900000-0000-4000-8000-000000000001','a7900000-0000-4000-8000-000000000012','recon-000000000012@example.invalid','Pemeriksa','admin','active'),
 ('a7900000-0000-4000-8000-000000000002','a7900000-0000-4000-8000-000000000021','recon-000000000021@example.invalid','Lain','admin','active');
DO $$
DECLARE t uuid:='a7900000-0000-4000-8000-000000000001'; a uuid:='a7900000-0000-4000-8000-000000000011';
 c uuid:='a7900000-0000-4000-8000-000000000012'; e uuid; cash uuid; income uuid; fund uuid;
 campaign uuid; donation uuid; rule uuid; journal uuid; rev uuid; result jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"DR","name":"Uji"}')->>'id')::uuid;
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','100','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 income:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','400','name','Pendapatan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 fund:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,
   'code','F','name','Dana','restriction','external','terms','Uji'))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
   'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
 INSERT INTO public.donation_campaigns(tenant_id,title,fund_type,target_amount,client_request_id,created_by,updated_by)
   VALUES(t,'Zakat Uji','zakat',10000,gen_random_uuid(),a,a) RETURNING id INTO campaign;
 INSERT INTO public.donations(tenant_id,campaign_id,donor_name_snapshot,amount,fund_type,payment_method,received_at,
   receipt_number,client_request_id,created_by)
   VALUES(t,campaign,'Donatur Uji',1000,'zakat','cash','2027-02-01T05:00:00Z','UJI-1',gen_random_uuid(),a) RETURNING id INTO donation;
 INSERT INTO public.accounting_donation_rules(tenant_id,entity_id,campaign_id,payment_method,version,effective_on,
   debit_account_id,credit_account_id,fund_id,rationale,created_by)
   VALUES(t,e,campaign,'cash',1,'2027-01-01',cash,income,fund,'Dasar uji',a) RETURNING id INTO rule;
 journal:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
   'date','2027-02-01','description','Donasi uji','lines',jsonb_build_array(
   jsonb_build_object('accountId',cash,'fundId',fund,'debit','1000','credit','0'),
   jsonb_build_object('accountId',income,'fundId',fund,'debit','0','credit','1000'))))->>'id')::uuid;
 INSERT INTO public.accounting_donation_links(tenant_id,entity_id,donation_id,rule_id,journal_id,amount)
   VALUES(t,e,donation,rule,journal,1000);
 result:=accounting_donation_reconciliation(t,a,'admin',e,'2027-02-01','2027-02-28',0);
 IF (result->>'count')::int<>0 THEN RAISE EXCEPTION 'Draft included'; END IF;
 PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',journal));
 UPDATE public.donations SET status='voided',void_reason='Pembatalan uji',voided_by=a,voided_at='2027-02-15T05:00:00Z' WHERE id=donation;
 result:=accounting_donation_reconciliation(t,a,'admin',e,'2027-02-01','2027-02-28',0);
 IF result->'groups'->0->>'net'<>'1000' OR (result->>'reviewCount')::int<>1 THEN RAISE EXCEPTION 'Unreversed void missing: %',result; END IF;
 rev:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','reverse_journal','entityId',e,
   'id',journal,'date','2027-03-01','description','Koreksi uji'))->>'id')::uuid;
 result:=accounting_donation_reconciliation(t,a,'admin',e,'2027-03-01','2027-03-31',0);
 IF (result->>'count')::int<>0 THEN RAISE EXCEPTION 'Draft reversal included'; END IF;
 PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',rev));
 result:=accounting_donation_reconciliation(t,a,'admin',e,'2027-03-01','2027-03-31',0);
 IF result->'groups'->0->>'net'<>'-1000' OR result->'rows'->0->>'movement'<>'reversal'
   OR (result->>'reviewCount')::int<>0 THEN RAISE EXCEPTION 'Reversal invalid: %',result; END IF;
END $$;
SELECT ok(true,'Posted receipts and dated reversals reconcile; drafts excluded and voids flagged');
SELECT throws_ok($q$SELECT accounting_donation_reconciliation('a7900000-0000-4000-8000-000000000001',
 'a7900000-0000-4000-8000-000000000021','admin',gen_random_uuid(),'2027-01-01','2027-01-31',0)$q$,'42501',NULL,'tenant access denied');
SELECT ok(NOT has_function_privilege('authenticated','public.accounting_donation_reconciliation(uuid,uuid,text,uuid,date,date,integer)','EXECUTE'),'RPC is server only');
SELECT * FROM finish(true);
ROLLBACK;
