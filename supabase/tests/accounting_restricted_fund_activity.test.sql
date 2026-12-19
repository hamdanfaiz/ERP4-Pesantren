BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('a7200000-0000-4000-8000-000000000001','fund-activity-test','Uji dana','active'),
 ('a7200000-0000-4000-8000-000000000002','fund-activity-other','Uji lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('a7200000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'fund-activity-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('a7200000-0000-4000-8000-000000000001','a7200000-0000-4000-8000-000000000011','fund-activity-000000000011@example.invalid','Pembuat','admin','active'),
 ('a7200000-0000-4000-8000-000000000001','a7200000-0000-4000-8000-000000000012','fund-activity-000000000012@example.invalid','Pemeriksa','admin','active'),
 ('a7200000-0000-4000-8000-000000000002','a7200000-0000-4000-8000-000000000021','fund-activity-000000000021@example.invalid','Lain','admin','active');
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='a7200000-0000-4000-8000-000000000001'; a uuid:='a7200000-0000-4000-8000-000000000011';
 c uuid:='a7200000-0000-4000-8000-000000000012'; other_a uuid:='a7200000-0000-4000-8000-000000000021';
 e uuid; cash uuid; income uuid; expense uuid; net uuid; fund uuid; rule uuid; j uuid; item jsonb; report jsonb; row_data jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"ACT","name":"Uji"}')->>'id')::uuid;
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','110','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 income:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','410','name','Penghasilan','kind','income','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 expense:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','510','name','Beban','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 net:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','310','name','Aset neto','kind','net_asset','normalSide','credit','postingAllowed',true))->>'id')::uuid;
 fund:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,'code','BOS','name','Dana uji','restriction','external','terms','Ketentuan uji'))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'));
 rule:=(accounting_fund_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_rule','entityId',e,'fundId',fund,
   'accountId',expense,'startsOn','2026-01-01','endsOn','2026-12-31','ceiling','500','evidence','Bukti uji'))->>'id')::uuid;
 PERFORM accounting_fund_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','approve_rule','entityId',e,'id',rule));
 FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
   jsonb_build_object('date','2026-01-01','account',income,'amount','1000','credit',true),
   jsonb_build_object('date','2026-02-01','account',income,'amount','500','credit',true),
   jsonb_build_object('date','2026-02-02','account',expense,'amount','200','credit',false),
   jsonb_build_object('date','2026-02-03','account',net,'amount','100','credit',false)
 )) LOOP
   j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
     'date',item->>'date','description','Uji','lines',jsonb_build_array(
       jsonb_build_object('accountId',item->>'account','fundId',fund,'debit',CASE WHEN (item->>'credit')::boolean THEN '0' ELSE item->>'amount' END,
         'credit',CASE WHEN (item->>'credit')::boolean THEN item->>'amount' ELSE '0' END),
       jsonb_build_object('accountId',cash,'debit',CASE WHEN (item->>'credit')::boolean THEN item->>'amount' ELSE '0' END,
         'credit',CASE WHEN (item->>'credit')::boolean THEN '0' ELSE item->>'amount' END))))->>'id')::uuid;
   PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 END LOOP;
 -- Drafts must not enter the report.
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
   'date','2026-02-04','description','Draf','lines',jsonb_build_array(
   jsonb_build_object('accountId',income,'fundId',fund,'debit','0','credit','999'),
   jsonb_build_object('accountId',cash,'debit','999','credit','0'))));
 report:=accounting_restricted_fund_activity(t,a,'admin',e,'2026-02-01','2026-02-28',fund,0);
 row_data:=report->'rows'->0;
 IF jsonb_array_length(report->'rows')<>1 OR row_data->>'opening'<>'1000' OR row_data->>'income'<>'500'
   OR row_data->>'expense'<>'200' OR row_data->>'netAssetMovement'<>'-100' OR row_data->>'closing'<>'1200'
   OR jsonb_array_length(report->'detail')<>3 THEN RAISE EXCEPTION 'Incorrect activity: %',report; END IF;
 PERFORM pg_temp.expect_state(format('SELECT accounting_restricted_fund_activity(%L,%L,%L,%L,%L,%L,NULL,0)',t,other_a,'admin',e,'2026-02-01','2026-02-28'),'42501');
 PERFORM pg_temp.expect_state(format('SELECT accounting_restricted_fund_activity(%L,%L,%L,%L,%L,%L,NULL,0)',
   'a7200000-0000-4000-8000-000000000002',other_a,'admin',e,'2026-02-01','2026-02-28'),'P0002');
 PERFORM pg_temp.expect_state(format('SELECT accounting_restricted_fund_activity(%L,%L,%L,%L,%L,%L,NULL,0)',t,a,'admin',e,'2026-02-28','2026-02-01'),'22023');
END $$;
SELECT ok(true,'Posted restricted fund movements reconcile with opening and closing balances');
SELECT ok(NOT has_function_privilege('authenticated','public.accounting_restricted_fund_activity(uuid,uuid,text,uuid,date,date,uuid,integer)','EXECUTE'),
  'Client cannot call report directly');
SELECT * FROM finish();
ROLLBACK;
