BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(11);
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e2900000-0000-4000-8000-000000000009','boarding-offline-test','Boarding Offline Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES ('e2900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000',
 'authenticated','authenticated','boarding-offline-admin@test.invalid','',now(),
 '{"provider":"email","providers":["email"]}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions)
VALUES ('e2900000-0000-4000-8000-000000000011','e2900000-0000-4000-8000-000000000009',
 'boarding-offline-admin@test.invalid','Boarding Offline Admin','admin','active','{"boarding":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade)
VALUES ('e2900000-0000-4000-8000-000000000101','e2900000-0000-4000-8000-000000000009','BO001','Offline Student',
 decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status)
VALUES ('e2900000-0000-4000-8000-000000000201','e2900000-0000-4000-8000-000000000009',
 'e2900000-0000-4000-8000-000000000101','9290000001','Offline Student','L','VII',
 decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active');

SELECT ok(NOT has_function_privilege('authenticated',
 'public.set_boarding_attendance_offline_status(uuid,uuid,date,text,uuid,text,uuid,text,timestamptz)','EXECUTE'),
 'authenticated clients cannot invoke the guarded RPC directly');
SET LOCAL ROLE service_role;
SELECT is(public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Hadir',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000301',NULL,NULL
)->>'alreadyApplied','false','unmarked attendance can be recorded');
SELECT is(public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Hadir',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000301',NULL,NULL
)->>'alreadyApplied','true','lost acknowledgement can be replayed');
SELECT throws_ok($q$SELECT public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Ghaib',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000302',NULL,NULL)$q$,
 '23505','Kehadiran berubah sejak disimpan di perangkat. Muat ulang dan tinjau.','stale unmarked snapshot is rejected');
SELECT throws_ok($q$SELECT public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Ghaib',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000301',NULL,NULL)$q$,
 '23505','Kunci permintaan kehadiran digunakan untuk tindakan berbeda','request ID cannot change payload');
SELECT throws_ok($q$SELECT public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Ghaib',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000303','Hadir',NULL)$q$,
 '22023','Snapshot kehadiran tidak valid','incomplete snapshot is rejected');
SELECT is(public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Ghaib',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000304','Hadir',
 (SELECT marked_at FROM public.boarding_attendance_records WHERE tenant_id='e2900000-0000-4000-8000-000000000009')
)->>'status','Ghaib','matching snapshot permits a change');
SELECT throws_ok($q$SELECT public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Hadir',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000305','Hadir','2020-01-01T00:00:00Z')$q$,
 '23505','Kehadiran berubah sejak disimpan di perangkat. Muat ulang dan tinjau.','stale timestamp is rejected');
SELECT is(public.set_boarding_attendance_offline_status(
 'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000201','2026-10-23','Hadir',
 'e2900000-0000-4000-8000-000000000011','admin','e2900000-0000-4000-8000-000000000301',NULL,NULL
)->>'alreadyApplied','true','old exact retry does not overwrite newer status');
SELECT is((SELECT status FROM public.boarding_attendance_records WHERE tenant_id='e2900000-0000-4000-8000-000000000009'),
 'Ghaib','newer status remains intact');
SELECT is((SELECT count(*)::integer FROM public.boarding_attendance_events WHERE tenant_id='e2900000-0000-4000-8000-000000000009'),
 2,'only accepted changes create events');
SELECT * FROM finish();
ROLLBACK;
