-- Synthetic report drilldown scope and authorization checks, rolled back in full.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(1);
INSERT INTO tenants(id,slug,name,status) VALUES
 ('d8470000-0000-4000-8000-000000000001','report-ledger-a','Laporan A','active'),
 ('d8470000-0000-4000-8000-000000000002','report-ledger-b','Laporan B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('d8470000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'report-ledger-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('d8470000-0000-4000-8000-000000000001','d8470000-0000-4000-8000-000000000011','report-ledger-000000000011@example.invalid','Pembuat','admin','active'),
 ('d8470000-0000-4000-8000-000000000001','d8470000-0000-4000-8000-000000000012','report-ledger-000000000012@example.invalid','Pemeriksa','admin','active'),
 ('d8470000-0000-4000-8000-000000000002','d8470000-0000-4000-8000-000000000021','report-ledger-000000000021@example.invalid','Lain','admin','active');
INSERT INTO organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id)
 SELECT ('d8470000-0000-4000-8000-'||n)::uuid,'d8470000-0000-4000-8000-000000000001','RL-'||n,'Unit '||n,
 'pesantren','active','d8470000-0000-4000-8000-000000000011','d8470000-0000-4000-8000-000000000011'
 FROM unnest(ARRAY['000000000031','000000000032']) n;
CREATE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected THEN RETURN; END IF; RAISE; END;
  RAISE EXCEPTION 'Expected %',expected;
END $$;
DO $$
DECLARE t uuid:='d8470000-0000-4000-8000-000000000001'; a uuid:='d8470000-0000-4000-8000-000000000011';
 c uuid:='d8470000-0000-4000-8000-000000000012'; other_a uuid:='d8470000-0000-4000-8000-000000000021';
 u uuid:='d8470000-0000-4000-8000-000000000031'; u2 uuid:='d8470000-0000-4000-8000-000000000032';
 e uuid; cash uuid; expense uuid; fund uuid; period uuid; j uuid; item jsonb; d jsonb;
BEGIN
 IF has_function_privilege('authenticated','public.accounting_report_ledger(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid,integer)','EXECUTE')
   OR NOT has_function_privilege('service_role','public.accounting_report_ledger(uuid,uuid,text,uuid,uuid,uuid,uuid,uuid,integer)','EXECUTE') THEN
   RAISE EXCEPTION 'Unexpected function privileges'; END IF;
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),'{"action":"create_entity","code":"RL","name":"Badan Uji"}')->>'id')::uuid;
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','110','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 expense:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','510','name','Beban','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 fund:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,'code','F','name','Dana','restriction','unrestricted'))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2025','startsOn','2025-01-01','endsOn','2025-12-31'));
 period:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2026','startsOn','2026-01-01','endsOn','2026-12-31'))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u));
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','link_unit','entityId',e,'unitId',u2));
 FOR item IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
   jsonb_build_object('date','2025-12-01','amount','10','fund',fund,'unit',u,'post',true),
   jsonb_build_object('date','2026-01-01','amount','20','fund',fund,'unit',u,'post',true),
   jsonb_build_object('date','2026-01-02','amount','30','fund',fund,'unit',u2,'post',true),
   jsonb_build_object('date','2026-01-03','amount','7','fund',null,'unit',u,'post',true),
   jsonb_build_object('date','2026-01-04','amount','99','fund',fund,'unit',u,'post',false))) LOOP
   j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,
     'date',item->>'date','description','Uji sumber','lines',jsonb_build_array(
       jsonb_build_object('accountId',expense,'unitId',item->>'unit','fundId',item->>'fund','debit',item->>'amount','credit','0'),
       jsonb_build_object('accountId',cash,'unitId',item->>'unit','debit','0','credit',item->>'amount'))))->>'id')::uuid;
   IF (item->>'post')::boolean THEN
     PERFORM accounting_mutate(t,c,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
   END IF;
 END LOOP;
 d:=accounting_report_ledger(t,a,'admin',e,expense,period,u,fund,0);
 IF d->>'opening'<>'10' OR d->>'movement'<>'20' OR d->>'closing'<>'30' OR (d->>'count')::int<>1
   OR d->'rows'->0->>'debit'<>'20' THEN RAISE EXCEPTION 'Incorrect scoped ledger: %',d; END IF;
 d:=accounting_report_ledger(t,a,'admin',e,expense,period,u,NULL,0);
 IF d->>'opening'<>'0' OR d->>'movement'<>'7' OR (d->>'count')::int<>1 THEN RAISE EXCEPTION 'Incorrect unassigned fund: %',d; END IF;
 d:=accounting_report_ledger(t,a,'admin',e,expense,period,NULL,fund,0);
 IF d->>'opening'<>'10' OR d->>'movement'<>'50' OR (d->>'count')::int<>2 THEN RAISE EXCEPTION 'Incorrect all-unit scope: %',d; END IF;
 PERFORM pg_temp.expect_state(format('SELECT accounting_report_ledger(%L,%L,%L,%L,%L,%L,%L,%L,0)',t,other_a,'admin',e,expense,period,u,fund),'42501');
 PERFORM pg_temp.expect_state(format('SELECT accounting_report_ledger(%L,%L,%L,%L,%L,%L,%L,%L,0)',t,a,'admin',e,expense,period,other_a,fund),'22023');
END $$;
SELECT ok(true,'Report source ledger respects period, unit, exact fund, posting and tenant');
SELECT * FROM finish();
ROLLBACK;
