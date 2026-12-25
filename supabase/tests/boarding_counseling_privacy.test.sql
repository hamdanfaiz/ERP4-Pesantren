-- Tenant isolation, assigned-counselor scope, encryption boundary and idempotency.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO public.tenants (id, slug, name, status) VALUES
  ('e9100000-0000-4000-8000-000000000001','counseling-test-a','Counseling Test A','active'),
  ('e9100000-0000-4000-8000-000000000002','counseling-test-b','Counseling Test B','active');

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('e9100000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-admin-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-ustadz@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-unassigned@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-admin-b@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000015','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-ustadz-peer@test.invalid','',now(),'{}','{}',now(),now());

INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions) VALUES
  ('e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000001','counseling-admin-a@test.invalid','Admin A','admin','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000001','counseling-ustadz@test.invalid','Ustadz A','ustadz','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000013','e9100000-0000-4000-8000-000000000001','counseling-unassigned@test.invalid','Ustadz Tanpa Penugasan','ustadz','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000014','e9100000-0000-4000-8000-000000000002','counseling-admin-b@test.invalid','Admin B','admin','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000015','e9100000-0000-4000-8000-000000000001','counseling-ustadz-peer@test.invalid','Ustadz Peer','ustadz','active','{"boarding":true}');
\ir test_support/seed_tenant_reference_catalogs.psql

INSERT INTO public.organization_units (id, tenant_id, code, name, unit_type, status, created_by_user_id, updated_by_user_id)
VALUES ('e9100000-0000-4000-8000-000000000101','e9100000-0000-4000-8000-000000000001','COUNSEL-U','Unit Konseling','pesantren','active','e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000011');
UPDATE public.profiles SET organization_unit_id='e9100000-0000-4000-8000-000000000101'
WHERE user_id IN ('e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000013');
UPDATE public.profiles SET organization_unit_id='e9100000-0000-4000-8000-000000000101'
WHERE user_id='e9100000-0000-4000-8000-000000000015';

INSERT INTO public.master_data_records (tenant_id, category, id, name, organization_unit_id)
VALUES ('e9100000-0000-4000-8000-000000000001','Gedung','COUNSEL-G','Gedung Konseling','e9100000-0000-4000-8000-000000000101');
INSERT INTO public.master_data_records (tenant_id, category, id, name, parent_id, capacity, organization_unit_id)
VALUES ('e9100000-0000-4000-8000-000000000001','Kamar','COUNSEL-R','Ruang Konseling','COUNSEL-G',2,'e9100000-0000-4000-8000-000000000101');
INSERT INTO public.master_data_records (tenant_id, category, id, name, grade, organization_unit_id)
VALUES
  ('e9100000-0000-4000-8000-000000000001','Kelas','COUNSEL-C-A','Kelas Konseling A','VII','e9100000-0000-4000-8000-000000000101'),
  ('e9100000-0000-4000-8000-000000000002','Kelas','COUNSEL-C-B','Kelas Konseling B','VII',NULL);

INSERT INTO public.candidates (id, tenant_id, registration_id, name, nik_ciphertext, nik_fingerprint, grade) VALUES
  ('e9100000-0000-4000-8000-000000000201','e9100000-0000-4000-8000-000000000001','COUNSEL-A-001','Santri Tenant A',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
  ('e9100000-0000-4000-8000-000000000202','e9100000-0000-4000-8000-000000000002','COUNSEL-B-001','Santri Tenant B',decode(repeat('ac',44),'hex'),decode(repeat('ce',32),'hex'),'VII');
INSERT INTO public.students (id, tenant_id, source_candidate_id, nis, name, gender, grade, class_id,
  nik_ciphertext, nik_fingerprint, room_id, building_id, organization_unit_id, status) VALUES
  ('e9100000-0000-4000-8000-000000000301','e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000201','9910000001','Santri Tenant A','L','VII','COUNSEL-C-A',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'COUNSEL-R','COUNSEL-G','e9100000-0000-4000-8000-000000000101','Active'),
  ('e9100000-0000-4000-8000-000000000302','e9100000-0000-4000-8000-000000000002','e9100000-0000-4000-8000-000000000202','9910000002','Santri Tenant B','L','VII','COUNSEL-C-B',decode(repeat('35',44),'hex'),decode(repeat('57',32),'hex'),NULL,NULL,NULL,'Active');

INSERT INTO public.boarding_staff_assignments (tenant_id, user_id, room_id, created_by_user_id)
VALUES
  ('e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','COUNSEL-R','e9100000-0000-4000-8000-000000000011'),
  ('e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000015','COUNSEL-R','e9100000-0000-4000-8000-000000000011');

SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_sessions','SELECT'), 'anon cannot read confidential sessions directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_sessions','SELECT'), 'authenticated cannot read confidential sessions directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_events','SELECT'), 'authenticated cannot read counseling audit metadata directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_sessions','UPDATE'), 'counseling sessions cannot be rewritten in place');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_sessions','DELETE'), 'counseling sessions cannot be deleted before a retention policy exists');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_sessions'::regclass), 'counseling session table forces RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_events'::regclass), 'counseling audit table forces RLS');
SELECT ok(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
  AND table_name='boarding_counseling_sessions' AND column_name='case_visibility'
  AND column_default LIKE '%restricted%'), 'new sessions default to the restricted visibility scope');
SELECT ok(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
  AND table_name='boarding_counseling_events' AND column_name IN ('note','note_ciphertext','payload','payload_fingerprint')),
  'counseling audit metadata schema has no note content or fingerprint column');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_sessions(uuid,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the session RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_sessions(uuid,uuid,text)','EXECUTE'), 'browser role cannot call session RPC directly');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_students(uuid,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the student list RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_students(uuid,uuid,text)','EXECUTE'), 'browser role cannot invoke the student list RPC');
SELECT ok(NOT has_function_privilege('anon','public.create_boarding_counseling_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid)','EXECUTE'), 'anonymous caller cannot invoke the create RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid)','EXECUTE'), 'browser role cannot invoke the create RPC');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_sessions_with_scope(uuid,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the scoped session list RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_sessions_with_scope(uuid,uuid,text)','EXECUTE'), 'browser role cannot call the scoped session list RPC directly');
SELECT ok(NOT has_function_privilege('anon','public.create_boarding_counseling_session_with_scope(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the scoped create RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_session_with_scope(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text)','EXECUTE'), 'browser role cannot invoke the scoped create RPC directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_students(uuid,uuid,text)','EXECUTE'), 'trusted backend can call the scoped student list RPC');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_sessions(uuid,uuid,text)','EXECUTE'), 'trusted backend can call the scoped session RPC');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid)','EXECUTE'), 'trusted backend can call the scoped create RPC');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_sessions_with_scope(uuid,uuid,text)','EXECUTE'), 'trusted backend can call the case-scoped session list RPC');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_session_with_scope(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text)','EXECUTE'), 'trusted backend can call the case-scoped create RPC');

SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_students(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  1,'Admin receives active students from its own tenant only');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_students(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  1,'assigned Ustadz receives only the student within the assigned room');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_students(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')),
  0,'unassigned Ustadz receives no student identifiers');

SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24','wellbeing',
  'v1:' || repeat('ab',5029),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000402')$$,
  '22023','Data sesi konseling tidak valid','rejects ciphertext beyond the 5000-byte note cap');

CREATE TEMP TABLE counseling_created AS
SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24','wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401') AS result;
SELECT is((SELECT result->>'success' FROM counseling_created),'true','active tenant Admin can record an encrypted session');
SELECT is((SELECT result->>'alreadyApplied' FROM counseling_created),'false','first counseling request is not a replay');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_sessions WHERE tenant_id='e9100000-0000-4000-8000-000000000001'),1,'one encrypted session is created');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events WHERE tenant_id='e9100000-0000-4000-8000-000000000001'),1,'session creation appends one metadata-only audit event');
SELECT ok((SELECT note_ciphertext LIKE 'v1:%' AND note_ciphertext <> 'Konseling rahasia' FROM public.boarding_counseling_sessions WHERE tenant_id='e9100000-0000-4000-8000-000000000001'), 'database stores only an opaque encrypted payload');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  1,'tenant Admin can read its own session through the trusted RPC');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001' AND event_type='session_read'),
  1,'reading a session appends access metadata without note contents');
SELECT throws_ok($$SELECT public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','ustadz')$$,
  '42501','Akun tidak dapat membaca catatan konseling pada tenant ini','caller cannot claim a different role');
SELECT is(public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24','wellbeing',
  'v1:' || repeat('ef',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401')->>'alreadyApplied','true','same idempotency key returns the original session without duplicate events');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events WHERE tenant_id='e9100000-0000-4000-8000-000000000001'),2,'idempotent create retry does not duplicate audit metadata');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  0,'assigned Ustadz cannot read a different counselor’s note');
SELECT is(public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-25','adaptation',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000012','ustadz',
  'e9100000-0000-4000-8000-000000000405')->>'success','true','assigned Ustadz can record a session for a student in the assigned room');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  1,'Ustadz can read their own note for an assigned student');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000015','ustadz')),
  0,'another assigned Ustadz cannot read the first counselor’s note');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  2,'tenant Admin can review both sessions within the tenant');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  2,'tenant Admin can read both restricted sessions through the case-scoped RPC');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-26','social',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000406','assigned_counselors')$$,
  '42501','Hanya konselor yang ditugaskan dapat membuka cakupan catatan untuk konselor lain','Admin cannot widen access beyond their own restricted case');
SELECT is(public.create_boarding_counseling_session_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-26','social',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000012','ustadz',
  'e9100000-0000-4000-8000-000000000406','assigned_counselors')->>'success','true','assigned counselor can select the team-visible case scope');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000015','ustadz')),
  1,'another Ustadz with an active student assignment can read only the assigned-counselor case');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')),
  0,'Ustadz without the student assignment cannot read team-visible cases');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  3,'tenant Admin can read both visibility scopes inside the tenant');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24','social',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401')$$,
  '23505','Kunci permintaan konseling telah digunakan untuk data berbeda','same request ID cannot change its confidential payload');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000302','2026-12-24','wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('de',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000402')$$,
  'P0002','Santri tidak ditemukan pada tenant ini','a foreign tenant student cannot receive a session');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24',NULL,
  'v1:' || repeat('ab',30),NULL,repeat('de',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000403')$$,
  '22023','Data sesi konseling tidak valid','null topic code is rejected');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24','wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('de',32),'e9100000-0000-4000-8000-000000000013','ustadz',
  'e9100000-0000-4000-8000-000000000404')$$,
  '42501','Santri berada di luar penugasan petugas','unassigned Ustadz cannot record a session');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000002','e9100000-0000-4000-8000-000000000014','admin')),
  0,'another tenant cannot read counseling sessions');

SELECT * FROM finish();
ROLLBACK;
