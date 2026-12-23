BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status) VALUES
 ('e9600000-0000-4000-8000-000000000001','asset-service-test','Servis Uji','active'),
 ('e9600000-0000-4000-8000-000000000002','asset-service-other','Tenant Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e9600000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','service-uji@test.invalid','',now(),'{}','{}',now(),now()),
 ('e9600000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','service-other@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status,module_permissions) VALUES
 ('e9600000-0000-4000-8000-000000000001','e9600000-0000-4000-8000-000000000011','service-uji@test.invalid','Admin Uji','admin','active','{"ga":true}'),
 ('e9600000-0000-4000-8000-000000000002','e9600000-0000-4000-8000-000000000012','service-other@test.invalid','Admin Lain','admin','active','{"ga":true}');
INSERT INTO ga_facilities(id,tenant_id,asset_code,name,category,category_reference_id,client_request_id,created_by,updated_by)
 SELECT CASE r.code WHEN 'KENDARAAN' THEN 'e9600000-0000-4000-8000-000000000041'::uuid ELSE 'e9600000-0000-4000-8000-000000000042'::uuid END,
 r.tenant_id,'AUTO',r.name,r.name,r.id,gen_random_uuid(),'e9600000-0000-4000-8000-000000000011','e9600000-0000-4000-8000-000000000011'
 FROM tenant_reference_items r WHERE r.tenant_id='e9600000-0000-4000-8000-000000000001'
 AND r.domain='ga_asset_category' AND r.code IN ('KENDARAAN','PERALATAN');
CREATE FUNCTION pg_temp.service(scope text,req uuid,p jsonb) RETURNS jsonb LANGUAGE sql AS $$
 SELECT record_ga_asset_maintenance('e9600000-0000-4000-8000-000000000001','e9600000-0000-4000-8000-000000000011',scope,req,p)
$$;
CREATE TEMP TABLE service_fixture AS SELECT
 '{"facilityId":"e9600000-0000-4000-8000-000000000042","performedOn":"2020-01-01","serviceType":"preventive","condition":"Perlu Servis","notes":"Pemeriksaan berkala"}'::jsonb AS p,
 'e9600000-0000-4000-8000-000000000061'::uuid AS req;
SELECT ok(NOT has_function_privilege('authenticated','record_ga_asset_maintenance(uuid,uuid,text,uuid,jsonb)','EXECUTE'),'browser cannot write');
SELECT ok(has_function_privilege('service_role','record_ga_asset_maintenance(uuid,uuid,text,uuid,jsonb)','EXECUTE'),'server can write');
SELECT throws_ok($q$SELECT pg_temp.service('fleet',req,p) FROM service_fixture$q$,'42501',NULL,'cross scope rejected');
SELECT is((SELECT pg_temp.service('facilities',req,p)->>'replayed' FROM service_fixture),'false','historical service recorded');
SELECT is((SELECT pg_temp.service('facilities',req,p)->>'replayed' FROM service_fixture),'true','replay accepted');
SELECT throws_ok($q$SELECT pg_temp.service('facilities',req,p || '{"notes":"Berbeda"}') FROM service_fixture$q$,'23505',NULL,'changed replay rejected');
SELECT is((SELECT condition FROM ga_facilities WHERE id='e9600000-0000-4000-8000-000000000042'),'Baik','historical service preserves current condition');
SELECT is(jsonb_array_length(list_ga_asset_maintenance('e9600000-0000-4000-8000-000000000001','e9600000-0000-4000-8000-000000000011','facilities',0)),1,'facilities history visible');
SELECT is(jsonb_array_length(list_ga_asset_maintenance('e9600000-0000-4000-8000-000000000002','e9600000-0000-4000-8000-000000000012','facilities',0)),0,'other tenant history isolated');
SELECT is(jsonb_array_length(list_ga_asset_maintenance('e9600000-0000-4000-8000-000000000001','e9600000-0000-4000-8000-000000000011','fleet',0)),0,'fleet history isolated');
SELECT is((SELECT pg_temp.service('fleet',gen_random_uuid(),p || jsonb_build_object('facilityId','e9600000-0000-4000-8000-000000000041','performedOn',(now() AT TIME ZONE 'Asia/Jakarta')::date)) ->>'replayed' FROM service_fixture),'false','current fleet service recorded');
SELECT is((SELECT condition FROM ga_facilities WHERE id='e9600000-0000-4000-8000-000000000041'),'Perlu Servis','current condition updated');
UPDATE profiles SET module_permissions='{"ga":true,"ga.action.record-fleet-maintenance":false}' WHERE user_id='e9600000-0000-4000-8000-000000000011';
SELECT throws_ok($q$SELECT pg_temp.service('fleet',gen_random_uuid(),p || '{"facilityId":"e9600000-0000-4000-8000-000000000041"}') FROM service_fixture$q$,'42501',NULL,'action override enforced');
SELECT * FROM finish();
ROLLBACK;
