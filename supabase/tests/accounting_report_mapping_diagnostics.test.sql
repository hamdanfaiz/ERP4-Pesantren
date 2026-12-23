-- Scope and authorization of mapping diagnostics, using rolled-back synthetic journals.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status) VALUES
 ('d8510000-0000-4000-8000-000000000001','mapping-test-a','Uji A','active'),
 ('d8510000-0000-4000-8000-000000000002','mapping-test-b','Uji B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('d8510000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'mapping-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('d8510000-0000-4000-8000-000000000001','d8510000-0000-4000-8000-000000000011','mapping-000000000011@example.invalid','Pembuat','admin','active'),
 ('d8510000-0000-4000-8000-000000000001','d8510000-0000-4000-8000-000000000012','mapping-000000000012@example.invalid','Pemeriksa','admin','active'),
 ('d8510000-0000-4000-8000-000000000002','d8510000-0000-4000-8000-000000000021','mapping-000000000021@example.invalid','Lain','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='d8510000-0000-4000-8000-000000000001'; a uuid:='d8510000-0000-4000-8000-000000000011';
 c uuid:='d8510000-0000-4000-8000-000000000012'; other_a uuid:='d8510000-0000-4000-8000-000000000021';
 e uuid; cash uuid; expense uuid; fund uuid; period uuid; template uuid; j uuid; d jsonb; item jsonb;
BEGIN
 IF has_function_privilege('authenticated','public.accounting_report_mapping_diagnostics(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid,integer)','EXECUTE')
  OR NOT has_function_privilege('service_role','public.accounting_report_mapping_diagnostics(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid,integer)','EXECUTE') THEN
  RAISE EXCEPTION 'Unexpected privileges'; END IF;
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"MAP","name":"Badan Uji"}')->>'id')::uuid;
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','110','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 expense:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','510','name','Beban','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 fund:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,'code','F','name','Dana','restriction','unrestricted'))->>'id')::uuid;
 period:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'))->>'id')::uuid;
 template:=(accounting_report_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_template','entityId',e,'name','Templat uji',
  'mappings',jsonb_build_array(jsonb_build_object('accountId',cash,'section','asset','label','Kas','isCash',true),
   jsonb_build_object('accountId',expense,'fundId',fund,'section','expense_without','label','Beban'))))->>'id')::uuid;
 PERFORM accounting_report_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_template','entityId',e,'id',template));
 FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
   jsonb_build_object('date','2026-01-01','fund',fund,'post',true),
   jsonb_build_object('date','2026-01-02','fund',null,'post',true),
   jsonb_build_object('date','2026-01-03','fund',null,'post',false))) LOOP
  j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
    'date',item->>'date','description','Uji pemetaan','lines',jsonb_build_array(
      jsonb_build_object('accountId',expense,'fundId',item->>'fund','debit','10','credit','0'),
      jsonb_build_object('accountId',cash,'debit','0','credit','10'))))->>'id')::uuid;
  IF (item->>'post')::boolean THEN
   PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
  END IF;
 END LOOP;
 d:=accounting_report_mapping_diagnostics(t,a,'admin',e,template,period,NULL,NULL,0);
 IF (d->>'total')::int<>1 OR jsonb_array_length(d->'rows')<>1 OR d->'rows'->0->>'accountId'<>expense::text
   OR d->'rows'->0->>'fundId' IS NOT NULL THEN RAISE EXCEPTION 'Incorrect missing mapping: %',d; END IF;
 d:=accounting_report_mapping_diagnostics(t,a,'admin',e,template,period,NULL,fund,0);
 IF (d->>'total')::int<>0 OR jsonb_array_length(d->'rows')<>0 THEN RAISE EXCEPTION 'Incorrect fund scope: %',d; END IF;
 d:=accounting_report_mapping_diagnostics(t,a,'admin',e,template,period,NULL,NULL,50);
 IF jsonb_array_length(d->'rows')<>0 OR (d->>'total')::int<>1 THEN RAISE EXCEPTION 'Incorrect page: %',d; END IF;
 PERFORM pg_temp.expect_state(format('SELECT accounting_report_mapping_diagnostics(%L,%L,%L,%L,%L,%L,NULL,NULL,0)',t,other_a,'admin',e,template,period),'42501');
 PERFORM pg_temp.expect_state(format('SELECT accounting_report_mapping_diagnostics(%L,%L,%L,%L,%L,%L,NULL,NULL,-1)',t,a,'admin',e,template,period),'22023');
END $$;
SELECT ok(true,'Mapping diagnostics respect posting, fund, pagination and actor scope');
SELECT * FROM finish();
ROLLBACK;
