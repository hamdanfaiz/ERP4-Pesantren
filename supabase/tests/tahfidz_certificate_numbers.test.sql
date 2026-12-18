-- All synthetic fixtures are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(12);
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



INSERT INTO public.tahfidz_sessions(id,tenant_id,kind,student_id,halaqah_id,teacher_user_id,exam_type,juz_start,juz_end,
  scheduled_at,duration_minutes,focus,status,score,outcome,created_by_user_id,completed_at) VALUES
 ('d2000000-0000-4000-8000-000000000501','d2000000-0000-4000-8000-000000000009','exam',
 'd2000000-0000-4000-8000-000000000201','d2000000-0000-4000-8000-000000000301','d2000000-0000-4000-8000-000000000012',
 'munaqasyah',1,1,now(),30,'Juz 1','completed',90,'pass','d2000000-0000-4000-8000-000000000011',now()),
 ('d2000000-0000-4000-8000-000000000502','d2000000-0000-4000-8000-000000000009','exam',
 'd2000000-0000-4000-8000-000000000202','d2000000-0000-4000-8000-000000000301','d2000000-0000-4000-8000-000000000012',
 'munaqasyah',1,1,now()+interval '1 hour',30,'Juz 1','completed',45,'retest','d2000000-0000-4000-8000-000000000011',now());
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.tahfidz_certificates'::regclass),'RLS enforced');
SELECT ok(NOT has_table_privilege('authenticated','public.tahfidz_certificates','SELECT'),'no direct client access');
SELECT is((SELECT count(*)::int FROM public.tenant_naming_series WHERE tenant_id='d2000000-0000-4000-8000-000000000009' AND series_key='tahfidz_certificate'),1,'seed new tenant');
SELECT ok((public.issue_tahfidz_certificate('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000012','d2000000-0000-4000-8000-000000000501')->>'certificateNumber') LIKE 'THF/%/000001','assigned teacher issues number');
SELECT is((SELECT certificate_number FROM public.tahfidz_certificates WHERE session_id='d2000000-0000-4000-8000-000000000501'),
 public.issue_tahfidz_certificate('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000501')->>'certificateNumber','retry returns same number');
SELECT throws_ok($$SELECT public.issue_tahfidz_certificate('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000013','d2000000-0000-4000-8000-000000000501')$$,'42501',NULL,'other teacher denied');
SELECT throws_ok($$SELECT public.issue_tahfidz_certificate('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000502')$$,'23514',NULL,'failed exam denied');
SELECT throws_ok($$SELECT public.issue_tahfidz_certificate('d2000000-0000-4000-8000-000000000099','d2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000501')$$,'42501',NULL,'cross tenant denied');
SELECT throws_ok($$SELECT public.save_tenant_tahfidz_naming_series('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000012','tahfidz_certificate','CERT/{{YEAR}}/{{SEQ}}',6::smallint,'yearly',1,true,'d2000000-0000-4000-8000-000000000601')$$,'42501',NULL,'teacher cannot change series');
SELECT is(public.save_tenant_tahfidz_naming_series('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','tahfidz_certificate','CERT/{{YEAR}}/{{SEQ}}',6::smallint,'yearly',1,true,'d2000000-0000-4000-8000-000000000601')->>'alreadyApplied','false','admin updates series');
SELECT is(public.save_tenant_tahfidz_naming_series('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','tahfidz_certificate','CERT/{{YEAR}}/{{SEQ}}',6::smallint,'yearly',1,true,'d2000000-0000-4000-8000-000000000601')->>'alreadyApplied','true','configuration retry idempotent');
SELECT ok((public.issue_tahfidz_certificate('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000501')->>'certificateNumber') LIKE 'THF/%/000001','issued number immutable after configuration');
SELECT * FROM finish(true);
ROLLBACK;
