-- Synthetic kitchen planning and inventory checks. Everything rolls back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status) VALUES
 ('e8460000-0000-4000-8000-000000000001','kitchen-test','Dapur Uji','active'),
 ('e8460000-0000-4000-8000-000000000002','kitchen-other','Tenant Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e8460000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'kitchen-test@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000001','kitchen-test@example.invalid','Dapur Uji','admin','active','{"ga":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO ga_inventory_items(id,tenant_id,item_code,name,category,unit,quantity,inventory_scope,client_request_id,created_by,updated_by) VALUES
 ('e8460000-0000-4000-8000-000000000101','e8460000-0000-4000-8000-000000000001','B1','Beras Uji','Bahan Pokok','Pcs',10,'kitchen',gen_random_uuid(),'e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000011'),
 ('e8460000-0000-4000-8000-000000000102','e8460000-0000-4000-8000-000000000001','B2','Telur Uji','Protein','Pcs',2,'kitchen',gen_random_uuid(),'e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000011');
INSERT INTO ga_inventory_items(id,tenant_id,item_code,name,category,unit,quantity,client_request_id,created_by,updated_by) VALUES
 ('e8460000-0000-4000-8000-000000000103','e8460000-0000-4000-8000-000000000001','F1','Barang Sarana','Konsumsi','Pcs',5,gen_random_uuid(),'e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000011');
SELECT is((SELECT category_reference_domain FROM ga_inventory_items WHERE id='e8460000-0000-4000-8000-000000000101'),
  'kitchen_inventory_category','Kitchen uses its own category catalog');
SELECT is((SELECT category_reference_domain FROM ga_inventory_items WHERE id='e8460000-0000-4000-8000-000000000103'),
  'ga_inventory_category','Facilities retains its category catalog');
SELECT throws_ok($q$INSERT INTO ga_inventory_items(tenant_id,item_code,name,category,category_reference_id,unit,quantity,inventory_scope,client_request_id,created_by,updated_by)
 SELECT 'e8460000-0000-4000-8000-000000000001','X1','Salah kategori',name,id,'Pcs',1,'kitchen',gen_random_uuid(),
 'e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000011'
 FROM tenant_reference_items WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND domain='ga_inventory_category' AND code='KONSUMSI'
 $q$,'23503',NULL,'Kitchen rejects Facilities category');
SELECT throws_ok($q$SELECT public.adjust_ga_inventory_stock('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000101',1,'uji',gen_random_uuid())$q$,'P0002',NULL,'Facilities cannot adjust kitchen stock');
SELECT throws_ok($q$SELECT public.adjust_kitchen_inventory_stock('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000103',1,'uji',gen_random_uuid())$q$,'P0002',NULL,'Kitchen cannot adjust Facilities stock');
SELECT throws_ok($q$SELECT public.ga_kitchen_mutate('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011','admin',gen_random_uuid(),'{"action":"recipe","name":"Sarana","yield":1,"allergens":[],"reviewed":true,"ingredients":[{"itemId":"e8460000-0000-4000-8000-000000000103","quantity":1}]}')$q$,'23514',NULL,'recipe cannot reference Facilities stock');
CREATE TEMP TABLE inventory_scope_test(kitchen_item uuid, facilities_item uuid, transferred_item uuid, transfer_category uuid);
INSERT INTO inventory_scope_test(transfer_category)
SELECT id FROM tenant_reference_items WHERE tenant_id='e8460000-0000-4000-8000-000000000001'
  AND domain='kitchen_inventory_category' AND code='BAHAN_PANGAN' AND status='active';
SELECT ok((SELECT transfer_category IS NOT NULL FROM inventory_scope_test),'admin profile seeds an active Kitchen category');
UPDATE inventory_scope_test SET kitchen_item=(public.manage_kitchen_inventory_item(
 'e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 '{"action":"create","itemCode":"K-WRITER","name":"Minyak Uji","category":"Bahan Pangan Lain","initialQuantity":4,"minimumQuantity":1,"unit":"Pcs","unitCost":2,"location":"Dapur","clientRequestId":"e8460000-0000-4000-8000-000000000301"}'::jsonb)->>'id')::uuid;
UPDATE inventory_scope_test SET facilities_item=(public.manage_ga_inventory_item(
 'e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 '{"action":"create","itemCode":"F-WRITER","name":"Sabun Uji","category":"Konsumsi","initialQuantity":3,"minimumQuantity":1,"unit":"Pcs","unitCost":2,"location":"Asrama","clientRequestId":"e8460000-0000-4000-8000-000000000302"}'::jsonb)->>'id')::uuid;
SELECT is((SELECT inventory_scope FROM ga_inventory_items WHERE id=(SELECT kitchen_item FROM inventory_scope_test)),'kitchen','Kitchen writer creates Kitchen-scoped stock');
SELECT is((SELECT category_reference_domain FROM ga_inventory_items WHERE id=(SELECT kitchen_item FROM inventory_scope_test)),
  'kitchen_inventory_category','Kitchen writer resolves the Kitchen category domain');
SELECT is((SELECT inventory_scope FROM ga_inventory_items WHERE id=(SELECT facilities_item FROM inventory_scope_test)),'general','Facilities writer creates general stock');
SELECT is((SELECT category_reference_domain FROM ga_inventory_items WHERE id=(SELECT facilities_item FROM inventory_scope_test)),
  'ga_inventory_category','Facilities writer keeps the Facilities category domain');
SELECT throws_ok($q$SELECT public.manage_ga_inventory_item('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 jsonb_build_object('action','update','id',(SELECT kitchen_item FROM inventory_scope_test),
 'itemCode',(SELECT item_code FROM ga_inventory_items WHERE id=(SELECT kitchen_item FROM inventory_scope_test)),
 'name','Minyak Uji','category','Bahan Pangan Lain','minimumQuantity',1,'unit','Pcs','unitCost',2,'location','Dapur','clientRequestId','e8460000-0000-4000-8000-000000000303'))$q$,
 '42501',NULL,'Facilities writer cannot update Kitchen stock');
SELECT throws_ok($q$SELECT public.manage_kitchen_inventory_item('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 jsonb_build_object('action','update','id',(SELECT facilities_item FROM inventory_scope_test),
 'itemCode',(SELECT item_code FROM ga_inventory_items WHERE id=(SELECT facilities_item FROM inventory_scope_test)),
 'name','Sabun Uji','category','Konsumsi','minimumQuantity',1,'unit','Pcs','unitCost',2,'location','Asrama','clientRequestId','e8460000-0000-4000-8000-000000000304'))$q$,
 '42501',NULL,'Kitchen writer cannot update Facilities stock');
UPDATE inventory_scope_test SET transferred_item='e8460000-0000-4000-8000-000000000103';
SELECT is((public.transfer_ga_inventory_to_kitchen('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 (SELECT transferred_item FROM inventory_scope_test),'e8460000-0000-4000-8000-000000000305',(SELECT transfer_category FROM inventory_scope_test))->>'replayed')::boolean,
 false,'explicit transfer moves a Facilities item once');
SELECT is((SELECT inventory_scope FROM ga_inventory_items WHERE id=(SELECT transferred_item FROM inventory_scope_test)),'kitchen','transferred item is Kitchen-scoped');
SELECT is((SELECT category_reference_domain FROM ga_inventory_items WHERE id=(SELECT transferred_item FROM inventory_scope_test)),
 'kitchen_inventory_category','transfer replaces the category with a Kitchen reference');
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id=(SELECT transferred_item FROM inventory_scope_test)),5,'transfer preserves stock balance');
SELECT is((SELECT before_data->>'category_reference_domain' FROM ga_inventory_item_events
 WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND client_request_id='e8460000-0000-4000-8000-000000000305'),
 'ga_inventory_category','transfer audit retains the original category domain');
SELECT is((SELECT before_data->>'category_reference_id' FROM ga_inventory_item_events
 WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND client_request_id='e8460000-0000-4000-8000-000000000305'),
 (SELECT id::text FROM tenant_reference_items WHERE tenant_id='e8460000-0000-4000-8000-000000000001'
   AND domain='ga_inventory_category' AND name='Konsumsi' AND status='active' LIMIT 1),
 'transfer audit retains the original category reference ID');
SELECT is((SELECT before_data->>'category' FROM ga_inventory_item_events
 WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND client_request_id='e8460000-0000-4000-8000-000000000305'),
 'Konsumsi','transfer audit retains the original category label');
SELECT is((SELECT after_data->>'category_reference_domain' FROM ga_inventory_item_events
 WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND client_request_id='e8460000-0000-4000-8000-000000000305'),
 'kitchen_inventory_category','transfer audit records the Kitchen category domain');
SELECT is((SELECT after_data->>'category_reference_id' FROM ga_inventory_item_events
 WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND client_request_id='e8460000-0000-4000-8000-000000000305'),
 (SELECT transfer_category::text FROM inventory_scope_test),'transfer audit records the Kitchen category reference ID');
SELECT is((SELECT after_data->>'category' FROM ga_inventory_item_events
 WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND client_request_id='e8460000-0000-4000-8000-000000000305'),
 'Bahan Pangan Lain','transfer audit records the Kitchen category label');
SELECT is((public.transfer_ga_inventory_to_kitchen('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 (SELECT transferred_item FROM inventory_scope_test),'e8460000-0000-4000-8000-000000000305',(SELECT transfer_category FROM inventory_scope_test))->>'replayed')::boolean,
 true,'transfer replay is idempotent');
SELECT throws_ok($q$SELECT public.adjust_ga_inventory_stock('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 (SELECT transferred_item FROM inventory_scope_test),1,'uji',gen_random_uuid())$q$,'P0002',NULL,'Facilities stock adjustment stays isolated after transfer');
CREATE FUNCTION pg_temp.kitchen(req uuid,p jsonb) RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.ga_kitchen_mutate('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011','admin',req,p)
$$;
CREATE TEMP TABLE kitchen_test(recipe uuid, plan uuid, big_plan uuid);
SELECT ok(NOT has_function_privilege('authenticated','public.ga_kitchen_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE'),'browser cannot mutate');
SELECT ok(has_function_privilege('service_role','public.ga_kitchen_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE'),'server can mutate');
SELECT ok((SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class WHERE oid IN
 ('public.ga_kitchen_recipes'::regclass,'public.ga_kitchen_ingredients'::regclass,'public.ga_kitchen_plans'::regclass,'public.ga_kitchen_events'::regclass)),'all tables force RLS');
SELECT throws_ok($q$SELECT public.ga_kitchen_mutate('e8460000-0000-4000-8000-000000000002','e8460000-0000-4000-8000-000000000011','admin',gen_random_uuid(),'{}')$q$,'42501',NULL,'other tenant denied');
INSERT INTO kitchen_test(recipe) SELECT (pg_temp.kitchen('e8460000-0000-4000-8000-000000000201',
 '{"action":"recipe","name":"Menu Uji","yield":2,"allergens":["egg"],"reviewed":true,"ingredients":[{"itemId":"e8460000-0000-4000-8000-000000000101","quantity":3},{"itemId":"e8460000-0000-4000-8000-000000000102","quantity":2}]}')->>'id')::uuid;
SELECT is((pg_temp.kitchen('e8460000-0000-4000-8000-000000000201',
 '{"action":"recipe","name":"Menu Uji","yield":2,"allergens":["egg"],"reviewed":true,"ingredients":[{"itemId":"e8460000-0000-4000-8000-000000000101","quantity":3},{"itemId":"e8460000-0000-4000-8000-000000000102","quantity":2}]}')->>'alreadyApplied')::boolean,true,'recipe replay idempotent');
SELECT throws_ok($q$SELECT pg_temp.kitchen('e8460000-0000-4000-8000-000000000201','{"action":"plan"}')$q$,'23505',NULL,'changed replay rejected');
UPDATE kitchen_test SET plan=(pg_temp.kitchen(gen_random_uuid(),jsonb_build_object('action','plan','recipeId',recipe,'date','2026-12-21','meal','lunch','portions',2))->>'id')::uuid;
UPDATE kitchen_test SET big_plan=(pg_temp.kitchen(gen_random_uuid(),jsonb_build_object('action','plan','recipeId',recipe,'date','2026-12-22','meal','lunch','portions',4))->>'id')::uuid;
SELECT throws_ok($q$SELECT pg_temp.kitchen(gen_random_uuid(),jsonb_build_object('action','produce','planId',big_plan)) FROM kitchen_test$q$,'23514',NULL,'insufficient stock rejects production');
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id='e8460000-0000-4000-8000-000000000101' AND tenant_id='e8460000-0000-4000-8000-000000000001'),10,'failed production rolls back all stock');
SELECT ok(pg_temp.kitchen('e8460000-0000-4000-8000-000000000202',jsonb_build_object('action','produce','planId',plan)) IS NOT NULL,'production recorded') FROM kitchen_test;
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id='e8460000-0000-4000-8000-000000000101' AND tenant_id='e8460000-0000-4000-8000-000000000001'),7,'first ingredient consumed');
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id='e8460000-0000-4000-8000-000000000102' AND tenant_id='e8460000-0000-4000-8000-000000000001'),0,'second ingredient consumed');
SELECT is((pg_temp.kitchen('e8460000-0000-4000-8000-000000000202',jsonb_build_object('action','produce','planId',plan))->>'alreadyApplied')::boolean,true,'production replay idempotent') FROM kitchen_test;
SELECT ok(pg_temp.kitchen(gen_random_uuid(),jsonb_build_object('action','cancel','planId',big_plan)) IS NOT NULL,'planned menu can be cancelled') FROM kitchen_test;
SELECT throws_ok($q$SELECT pg_temp.kitchen(gen_random_uuid(),jsonb_build_object('action','cancel','planId',plan)) FROM kitchen_test$q$,'23514',NULL,'produced menu cannot be cancelled');
CREATE FUNCTION pg_temp.actual(req uuid,p jsonb) RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.ga_kitchen_produce_actual('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011','admin',req,p)
$$;
ALTER TABLE kitchen_test ADD COLUMN actual_plan uuid, ADD COLUMN actual_payload jsonb;
UPDATE kitchen_test SET actual_plan=(pg_temp.kitchen(gen_random_uuid(),jsonb_build_object(
 'action','plan','recipeId',recipe,'date','2026-12-23','meal','lunch','portions',2))->>'id')::uuid;
UPDATE kitchen_test SET actual_payload=jsonb_build_object('action','produce-actual','planId',actual_plan,'actualPortions',1,
 'items',jsonb_build_array(jsonb_build_object('itemId','e8460000-0000-4000-8000-000000000101','quantity',2),
 jsonb_build_object('itemId','e8460000-0000-4000-8000-000000000102','quantity',0)),'reason','Porsi aktual lebih sedikit');
SELECT ok(NOT has_function_privilege('authenticated','public.ga_kitchen_produce_actual(uuid,uuid,text,uuid,jsonb)','EXECUTE'),'browser cannot record actual production');
SELECT ok(has_function_privilege('service_role','public.ga_kitchen_produce_actual(uuid,uuid,text,uuid,jsonb)','EXECUTE'),'server can record actual production');
SELECT throws_ok($q$SELECT pg_temp.actual(gen_random_uuid(),actual_payload||'{"reason":""}') FROM kitchen_test$q$,'22023',NULL,'variance requires reason');
SELECT throws_ok($q$SELECT pg_temp.actual(gen_random_uuid(),jsonb_set(actual_payload,'{items}',(actual_payload->'items')-1)) FROM kitchen_test$q$,'22023',NULL,'missing ingredient rejected');
SELECT throws_ok($q$SELECT pg_temp.actual(gen_random_uuid(),jsonb_set(actual_payload,'{items,1}',actual_payload->'items'->0)) FROM kitchen_test$q$,'22023',NULL,'duplicate ingredient rejected');
SELECT throws_ok($q$SELECT pg_temp.actual(gen_random_uuid(),jsonb_set(actual_payload,'{items,0,quantity}','8')) FROM kitchen_test$q$,'23514',NULL,'insufficient actual stock rejected');
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id='e8460000-0000-4000-8000-000000000101' AND tenant_id='e8460000-0000-4000-8000-000000000001'),7,'failed actual production leaves stock unchanged');
SELECT ok(pg_temp.actual('e8460000-0000-4000-8000-000000000203',actual_payload) IS NOT NULL,'actual production recorded') FROM kitchen_test;
SELECT is((pg_temp.actual('e8460000-0000-4000-8000-000000000203',actual_payload)->>'alreadyApplied')::boolean,true,'actual production replay idempotent') FROM kitchen_test;
SELECT throws_ok($q$SELECT pg_temp.actual('e8460000-0000-4000-8000-000000000203',actual_payload||'{"reason":"Berubah"}') FROM kitchen_test$q$,'23505',NULL,'changed actual replay rejected');
SELECT is((SELECT quantity FROM ga_inventory_items WHERE id='e8460000-0000-4000-8000-000000000101' AND tenant_id='e8460000-0000-4000-8000-000000000001'),5,'actual consumption deducted once');
SELECT is((SELECT payload->>'reason' FROM ga_kitchen_events WHERE request_id='e8460000-0000-4000-8000-000000000203' AND tenant_id='e8460000-0000-4000-8000-000000000001'),'Porsi aktual lebih sedikit','variance reason retained for audit');
SELECT * FROM finish();
ROLLBACK;
