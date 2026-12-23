BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(4);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('b8900000-0000-4000-8000-000000000001','fund-page-test','Uji','active'),
 ('b8900000-0000-4000-8000-000000000002','fund-page-other','Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('b8900000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000',
 'authenticated','authenticated','fund-'||n||'@example.invalid','',now(),'{}','{}',now(),now()
 FROM unnest(ARRAY['000000000011','000000000012','000000000021']) n;
INSERT INTO public.profiles(tenant_id,user_id,email,display_name,role,status) VALUES
 ('b8900000-0000-4000-8000-000000000001','b8900000-0000-4000-8000-000000000011','fund-000000000011@example.invalid','Maker','admin','active'),
 ('b8900000-0000-4000-8000-000000000001','b8900000-0000-4000-8000-000000000012','fund-000000000012@example.invalid','Checker','admin','active'),
 ('b8900000-0000-4000-8000-000000000002','b8900000-0000-4000-8000-000000000021','fund-000000000021@example.invalid','Other','admin','active');
DO $$
DECLARE
 t uuid:='b8900000-0000-4000-8000-000000000001';
 a uuid:='b8900000-0000-4000-8000-000000000011';
 b uuid:='b8900000-0000-4000-8000-000000000012';
 e uuid; f uuid; expense uuid; cash uuid; j uuid; p1 jsonb; p2 jsonb; original jsonb;
BEGIN
 e:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_entity','code','FP','name','Dana uji'))->>'id')::uuid;
 PERFORM set_config('test.fund_page_entity',e::text,true);
 f:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_fund','entityId',e,'code','D','name','Dana','restriction','external','terms','Uji'))->>'id')::uuid;
 expense:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','5100','name','Beban','kind','expense','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 cash:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_account','entityId',e,'code','1100','name','Kas','kind','asset','normalSide','debit','postingAllowed',true))->>'id')::uuid;
 PERFORM accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_period','entityId',e,'name','2027','startsOn','2027-01-01','endsOn','2027-12-31'));
 INSERT INTO public.accounting_fund_rules(tenant_id,entity_id,fund_id,account_id,starts_on,ends_on,ceiling,evidence,created_by,approved_by,approved_at)
 SELECT t,e,f,expense,'2027-01-01'::date+i,'2027-01-01'::date+i,100,'Kontrak uji',a,b,now() FROM generate_series(0,204) i;
 j:=(accounting_mutate(t,a,'admin',gen_random_uuid(),jsonb_build_object('action','create_journal','entityId',e,'date','2027-01-01','description','Beban uji',
   'lines',jsonb_build_array(jsonb_build_object('accountId',expense,'fundId',f,'debit','10','credit','0'),
     jsonb_build_object('accountId',cash,'debit','0','credit','10'))))->>'id')::uuid;
 PERFORM accounting_mutate(t,b,'admin',gen_random_uuid(),jsonb_build_object('action','post_journal','entityId',e,'id',j));
 p1:=accounting_restricted_fund_report_page(t,a,'admin',e,'2027-12-31',0);
 p2:=accounting_restricted_fund_report_page(t,a,'admin',e,'2027-12-31',200);
 original:=accounting_restricted_fund_report(t,a,'admin',e,'2027-12-31');
 IF jsonb_array_length(p1->'rows')<>200 OR jsonb_array_length(p2->'rows')<>5
   OR p1->>'nextOffset'<>'200' OR p2->'nextOffset'<>'null'::jsonb
   OR p1->>'revision' IS NULL OR p1->>'revision' IS DISTINCT FROM p2->>'revision'
   OR (p1->'rows')||(p2->'rows') IS DISTINCT FROM original->'rows' THEN
   RAISE EXCEPTION 'Paged restricted fund report differs from original'; END IF;
END $$;
SELECT ok(true,'All pages match original report including posted expenses');
SELECT throws_ok($q$SELECT accounting_restricted_fund_report_page('b8900000-0000-4000-8000-000000000001',
 'b8900000-0000-4000-8000-000000000021','admin',current_setting('test.fund_page_entity')::uuid,'2027-12-31',0)$q$,
 '42501',NULL,'Foreign actor denied');
SELECT throws_ok($q$SELECT accounting_restricted_fund_report_page('b8900000-0000-4000-8000-000000000001',
 'b8900000-0000-4000-8000-000000000011','admin',current_setting('test.fund_page_entity')::uuid,'2027-12-31',-1)$q$,
 '22023',NULL,'Invalid offset denied');
SELECT ok(has_function_privilege('service_role','public.accounting_restricted_fund_report_page(uuid,uuid,text,uuid,date,integer)','EXECUTE')
 AND NOT has_function_privilege('authenticated','public.accounting_restricted_fund_report_page(uuid,uuid,text,uuid,date,integer)','EXECUTE')
 AND NOT has_function_privilege('anon','public.accounting_restricted_fund_report_page(uuid,uuid,text,uuid,date,integer)','EXECUTE'),
 'Only server role may execute');
SELECT * FROM finish(true);
ROLLBACK;
