BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO tenants(id,slug,name,status) VALUES
 ('e8460000-0000-4000-8000-000000000001','fleet-test','Fleet Uji','active'),
 ('e8460000-0000-4000-8000-000000000002','fleet-other','Tenant Lain','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('e8460000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
 'fleet-test@example.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000001','fleet-test@example.invalid','Fleet Uji','admin','active','{"ga":true}');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,status,created_by_user_id,updated_by_user_id)
 VALUES ('e8460000-0000-4000-8000-000000000001','ga_asset_category','KENDARAAN','Kendaraan','Kategori transportasi untuk pengujian.','active','e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000011'),
 ('e8460000-0000-4000-8000-000000000001','ga_asset_category','UJI_LAIN','Peralatan Uji','Kategori aset nontransportasi untuk pengujian.','active','e8460000-0000-4000-8000-000000000011','e8460000-0000-4000-8000-000000000011')
 ON CONFLICT DO NOTHING;
CREATE TEMP TABLE fleet_test_ids AS SELECT
 (SELECT id FROM tenant_reference_items WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND domain='ga_asset_category' AND code='KENDARAAN') AS vehicle,
 (SELECT id FROM tenant_reference_items WHERE tenant_id='e8460000-0000-4000-8000-000000000001' AND domain='ga_asset_category' AND code='UJI_LAIN') AS other,
 NULL::uuid AS asset, NULL::uuid AS general_asset;
CREATE FUNCTION pg_temp.fleet(p jsonb) RETURNS jsonb LANGUAGE sql AS $$
 SELECT public.manage_ga_fleet_asset('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',p)
$$;
SELECT ok(NOT has_function_privilege('authenticated','public.manage_ga_fleet_asset(uuid,uuid,jsonb)','EXECUTE'),'browser cannot call fleet mutation');
SELECT ok(has_function_privilege('service_role','public.manage_ga_fleet_asset(uuid,uuid,jsonb)','EXECUTE'),'server can call fleet mutation');
SELECT throws_ok($q$SELECT pg_temp.fleet(jsonb_build_object('action','create','clientRequestId',gen_random_uuid(),'categoryReferenceId',(SELECT other FROM fleet_test_ids),'assetCode','AUTO','name','Bukan armada','condition','Baik'))$q$,
 '42501',NULL,'non-transport category rejected');
UPDATE fleet_test_ids SET asset=(pg_temp.fleet(jsonb_build_object('action','create','clientRequestId','e8460000-0000-4000-8000-000000000101','categoryReferenceId',vehicle,'assetCode','AUTO','name','Armada Uji','location','Pool','condition','Baik'))->>'id')::uuid;
SELECT ok((SELECT asset IS NOT NULL FROM fleet_test_ids),'fleet created');
SELECT is(pg_temp.fleet(jsonb_build_object('action','create','clientRequestId','e8460000-0000-4000-8000-000000000101','categoryReferenceId',(SELECT vehicle FROM fleet_test_ids),'assetCode','AUTO','name','Armada Uji','location','Pool','condition','Baik'))->>'replayed','true','create replay');
SELECT throws_ok($q$SELECT pg_temp.fleet(jsonb_build_object('action','create','clientRequestId','e8460000-0000-4000-8000-000000000101','categoryReferenceId',(SELECT vehicle FROM fleet_test_ids),'assetCode','AUTO','name','Berbeda','location','Pool','condition','Baik'))$q$,'23505',NULL,'changed replay rejected');
UPDATE ga_facilities SET custodian='Petugas', acquisition_value=12345 WHERE id=(SELECT asset FROM fleet_test_ids);
UPDATE fleet_test_ids SET general_asset=(public.manage_ga_facility('e8460000-0000-4000-8000-000000000001','e8460000-0000-4000-8000-000000000011',
 jsonb_build_object('action','create','clientRequestId',gen_random_uuid(),'assetCode','AUTO','name','Aset Umum','category',(SELECT name FROM tenant_reference_items WHERE id=(SELECT other FROM fleet_test_ids)),'condition','Baik','custodian','Petugas','acquisitionValue',12345))->>'id')::uuid;
SELECT throws_ok($q$SELECT pg_temp.fleet(jsonb_build_object('action','opname','id',(SELECT general_asset FROM fleet_test_ids),'clientRequestId',gen_random_uuid(),'condition','Perlu Servis'))$q$,'42501',NULL,'non-fleet inspection rejected');
SELECT throws_ok($q$SELECT public.manage_ga_fleet_asset('e8460000-0000-4000-8000-000000000002','e8460000-0000-4000-8000-000000000011',jsonb_build_object('action','opname','id',(SELECT asset FROM fleet_test_ids),'clientRequestId',gen_random_uuid(),'condition','Baik'))$q$,'P0002',NULL,'foreign asset rejected');
SELECT is(pg_temp.fleet(jsonb_build_object('action','update','id',(SELECT asset FROM fleet_test_ids),'clientRequestId',gen_random_uuid(),'name','Armada Baru','location','Pool 2','condition','Baik'))->>'replayed','false','fleet updated');
SELECT ok((SELECT custodian='Petugas' AND acquisition_value=12345 FROM ga_facilities WHERE id=(SELECT asset FROM fleet_test_ids)),'private asset fields preserved');
SELECT is(pg_temp.fleet(jsonb_build_object('action','opname','id',(SELECT asset FROM fleet_test_ids),'clientRequestId',gen_random_uuid(),'condition','Perlu Servis'))->>'replayed','false','inspection recorded');
SELECT is((SELECT condition FROM ga_facilities WHERE id=(SELECT asset FROM fleet_test_ids)),'Perlu Servis','inspection persisted');
SELECT * FROM finish();
ROLLBACK;
