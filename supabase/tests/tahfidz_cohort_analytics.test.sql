-- All synthetic fixtures are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(11);
INSERT INTO public.tenants (id, slug, name, status, time_zone)
VALUES ('d2000000-0000-4000-8000-000000000009', 'tahfidz-rubric-write-test', 'Tahfidz Session Write Test', 'active', 'UTC');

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




INSERT INTO public.tahfidz_records(tenant_id,student_id,halaqah_id,activity_type,surah_name,surah_number,
 ayah_start,ayah_end,fluency_grade,tajweed_grade,performed_at,recorded_by_user_id,recorded_by_name,client_request_id)
VALUES
 ('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',
 'Ziyadah','Al-Fatihah',1,1,3,'A','A','2026-05-01 00:00Z','d2000000-0000-4000-8000-000000000011','Admin Uji','d2000000-0000-4000-8000-000000000701'),
 ('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',
 'Ziyadah','Al-Fatihah',1,2,4,'A','A','2026-06-01 00:00Z','d2000000-0000-4000-8000-000000000011','Admin Uji','d2000000-0000-4000-8000-000000000702'),
 ('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000203','d2000000-0000-4000-8000-000000000302',
 'Ziyadah','Al-Fatihah',1,1,5,'A','A','2026-06-10 00:00Z','d2000000-0000-4000-8000-000000000011','Admin Uji','d2000000-0000-4000-8000-000000000703'),
 ('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301',
 'Ziyadah','Al-Fatihah',1,5,6,'A','A','2026-07-01 00:00Z','d2000000-0000-4000-8000-000000000011','Admin Uji','d2000000-0000-4000-8000-000000000704');

SELECT ok(NOT has_function_privilege('authenticated','public.analyze_tahfidz_halaqah_months(uuid,uuid,text,date)','EXECUTE'),'clients cannot execute directly');
SELECT ok(has_function_privilege('service_role','public.analyze_tahfidz_halaqah_months(uuid,uuid,text,date)','EXECUTE'),'service can execute');
CREATE TEMP TABLE cohort_result AS SELECT public.analyze_tahfidz_halaqah_months(
 'd2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','admin','2026-07-15') AS result;
SELECT is((SELECT result->>'startMonth' FROM cohort_result),'2026-01','six closed months start');
SELECT is((SELECT result->>'endMonth' FROM cohort_result),'2026-07','current month excluded');
SELECT is((SELECT jsonb_array_length(result->'groups') FROM cohort_result),2,'both active groups');
SELECT is((SELECT (result->'groups'->0->'months'->4->>'ayahs')::int FROM cohort_result),3,'May initial ayat');
SELECT is((SELECT (result->'groups'->0->'months'->5->>'ayahs')::int FROM cohort_result),1,'June excludes previously memorized ayat');
SELECT is((SELECT (result->'groups'->1->'months'->5->>'students')::int FROM cohort_result),1,'June active students');
SELECT is(jsonb_array_length(public.analyze_tahfidz_halaqah_months(
 'd2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000012','ustadz','2026-07-15')->'groups'),1,'teacher sees assigned group');
SELECT throws_ok($$SELECT public.analyze_tahfidz_halaqah_months('d2000000-0000-4000-8000-000000000099','d2000000-0000-4000-8000-000000000011','admin','2026-07-15')$$,'42501',NULL,'cross tenant denied');
SELECT throws_ok($$SELECT public.analyze_tahfidz_halaqah_months('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','santri','2026-07-15')$$,'42501',NULL,'student denied');
SELECT * FROM finish(true);
ROLLBACK;
