BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();
INSERT INTO tenants(id,slug,name,status) VALUES
 ('e9500000-0000-4000-8000-000000000001','fleet-trip-test','Fleet Uji','active'),
 ('e9500000-0000-4000-8000-000000000002','fleet-trip-other','Tenant Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e9500000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','fleet-trip@test.invalid','',now(),'{}','{}',now(),now()),
 ('e9500000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','fleet-trip-other@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(tenant_id,user_id,email,display_name,role,status,module_permissions) VALUES
 ('e9500000-0000-4000-8000-000000000001','e9500000-0000-4000-8000-000000000011','fleet-trip@test.invalid','Admin Uji','admin','active','{"ga":true}'),
 ('e9500000-0000-4000-8000-000000000002','e9500000-0000-4000-8000-000000000012','fleet-trip-other@test.invalid','Admin Lain','admin','active','{"ga":true}');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,status,created_by_user_id,updated_by_user_id) VALUES
 ('e9500000-0000-4000-8000-000000000001','ga_asset_category','KENDARAAN','Kendaraan','Referensi pengujian perjalanan armada','active','e9500000-0000-4000-8000-000000000011','e9500000-0000-4000-8000-000000000011'),
 ('e9500000-0000-4000-8000-000000000001','ga_asset_category','LAIN_UJI','Peralatan','Referensi pengujian perjalanan armada','active','e9500000-0000-4000-8000-000000000011','e9500000-0000-4000-8000-000000000011') ON CONFLICT DO NOTHING;
INSERT INTO organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id) VALUES
 ('e9500000-0000-4000-8000-000000000021','e9500000-0000-4000-8000-000000000001','OPS','Operasi','pesantren','active','e9500000-0000-4000-8000-000000000011','e9500000-0000-4000-8000-000000000011'),
 ('e9500000-0000-4000-8000-000000000022','e9500000-0000-4000-8000-000000000002','OPS','Operasi','pesantren','active','e9500000-0000-4000-8000-000000000012','e9500000-0000-4000-8000-000000000012');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,created_by_user_id,updated_by_user_id) VALUES
 ('e9500000-0000-4000-8000-000000000001','hris_job_title','DRIVER','Pengemudi','Referensi pengujian perjalanan armada','e9500000-0000-4000-8000-000000000011','e9500000-0000-4000-8000-000000000011'),
 ('e9500000-0000-4000-8000-000000000002','hris_job_title','DRIVER','Pengemudi','Referensi pengujian perjalanan armada','e9500000-0000-4000-8000-000000000012','e9500000-0000-4000-8000-000000000012');
INSERT INTO hris_employees(id,tenant_id,employee_number,full_name,job_title,department,employment_status,created_by_user_id,updated_by_user_id) VALUES
 ('e9500000-0000-4000-8000-000000000031','e9500000-0000-4000-8000-000000000001','DRV-1','Pengemudi Uji','Pengemudi','Operasi','active','e9500000-0000-4000-8000-000000000011','e9500000-0000-4000-8000-000000000011'),
 ('e9500000-0000-4000-8000-000000000032','e9500000-0000-4000-8000-000000000002','DRV-2','Pengemudi Lain','Pengemudi','Operasi','active','e9500000-0000-4000-8000-000000000012','e9500000-0000-4000-8000-000000000012');
INSERT INTO ga_facilities(id,tenant_id,asset_code,name,category,category_reference_id,client_request_id,created_by,updated_by)
 SELECT 'e9500000-0000-4000-8000-000000000041',tenant_id,'V-1','Mobil Uji',name,id,
 'e9500000-0000-4000-8000-000000000051','e9500000-0000-4000-8000-000000000011','e9500000-0000-4000-8000-000000000011'
 FROM tenant_reference_items WHERE tenant_id='e9500000-0000-4000-8000-000000000001' AND domain='ga_asset_category' AND code='KENDARAAN';
INSERT INTO ga_facilities(id,tenant_id,asset_code,name,category,category_reference_id,client_request_id,created_by,updated_by)
 SELECT 'e9500000-0000-4000-8000-000000000042',tenant_id,'A-1','Peralatan Uji',name,id,
 'e9500000-0000-4000-8000-000000000052','e9500000-0000-4000-8000-000000000011','e9500000-0000-4000-8000-000000000011'
 FROM tenant_reference_items WHERE tenant_id='e9500000-0000-4000-8000-000000000001' AND domain='ga_asset_category' AND code='LAIN_UJI';
CREATE FUNCTION pg_temp.trip(req uuid, p jsonb) RETURNS jsonb LANGUAGE sql AS $$
 SELECT record_ga_fleet_trip('e9500000-0000-4000-8000-000000000001','e9500000-0000-4000-8000-000000000011',req,p)
$$;
CREATE TEMP TABLE trip_fixture AS SELECT
 '{"action":"depart","facilityId":"e9500000-0000-4000-8000-000000000041","driverId":"e9500000-0000-4000-8000-000000000031","destination":"Kampus","purpose":"Antar barang","odometer":100}'::jsonb AS payload,
 'e9500000-0000-4000-8000-000000000061'::uuid AS request_id, NULL::uuid AS id;
SELECT ok(NOT has_table_privilege('authenticated','ga_fleet_trips','SELECT'),'browser cannot read trips directly');
SELECT ok(NOT has_function_privilege('authenticated','record_ga_fleet_trip(uuid,uuid,uuid,jsonb)','EXECUTE'),'browser cannot mutate trips');
SELECT ok(has_function_privilege('service_role','record_ga_fleet_trip(uuid,uuid,uuid,jsonb)','EXECUTE'),'server can mutate trips');
SELECT throws_ok($q$SELECT pg_temp.trip(gen_random_uuid(),payload || '{"driverId":"e9500000-0000-4000-8000-000000000032"}') FROM trip_fixture$q$,'P0002',NULL,'foreign driver rejected');
SELECT throws_ok($q$SELECT pg_temp.trip(gen_random_uuid(),payload || '{"facilityId":"e9500000-0000-4000-8000-000000000042"}') FROM trip_fixture$q$,'42501',NULL,'nonfleet asset rejected');
UPDATE trip_fixture SET id=(pg_temp.trip(request_id,payload)->>'id')::uuid;
SELECT ok((SELECT id IS NOT NULL FROM trip_fixture),'departure recorded');
SELECT is((SELECT pg_temp.trip(request_id,payload)->>'replayed' FROM trip_fixture),'true','departure replay');
SELECT throws_ok($q$SELECT pg_temp.trip(request_id,payload || '{"odometer":101}') FROM trip_fixture$q$,'23505',NULL,'changed replay rejected');
SELECT throws_ok($q$SELECT pg_temp.trip(gen_random_uuid(),payload) FROM trip_fixture$q$,'23505',NULL,'second open trip rejected');
SELECT throws_ok($q$SELECT pg_temp.trip(gen_random_uuid(),jsonb_build_object('action','return','tripId',id,'odometer',99)) FROM trip_fixture$q$,'22023',NULL,'decreasing odometer rejected');
UPDATE trip_fixture SET payload=payload || jsonb_build_object('returnRequest',gen_random_uuid());
SELECT is((SELECT pg_temp.trip((payload->>'returnRequest')::uuid,jsonb_build_object('action','return','tripId',id,'odometer',120))->>'replayed' FROM trip_fixture),'false','return recorded');
SELECT is((SELECT pg_temp.trip((payload->>'returnRequest')::uuid,jsonb_build_object('action','return','tripId',id,'odometer',120))->>'replayed' FROM trip_fixture),'true','return replay');
SELECT throws_ok($q$SELECT pg_temp.trip(gen_random_uuid(),jsonb_build_object('action','return','tripId',id,'odometer',120)) FROM trip_fixture$q$,'23505',NULL,'second return rejected');
SELECT throws_ok($q$SELECT pg_temp.trip(gen_random_uuid(),payload || '{"odometer":119}') FROM trip_fixture$q$,'22023',NULL,'next departure cannot precede last reading');
UPDATE profiles SET module_permissions='{"ga":true,"ga.action.record-fleet-trip":false}' WHERE user_id='e9500000-0000-4000-8000-000000000011';
SELECT throws_ok($q$SELECT pg_temp.trip(gen_random_uuid(),payload || '{"odometer":121}') FROM trip_fixture$q$,'42501',NULL,'permission override enforced');
SELECT * FROM finish();
ROLLBACK;
