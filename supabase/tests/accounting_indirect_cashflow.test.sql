BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('d1000000-0000-4000-8000-000000000001','indirect-test','Uji arus kas','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('d1000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','indirect-maker@test.invalid','',now(),'{}','{}',now(),now()),
 ('d1000000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','indirect-checker@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('d1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000011','indirect-maker@test.invalid','Maker','admin','active'),
 ('d1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000012','indirect-checker@test.invalid','Checker','admin','active');
DO $$
DECLARE t uuid:='d1000000-0000-4000-8000-000000000001'; a uuid:='d1000000-0000-4000-8000-000000000011';
  b uuid:='d1000000-0000-4000-8000-000000000012'; e uuid; cash uuid; receivable uuid; income uuid;
  per uuid; j uuid; pol uuid; tmpl uuid; report uuid; req uuid:=gen_random_uuid(); p jsonb; src jsonb; result jsonb;
BEGIN
  IF has_table_privilege('authenticated','public.accounting_indirect_cashflows','SELECT')
    OR has_function_privilege('anon','public.accounting_indirect_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Direct access exposed'; END IF;
  e:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"IC","name":"Uji"}')->>'id')::uuid;
  cash:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','110','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  receivable:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','120','name','Piutang','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
  income:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','410','name','Penghasilan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
  per:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'))->>'id')::uuid;
  j:=(public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,'date','2026-06-01','description','Uji penerimaan','lines',jsonb_build_array(
    jsonb_build_object('accountId',cash,'debit','80','credit','0'),
    jsonb_build_object('accountId',receivable,'debit','20','credit','0'),
    jsonb_build_object('accountId',income,'debit','0','credit','100'))))->>'id')::uuid;
  PERFORM public.accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
  pol:=(public.accounting_presentation_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create','entityId',e,
    'name','Kebijakan uji','rationale','Dasar uji','mappings',jsonb_build_array(jsonb_build_object('accountId',income,'category','operating'))))->>'id')::uuid;
  PERFORM public.accounting_presentation_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',pol));
  tmpl:=(public.accounting_report_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_template','entityId',e,
    'name','Templat uji','profile','pesantren_2024','mappings',jsonb_build_array(
      jsonb_build_object('accountId',cash,'section','asset','label','Kas','isCash',true),
      jsonb_build_object('accountId',receivable,'section','asset','label','Piutang'),
      jsonb_build_object('accountId',income,'section','income_without','label','Penghasilan'))))->>'id')::uuid;
  PERFORM public.accounting_report_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve_template','entityId',e,'id',tmpl));
  PERFORM public.accounting_report_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','tag_cashflow','entityId',e,
    'journalId',j,'lineNo',1,'category','operating','reason','Penerimaan operasi'));
  PERFORM public.accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','close_period','entityId',e,'id',per,'reason','Tutup uji'));
  src:=public.accounting_indirect_source(t,a,'admin',e,pol,tmpl,per);
  IF src->>'operatingSurplus' IS DISTINCT FROM '100' OR src->>'directOperating' IS DISTINCT FROM '80'
    OR src->>'closingCash' IS DISTINCT FROM '80' THEN RAISE EXCEPTION 'Cash flow source mismatch: %',src; END IF;
  p:=jsonb_build_object('action','create','entityId',e,'periodId',per,'policyId',pol,'templateId',tmpl,
    'items',jsonb_build_array(jsonb_build_object('kind','working_capital','label','Kenaikan piutang','reference','Jurnal uji','amount','-20')));
  result:=public.accounting_indirect_mutate(t,a,'admin',req,p); report:=(result->>'id')::uuid;
  IF (public.accounting_indirect_mutate(t,a,'admin',req,p)->>'alreadyApplied')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Retry must be idempotent'; END IF;
  BEGIN
    PERFORM public.accounting_indirect_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',report));
    RAISE EXCEPTION 'Self approval allowed';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
  PERFORM public.accounting_indirect_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','approve','entityId',e,'id',report));
  result:=public.accounting_indirect_list(t,a,'admin',e);
  IF result->'reports'->0->'snapshot'->>'indirectOperating' IS DISTINCT FROM '80'
    OR result->'reports'->0->'snapshot'->>'difference' IS DISTINCT FROM '0'
    OR result->'reports'->0->>'approved_at' IS NULL THEN RAISE EXCEPTION 'Indirect reconciliation mismatch'; END IF;
END $$;
SELECT pass('Indirect operating cash flow reconciles and requires separate approval');
SELECT * FROM finish();
ROLLBACK;
