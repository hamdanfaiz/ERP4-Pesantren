-- All synthetic fixtures are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(12);
INSERT INTO public.tenants (id, slug, name, status, time_zone)
VALUES ('d2000000-0000-4000-8000-000000000009', 'tahsin-progress-test', 'Tahfidz Session Write Test', 'active', 'UTC');

INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES
  ('d2000000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rubric-admin@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d2000000-0000-4000-8000-000000000012', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rubric-teacher-a@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d2000000-0000-4000-8000-000000000013', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rubric-teacher-b@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());

INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions)
VALUES
  ('d2000000-0000-4000-8000-000000000011', 'd2000000-0000-4000-8000-000000000009', 'rubric-admin@test.invalid', 'Admin Uji', 'admin', 'active', '{"tahfidz":true}'),
  ('d2000000-0000-4000-8000-000000000012', 'd2000000-0000-4000-8000-000000000009', 'rubric-teacher-a@test.invalid', 'Ustadz A', 'ustadz', 'active', '{"tahfidz":true}'),
  ('d2000000-0000-4000-8000-000000000013', 'd2000000-0000-4000-8000-000000000009', 'rubric-teacher-b@test.invalid', 'Ustadz B', 'ustadz', 'active', '{"tahfidz":true}');

INSERT INTO public.tenant_reference_items (tenant_id, domain, code, name, description, status, nis_grade_code, created_by_user_id, updated_by_user_id)
VALUES ('d2000000-0000-4000-8000-000000000009','academic_grade_level','PGTAP_GRADE_VII','VII','Jenjang uji','active','07',
  'd2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000011');
INSERT INTO public.candidates (id, tenant_id, registration_id, name, nik_ciphertext, nik_fingerprint, grade)
VALUES
  ('d2000000-0000-4000-8000-000000000101', 'd2000000-0000-4000-8000-000000000009', 'TSW-001', 'Santri A', decode(repeat('ab', 44), 'hex'), decode(repeat('cd', 32), 'hex'), 'VII'),
  ('d2000000-0000-4000-8000-000000000102', 'd2000000-0000-4000-8000-000000000009', 'TSW-002', 'Santri B', decode(repeat('ef', 44), 'hex'), decode(repeat('12', 32), 'hex'), 'VII'),
  ('d2000000-0000-4000-8000-000000000103', 'd2000000-0000-4000-8000-000000000009', 'TSW-003', 'Santri C', decode(repeat('34', 44), 'hex'), decode(repeat('56', 32), 'hex'), 'VII');

INSERT INTO public.students (
  id, tenant_id, source_candidate_id, nis, name, gender, grade,
  nik_ciphertext, nik_fingerprint, status
)
VALUES
  ('d2000000-0000-4000-8000-000000000201', 'd2000000-0000-4000-8000-000000000009', 'd2000000-0000-4000-8000-000000000101', '9190000001', 'Santri A', 'L', 'VII', decode(repeat('78', 44), 'hex'), decode(repeat('90', 32), 'hex'), 'active'),
  ('d2000000-0000-4000-8000-000000000202', 'd2000000-0000-4000-8000-000000000009', 'd2000000-0000-4000-8000-000000000102', '9190000002', 'Santri B', 'L', 'VII', decode(repeat('ab', 44), 'hex'), decode(repeat('cd', 32), 'hex'), 'active'),
  ('d2000000-0000-4000-8000-000000000203', 'd2000000-0000-4000-8000-000000000009', 'd2000000-0000-4000-8000-000000000103', '9190000003', 'Santri C', 'L', 'VII', decode(repeat('ef', 44), 'hex'), decode(repeat('12', 32), 'hex'), 'active');

INSERT INTO public.tahfidz_halaqahs (id, tenant_id, name, ustadz_user_id, ustadz_name, status)
VALUES
  ('d2000000-0000-4000-8000-000000000301', 'd2000000-0000-4000-8000-000000000009', 'Halaqah A', 'd2000000-0000-4000-8000-000000000012', 'Ustadz A', 'active'),
  ('d2000000-0000-4000-8000-000000000302', 'd2000000-0000-4000-8000-000000000009', 'Halaqah B', 'd2000000-0000-4000-8000-000000000013', 'Ustadz B', 'active');

INSERT INTO public.tahfidz_memberships (tenant_id, halaqah_id, student_id, starts_on, status)
VALUES
  ('d2000000-0000-4000-8000-000000000009', 'd2000000-0000-4000-8000-000000000301', 'd2000000-0000-4000-8000-000000000201', CURRENT_DATE - 5, 'active'),
  ('d2000000-0000-4000-8000-000000000009', 'd2000000-0000-4000-8000-000000000301', 'd2000000-0000-4000-8000-000000000202', CURRENT_DATE - 5, 'active'),
  ('d2000000-0000-4000-8000-000000000009', 'd2000000-0000-4000-8000-000000000302', 'd2000000-0000-4000-8000-000000000203', CURRENT_DATE - 5, 'active');

CREATE FUNCTION pg_temp.tahsin_test(actor uuid, expected_role text, student uuid, group_id uuid, first_page integer, last_page integer, request_id uuid)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.record_tahsin_progress('d2000000-0000-4000-8000-000000000009', student, group_id,
    'iqra', 1, first_page, last_page, 'lanjut', '2026-07-01 00:00Z', actor, expected_role, request_id)
$$;
SELECT ok(NOT has_function_privilege('authenticated','public.record_tahsin_progress(uuid,uuid,uuid,text,integer,integer,integer,text,timestamptz,uuid,text,uuid)','EXECUTE'),'clients cannot execute');
SELECT ok(has_function_privilege('service_role','public.record_tahsin_progress(uuid,uuid,uuid,text,integer,integer,integer,text,timestamptz,uuid,text,uuid)','EXECUTE'),'server can execute');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.tahsin_reading_progress'::regclass),'forced RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.tahsin_reading_progress','SELECT'),'no direct client reads');
CREATE TEMP TABLE tahsin_first AS SELECT pg_temp.tahsin_test('d2000000-0000-4000-8000-000000000012','ustadz','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',1,3,'d2000000-0000-4000-8000-000000000701') AS result;
SELECT is((SELECT result->>'alreadyRecorded' FROM tahsin_first),'false','first save');
SELECT is(pg_temp.tahsin_test('d2000000-0000-4000-8000-000000000012','ustadz','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',1,3,'d2000000-0000-4000-8000-000000000701')->>'recordId',(SELECT result->>'recordId' FROM tahsin_first),'idempotent replay');
SELECT is(pg_temp.tahsin_test('d2000000-0000-4000-8000-000000000012','ustadz','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',1,3,'d2000000-0000-4000-8000-000000000701')->>'alreadyRecorded','true','replay identified');
SELECT throws_ok($$SELECT pg_temp.tahsin_test('d2000000-0000-4000-8000-000000000012','ustadz','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',1,4,'d2000000-0000-4000-8000-000000000701')$$,'23505',NULL,'conflicting replay denied');
SELECT throws_ok($$SELECT pg_temp.tahsin_test('d2000000-0000-4000-8000-000000000013','ustadz','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',1,3,'d2000000-0000-4000-8000-000000000702')$$,'42501',NULL,'unassigned teacher denied');
SELECT throws_ok($$SELECT pg_temp.tahsin_test('d2000000-0000-4000-8000-000000000011','admin','d2000000-0000-4000-8000-000000000203','d2000000-0000-4000-8000-000000000301',1,3,'d2000000-0000-4000-8000-000000000703')$$,'23514',NULL,'membership required');
SELECT throws_ok($$SELECT pg_temp.tahsin_test('d2000000-0000-4000-8000-000000000011','admin','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',4,2,'d2000000-0000-4000-8000-000000000704')$$,'22023',NULL,'invalid page range denied');
SELECT is((SELECT count(*)::int FROM public.tahfidz_records WHERE tenant_id='d2000000-0000-4000-8000-000000000009'),0,'reading does not create memorization');
SELECT * FROM finish(true);
ROLLBACK;
