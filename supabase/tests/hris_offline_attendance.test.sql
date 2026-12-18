-- Synthetic transactional checks for offline attendance replay and conflict protection.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(10);
SELECT ok(has_function_privilege('service_role','public.record_hris_attendance_offline(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.record_hris_attendance_offline(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.record_hris_attendance_offline(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)','EXECUTE'),
  'only the trusted server can call the offline RPC');
INSERT INTO tenants(id,slug,name,status) VALUES
 ('d7000000-0000-4000-8000-000000000001','hris-offline-test','HRIS Offline Test','active'),
 ('d7000000-0000-4000-8000-000000000002','hris-offline-other','HRIS Offline Other','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 VALUES ('d7000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hris-offline-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('d7000000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hris-offline-other@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('d7000000-0000-4000-8000-000000000011','d7000000-0000-4000-8000-000000000001','hris-offline-admin@test.invalid','Admin Uji','admin','active','{"hris":true}'),
 ('d7000000-0000-4000-8000-000000000012','d7000000-0000-4000-8000-000000000002','hris-offline-other@test.invalid','Admin Lain','admin','active','{"hris":true}');
INSERT INTO organization_units(id,tenant_id,code,name,unit_type,status,created_by_user_id,updated_by_user_id)
 VALUES ('d7000000-0000-4000-8000-000000000201','d7000000-0000-4000-8000-000000000001','UJI','Unit Uji','lainnya','active','d7000000-0000-4000-8000-000000000011','d7000000-0000-4000-8000-000000000011');
INSERT INTO tenant_reference_items(tenant_id,domain,code,name,description,status,created_by_user_id,updated_by_user_id)
 VALUES ('d7000000-0000-4000-8000-000000000001','hris_job_title','GURU','Guru','Jabatan sintetis untuk pengujian kehadiran offline.','active','d7000000-0000-4000-8000-000000000011','d7000000-0000-4000-8000-000000000011');
DO $$ BEGIN
 PERFORM upsert_hris_employee('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000011',
 'd7000000-0000-4000-8000-000000000101',NULL,'Pegawai Uji','Guru','Unit Uji',NULL,NULL,DATE '2024-01-15','active','d7000000-0000-4000-8000-000000000201');
END $$;
SELECT is(record_hris_attendance_offline('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000011',
 'd7000000-0000-4000-8000-000000000101','2026-11-01','present','2026-11-01 01:00Z',NULL,'d7000000-0000-4000-8000-000000000301')->>'replayed','false','new day is recorded');
SELECT is(record_hris_attendance_offline('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000011',
 'd7000000-0000-4000-8000-000000000101','2026-11-01','present','2026-11-01 01:00Z',NULL,'d7000000-0000-4000-8000-000000000301')->>'replayed','true','retry is idempotent');
SELECT throws_ok($$SELECT record_hris_attendance_offline('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000011',
 'd7000000-0000-4000-8000-000000000101','2026-11-01','absent',NULL,NULL,'d7000000-0000-4000-8000-000000000301')$$,
 '23505',NULL,'request ID cannot be reused for different data');
SELECT throws_ok($$SELECT record_hris_attendance_offline('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000011',
 'd7000000-0000-4000-8000-000000000101','2026-11-01','absent',NULL,NULL,'d7000000-0000-4000-8000-000000000302')$$,
 '23505',NULL,'a concurrent different request cannot overwrite the day');
SELECT throws_ok($$SELECT record_hris_attendance_offline('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000012',
 'd7000000-0000-4000-8000-000000000101','2026-11-02','absent',NULL,NULL,'d7000000-0000-4000-8000-000000000303')$$,
 '42501',NULL,'another tenant actor is rejected');
SELECT is((SELECT attendance_status FROM hris_attendance WHERE tenant_id='d7000000-0000-4000-8000-000000000001' AND employee_id='d7000000-0000-4000-8000-000000000101'),
 'present','conflict leaves the original status intact');
SELECT is((SELECT count(*)::int FROM hris_attendance_events WHERE tenant_id='d7000000-0000-4000-8000-000000000001'),
 1,'only the successful operation is audited');
DO $$ BEGIN PERFORM record_hris_attendance('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000011',
 'd7000000-0000-4000-8000-000000000101','2026-11-02','absent',NULL,NULL,'d7000000-0000-4000-8000-000000000304'); END $$;
SELECT throws_ok($$SELECT record_hris_attendance_offline('d7000000-0000-4000-8000-000000000001','d7000000-0000-4000-8000-000000000011',
 'd7000000-0000-4000-8000-000000000101','2026-11-02','present','2026-11-02 01:00Z',NULL,'d7000000-0000-4000-8000-000000000305')$$,
 '23505',NULL,'an online record is protected from stale offline writes');
SELECT is((SELECT attendance_status FROM hris_attendance WHERE tenant_id='d7000000-0000-4000-8000-000000000001' AND work_date='2026-11-02'),
 'absent','online status remains unchanged');
SELECT * FROM finish();
ROLLBACK;
