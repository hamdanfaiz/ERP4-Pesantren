BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(21);

INSERT INTO public.tenants(id, slug, name, status) VALUES
  ('e2900000-0000-4000-8000-000000000009','boarding-gate-test','Boarding Gate Test','active'),
  ('e2900000-0000-4000-8000-000000000019','boarding-gate-other-tenant','Boarding Gate Other Tenant','active');
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('e2900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','boarding-gate-admin@test.invalid','',now(),'{}','{}',now(),now()),
  ('e2900000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','boarding-gate-ustadz@test.invalid','',now(),'{}','{}',now(),now()),
  ('e2900000-0000-4000-8000-000000000021','00000000-0000-0000-0000-000000000000','authenticated','authenticated','boarding-gate-other@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id, tenant_id, email, display_name, role, status, module_permissions) VALUES
  ('e2900000-0000-4000-8000-000000000011','e2900000-0000-4000-8000-000000000009','boarding-gate-admin@test.invalid','Gate Admin','admin','active','{"boarding":true}'),
  ('e2900000-0000-4000-8000-000000000012','e2900000-0000-4000-8000-000000000009','boarding-gate-ustadz@test.invalid','Gate Ustadz','ustadz','active','{"boarding":true}'),
  ('e2900000-0000-4000-8000-000000000021','e2900000-0000-4000-8000-000000000019','boarding-gate-other@test.invalid','Other Admin','admin','active','{"boarding":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO public.candidates(id, tenant_id, registration_id, name, nik_ciphertext, nik_fingerprint, grade) VALUES
  ('e2900000-0000-4000-8000-000000000101','e2900000-0000-4000-8000-000000000009','BGT001','Gate Student',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
  ('e2900000-0000-4000-8000-000000000201','e2900000-0000-4000-8000-000000000019','BGT002','Other Student',decode(repeat('ac',44),'hex'),decode(repeat('ce',32),'hex'),'VII');
INSERT INTO public.students(id, tenant_id, source_candidate_id, nis, name, gender, grade, nik_ciphertext, nik_fingerprint, status) VALUES
  ('e2900000-0000-4000-8000-000000000301','e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000101','2027000001','Gate Student','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active'),
  ('e2900000-0000-4000-8000-000000000302','e2900000-0000-4000-8000-000000000019','e2900000-0000-4000-8000-000000000201','2027000002','Other Student','P','VII',decode(repeat('35',44),'hex'),decode(repeat('57',32),'hex'),'Active');

SELECT ok((SELECT bool_and(c.relrowsecurity AND c.relforcerowsecurity)
  FROM pg_class c WHERE c.oid = ANY(ARRAY[
    'public.boarding_gate_devices'::regclass,'public.boarding_gate_device_events'::regclass,
    'public.boarding_gate_import_batches'::regclass,'public.boarding_gate_events'::regclass
  ])), 'gate tables force row level security');
SELECT ok(NOT has_table_privilege('anon','public.boarding_gate_events','SELECT'), 'anonymous cannot read gate events');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_gate_events','SELECT'), 'authenticated cannot read gate events directly');
SELECT ok(has_table_privilege('service_role','public.boarding_gate_events','SELECT'), 'service role can use tenant-scoped API');
SELECT ok(NOT has_function_privilege('authenticated','public.import_tenant_boarding_gate_events(uuid,uuid,text,uuid,text,jsonb)','EXECUTE'), 'authenticated cannot invoke import RPC');
SELECT ok(has_function_privilege('service_role','public.import_tenant_boarding_gate_events(uuid,uuid,text,uuid,text,jsonb)','EXECUTE'), 'service role can invoke import RPC');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_gate_events','UPDATE'), 'service role cannot update immutable gate events');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_gate_events','DELETE'), 'service role cannot delete immutable gate events');

SET LOCAL ROLE service_role;
CREATE TEMP TABLE gate_device_result AS SELECT public.create_tenant_boarding_gate_device(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  'e2900000-0000-4000-8000-000000000031','Gerbang Utama','Pintu utama','Asia/Jakarta'
) AS result;
SELECT is((SELECT result->>'alreadyApplied' FROM gate_device_result),'false','device is registered once');
CREATE TEMP TABLE gate_device AS SELECT id FROM public.boarding_gate_devices
  WHERE tenant_id='e2900000-0000-4000-8000-000000000009' AND creation_request_id='e2900000-0000-4000-8000-000000000031';
SELECT is(public.create_tenant_boarding_gate_device(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  'e2900000-0000-4000-8000-000000000031','Gerbang Utama','Pintu utama','Asia/Jakarta'
)->>'alreadyApplied','true','identical device request is idempotent');
SELECT throws_ok($q$SELECT public.create_tenant_boarding_gate_device(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000012','admin',
  'e2900000-0000-4000-8000-000000000032','Perangkat Ustadz','Ruang lain','Asia/Jakarta')$q$,
  '42501','Akses Admin Asrama diperlukan','Ustadz cannot register tenant gate hardware');
SELECT throws_ok($q$SELECT public.create_tenant_boarding_gate_device(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000021','admin',
  'e2900000-0000-4000-8000-000000000033','Lintas tenant','Lokasi lain','Asia/Jakarta')$q$,
  '42501','Akses Admin Asrama diperlukan','an admin from another tenant cannot register devices');

CREATE TEMP TABLE gate_first_import AS SELECT public.import_tenant_boarding_gate_events(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  (SELECT id FROM gate_device),repeat('a',64),jsonb_build_array(jsonb_build_object(
    'eventId','SCAN-0001','studentId','e2900000-0000-4000-8000-000000000301',
    'direction','entry','occurredAt','2027-01-10T08:15:00+07:00'))
) AS result;
SELECT is((SELECT result->>'imported' FROM gate_first_import),'1','first gate import writes a scan');
SELECT is((SELECT count(*)::integer FROM public.boarding_gate_events WHERE tenant_id='e2900000-0000-4000-8000-000000000009'),1,'one scan is stored');
SELECT is((SELECT count(*)::integer FROM public.boarding_attendance_records WHERE tenant_id='e2900000-0000-4000-8000-000000000009'),0,'gate scan does not create attendance status');
SELECT is(public.import_tenant_boarding_gate_events(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  (SELECT id FROM gate_device),repeat('a',64),jsonb_build_array(jsonb_build_object(
    'eventId','SCAN-0001','studentId','e2900000-0000-4000-8000-000000000301',
    'direction','entry','occurredAt','2027-01-10T08:15:00+07:00'))
)->>'alreadyApplied','true','identical import replay is idempotent');
SELECT throws_ok($q$SELECT public.import_tenant_boarding_gate_events(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  (SELECT id FROM gate_device),repeat('a',64),jsonb_build_array(jsonb_build_object(
    'eventId','DIFFERENT-SCAN','studentId','e2900000-0000-4000-8000-000000000301',
    'direction','entry','occurredAt','2027-01-10T08:15:00+07:00')))$q$,
  '23505','Fingerprint impor sudah dipakai untuk data berbeda','reused fingerprint cannot bless a changed payload');
SELECT throws_ok($q$SELECT public.import_tenant_boarding_gate_events(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  (SELECT id FROM gate_device),repeat('b',64),jsonb_build_array(jsonb_build_object(
    'eventId','FOREIGN-SCAN','studentId','e2900000-0000-4000-8000-000000000302',
    'direction','exit','occurredAt','2027-01-10T09:15:00+07:00')))$q$,
  '42501','Santri tidak aktif atau tidak ditemukan pada tenant ini','foreign tenant student cannot be mapped');
SELECT is(public.set_tenant_boarding_gate_device_status(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  (SELECT id FROM gate_device),'e2900000-0000-4000-8000-000000000041','inactive'
)->>'status','inactive','admin can deactivate a tenant device');
SELECT throws_ok($q$SELECT public.import_tenant_boarding_gate_events(
  'e2900000-0000-4000-8000-000000000009','e2900000-0000-4000-8000-000000000011','admin',
  (SELECT id FROM gate_device),repeat('c',64),jsonb_build_array(jsonb_build_object(
    'eventId','INACTIVE-SCAN','studentId','e2900000-0000-4000-8000-000000000301',
    'direction','entry','occurredAt','2027-01-10T10:15:00+07:00')))$q$,
  '42501','Perangkat gerbang tidak aktif pada tenant ini','inactive device rejects new imports');
-- Run as the owning test role so the append-only trigger is reached; service_role
-- is separately verified above to have no direct UPDATE privilege.
RESET ROLE;
SELECT throws_ok($q$UPDATE public.boarding_gate_events SET imported_at=now()
  WHERE tenant_id='e2900000-0000-4000-8000-000000000009'$q$,
  '42501','Log gerbang dan riwayat impor bersifat append-only','gate events cannot be edited');
SELECT * FROM finish();
ROLLBACK;
