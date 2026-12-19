BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('a7500000-0000-4000-8000-000000000001','nonprofit-release-test','Uji','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('a7500000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'nonprofit-release-'||n||'@example.invalid','',now(),'{}','{}',now(),now() FROM unnest(ARRAY['000000000011','000000000012']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('a7500000-0000-4000-8000-000000000001','a7500000-0000-4000-8000-000000000011','nonprofit-release-000000000011@example.invalid','Pembuat','admin','active'),
 ('a7500000-0000-4000-8000-000000000001','a7500000-0000-4000-8000-000000000012','nonprofit-release-000000000012@example.invalid','Pemeriksa','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='a7500000-0000-4000-8000-000000000001'; a uuid:='a7500000-0000-4000-8000-000000000011';
 c uuid:='a7500000-0000-4000-8000-000000000012'; e uuid; cash uuid; net uuid; f uuid; g uuid;
 per uuid; tpl uuid; j uuid; rel uuid; run uuid; p jsonb; snap jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"NPL","name":"Uji"}')->>'id')::uuid;
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','110','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 net:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,
   'code','310','name','Aset neto','kind','net_asset','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 f:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,
   'code','T','name','Terikat','restriction','external','terms','Uji'))->>'id')::uuid;
 g:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,
   'code','B','name','Bebas','restriction','unrestricted'))->>'id')::uuid;
 per:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,
   'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'))->>'id')::uuid;
 tpl:=(accounting_report_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_template','entityId',e,
   'name','Nonlaba','profile','pesantren_2024','mappings',jsonb_build_array(
     jsonb_build_object('accountId',cash,'section','asset','label','Kas','isCash',true),
     jsonb_build_object('accountId',net,'fundId',f,'section','net_with','label','Terikat'),
     jsonb_build_object('accountId',net,'fundId',g,'section','net_without','label','Bebas'))))->>'id')::uuid;
 PERFORM accounting_report_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_template','entityId',e,'id',tpl));
 j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
   'date','2027-02-01','kind','adjustment','description','Reklasifikasi','lines',jsonb_build_array(
   jsonb_build_object('accountId',net,'fundId',f,'debit','100','credit','0'),
   jsonb_build_object('accountId',net,'fundId',g,'debit','0','credit','100'))))->>'id')::uuid;
 PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 rel:=(accounting_release_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create','entityId',e,
   'journalId',j,'debitLine',1,'creditLine',2,'amount','60','evidence','Bukti uji'))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',e,'id',per,'reason','Uji'));
 p:=jsonb_build_object('action','save_report','entityId',e,'templateId',tpl,'periodId',per,'notes','Catatan uji');
 run:=(accounting_report_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
 PERFORM accounting_release_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',rel));
 PERFORM pg_temp.expect_state(format('SELECT accounting_report_mutate(%L,%L,%L,%L,%L)',t,c,'admin',gen_random_uuid(),
   jsonb_build_object('action','approve_report','entityId',e,'id',run)),'55000');
 snap:=accounting_report_preview(t,a,'admin',e,tpl,per,NULL,NULL);
 IF jsonb_array_length(snap->'releaseDisclosures')<>1 OR snap->'releaseDisclosures'->0->>'amount'<>'60'
   OR snap->'releaseDisclosures'->0->>'evidence'<>'Bukti uji' THEN RAISE EXCEPTION 'Disclosure missing: %',snap; END IF;
 snap:=accounting_report_preview(t,a,'admin',e,tpl,per,NULL,f);
 IF jsonb_array_length(snap->'releaseDisclosures')<>1 THEN RAISE EXCEPTION 'Fund scope missing'; END IF;
 run:=(accounting_report_mutate(t,a,'admin',gen_random_uuid(),p)->>'id')::uuid;
 PERFORM accounting_report_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_report','entityId',e,'id',run));
END $$;
SELECT ok(true,'Approved release disclosures are frozen in report snapshots and invalidate stale drafts');
SELECT ok(NOT has_function_privilege('authenticated','public.accounting_report_preview_base(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid)','EXECUTE'),
 'Base report preview is not directly accessible');
SELECT * FROM finish();
ROLLBACK;
