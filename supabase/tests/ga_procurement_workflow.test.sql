-- Synthetic procurement, stock and authorization checks. Everything rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status) VALUES
 ('e8450000-0000-4000-8000-000000000001','procurement-test','Pengadaan Uji','active'),
 ('e8450000-0000-4000-8000-000000000002','procurement-other','Tenant Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 SELECT ('e8450000-0000-4000-8000-'||n)::uuid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
  'procurement-'||n||'@example.invalid','',now(),'{}','{}',now(),now() FROM unnest(ARRAY['000000000011','000000000012']) n;
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8450000-0000-4000-8000-000000000011','e8450000-0000-4000-8000-000000000001','procurement-000000000011@example.invalid','Pemohon','admin','active','{"ga":true}'),
 ('e8450000-0000-4000-8000-000000000012','e8450000-0000-4000-8000-000000000001','procurement-000000000012@example.invalid','Pemeriksa','admin','active','{"ga":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO accounting_entities(id,tenant_id,code,name) VALUES
 ('e8450000-0000-4000-8000-000000000101','e8450000-0000-4000-8000-000000000001','ENT','Badan Uji');
INSERT INTO accounting_suppliers(id,tenant_id,entity_id,code,name,created_by) VALUES
 ('e8450000-0000-4000-8000-000000000102','e8450000-0000-4000-8000-000000000001','e8450000-0000-4000-8000-000000000101','SUP','Pemasok Uji','e8450000-0000-4000-8000-000000000011');
INSERT INTO ga_inventory_items(id,tenant_id,item_code,name,category,unit,quantity,client_request_id,created_by,updated_by) VALUES
 ('e8450000-0000-4000-8000-000000000103','e8450000-0000-4000-8000-000000000001','INV','Buku Uji','Alat Tulis Kantor','Pcs',10,gen_random_uuid(),'e8450000-0000-4000-8000-000000000011','e8450000-0000-4000-8000-000000000011');
CREATE TEMP TABLE purchase_test(id uuid, line_id uuid);
CREATE FUNCTION pg_temp.proc(actor uuid, request_id uuid, payload jsonb) RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.ga_procurement_mutate('e8450000-0000-4000-8000-000000000001',actor,'admin',request_id,payload)
$$;
SELECT ok(NOT has_function_privilege('authenticated','public.ga_procurement_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE'),'browser cannot call mutation');
SELECT ok(NOT has_function_privilege('authenticated','public.ga_procurement_catalog(uuid,uuid,text)','EXECUTE'),'browser cannot read catalog');
SELECT ok(has_function_privilege('service_role','public.ga_procurement_catalog(uuid,uuid,text)','EXECUTE'),'server can read catalog');
SELECT is(jsonb_array_length(public.ga_procurement_catalog('e8450000-0000-4000-8000-000000000001','e8450000-0000-4000-8000-000000000011','admin')->'suppliers'),1,'catalog returns scoped supplier');
SELECT throws_ok($q$SELECT public.ga_procurement_catalog('e8450000-0000-4000-8000-000000000002','e8450000-0000-4000-8000-000000000011','admin')$q$,'42501',NULL,'catalog rejects other tenant');
SELECT ok((SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class WHERE oid IN
 ('public.ga_purchase_requests'::regclass,'public.ga_purchase_lines'::regclass,'public.ga_purchase_orders'::regclass,'public.ga_purchase_events'::regclass)),'all tables force RLS');
INSERT INTO purchase_test(id) SELECT (pg_temp.proc('e8450000-0000-4000-8000-000000000011','e8450000-0000-4000-8000-000000000201',
 '{"action":"create","entityId":"e8450000-0000-4000-8000-000000000101","title":"Buku","lines":[{"inventoryId":"e8450000-0000-4000-8000-000000000103","description":"Buku Uji","quantity":5}]}')->>'id')::uuid;
UPDATE purchase_test SET line_id=(SELECT id FROM ga_purchase_lines WHERE request_id=purchase_test.id);
SELECT is((pg_temp.proc('e8450000-0000-4000-8000-000000000011','e8450000-0000-4000-8000-000000000201',
 '{"action":"create","entityId":"e8450000-0000-4000-8000-000000000101","title":"Buku","lines":[{"inventoryId":"e8450000-0000-4000-8000-000000000103","description":"Buku Uji","quantity":5}]}')->>'alreadyApplied')::boolean,true,'create replay is idempotent');
SELECT throws_ok($q$SELECT pg_temp.proc('e8450000-0000-4000-8000-000000000011','e8450000-0000-4000-8000-000000000201','{"action":"create"}')$q$,'23505',NULL,'reused key with different payload rejected');
SELECT throws_ok($q$SELECT public.ga_procurement_mutate('e8450000-0000-4000-8000-000000000002','e8450000-0000-4000-8000-000000000011','admin',gen_random_uuid(),'{"action":"create"}')$q$,'42501',NULL,'cross tenant denied');
SELECT throws_ok($q$SELECT pg_temp.proc('e8450000-0000-4000-8000-000000000011',gen_random_uuid(),jsonb_build_object('action','approve','purchaseId',id,'supplierId','e8450000-0000-4000-8000-000000000102','lines',jsonb_build_array(jsonb_build_object('id',line_id,'unitPrice',100)))) FROM purchase_test$q$,'23514',NULL,'requester cannot approve own request');
SELECT ok(pg_temp.proc('e8450000-0000-4000-8000-000000000012',gen_random_uuid(),jsonb_build_object('action','approve','purchaseId',id,'supplierId','e8450000-0000-4000-8000-000000000102','lines',jsonb_build_array(jsonb_build_object('id',line_id,'unitPrice',100)))) IS NOT NULL,'review creates order') FROM purchase_test;
SELECT is((SELECT count(*)::integer FROM ga_purchase_orders),1,'one order per request');
SELECT ok(pg_temp.proc('e8450000-0000-4000-8000-000000000012',gen_random_uuid(),jsonb_build_object('action','issue','purchaseId',id)) IS NOT NULL,'order issued') FROM purchase_test;
SELECT ok(pg_temp.proc('e8450000-0000-4000-8000-000000000012','e8450000-0000-4000-8000-000000000202',jsonb_build_object('action','receive','purchaseId',id,'lines',jsonb_build_array(jsonb_build_object('id',line_id,'quantity',3)))) IS NOT NULL,'partial receipt recorded') FROM purchase_test;
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id='e8450000-0000-4000-8000-000000000103'),13,'inventory increased once');
SELECT is((pg_temp.proc('e8450000-0000-4000-8000-000000000012','e8450000-0000-4000-8000-000000000202',jsonb_build_object('action','receive','purchaseId',id,'lines',jsonb_build_array(jsonb_build_object('id',line_id,'quantity',3))))->>'alreadyApplied')::boolean,true,'receipt replay is idempotent') FROM purchase_test;
SELECT throws_ok($q$SELECT pg_temp.proc('e8450000-0000-4000-8000-000000000012',gen_random_uuid(),jsonb_build_object('action','receive','purchaseId',id,'lines',jsonb_build_array(jsonb_build_object('id',line_id,'quantity',3)))) FROM purchase_test$q$,'23514',NULL,'over-receipt rejected');
SELECT ok(pg_temp.proc('e8450000-0000-4000-8000-000000000012',gen_random_uuid(),jsonb_build_object('action','receive','purchaseId',id,'lines',jsonb_build_array(jsonb_build_object('id',line_id,'quantity',2)))) IS NOT NULL,'remaining quantity received') FROM purchase_test;
SELECT is((SELECT status FROM ga_purchase_requests WHERE id=(SELECT id FROM purchase_test)),'received','completed status');
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id='e8450000-0000-4000-8000-000000000103'),15,'stock matches received total');
SELECT throws_ok($q$SELECT pg_temp.proc('e8450000-0000-4000-8000-000000000012',gen_random_uuid(),jsonb_build_object('action','cancel','purchaseId',id,'note','Uji')) FROM purchase_test$q$,'23514',NULL,'received order cannot be cancelled');
SELECT * FROM finish();
ROLLBACK;
