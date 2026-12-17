-- All synthetic fixtures are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(15);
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


SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.tahfidz_exam_rubrics'::regclass),'rubric RLS forced');
SELECT ok(NOT has_table_privilege('authenticated','public.tahfidz_exam_assessments','SELECT'),'no direct assessment access');
SELECT ok(NOT public.valid_tahfidz_rubric('{"tajwid":40,"makhraj":30,"kelancaran":20}', '{"mumtaz":90,"jayyid_jiddan":80,"jayyid":70,"maqbul":60}'),'invalid weight sum');
SELECT ok(NOT public.valid_tahfidz_rubric('{"tajwid":40,"makhraj":30,"kelancaran":30}', '{"mumtaz":90,"jayyid_jiddan":80,"jayyid":70,"maqbul":75}'),'invalid thresholds');
SELECT is((public.save_tahfidz_exam_rubric('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000401','munaqasyah','{"tajwid":40,"makhraj":30,"kelancaran":30}','{"mumtaz":90,"jayyid_jiddan":80,"jayyid":70,"maqbul":60}')->>'version')::int,1,'first rubric');
SELECT is((public.save_tahfidz_exam_rubric('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000401','munaqasyah','{"tajwid":40,"makhraj":30,"kelancaran":30}','{"mumtaz":90,"jayyid_jiddan":80,"jayyid":70,"maqbul":60}')->>'version')::int,1,'retry same rubric');
SELECT throws_ok($$SELECT public.save_tahfidz_exam_rubric('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000012','d2000000-0000-4000-8000-000000000402','munaqasyah','{"tajwid":40,"makhraj":30,"kelancaran":30}','{"mumtaz":90,"jayyid_jiddan":80,"jayyid":70,"maqbul":60}')$$,'42501',NULL,'teacher cannot configure');
DO $setup$ BEGIN PERFORM public.mutate_tenant_tahfidz_session('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','admin',NULL,'exam','d2000000-0000-4000-8000-000000000203','d2000000-0000-4000-8000-000000000302','d2000000-0000-4000-8000-000000000013','munaqasyah',1::smallint,1::smallint,now()+interval '1 day',30::smallint,'Ujian','scheduled',NULL,NULL,NULL,'d2000000-0000-4000-8000-000000000403'); END $setup$;
SELECT throws_ok($$SELECT public.mutate_tenant_tahfidz_session('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000013','ustadz',(SELECT result_id FROM public.tahfidz_session_write_requests WHERE tenant_id='d2000000-0000-4000-8000-000000000009' AND client_request_id='d2000000-0000-4000-8000-000000000403'),'exam',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'completed',90,'pass',NULL,'d2000000-0000-4000-8000-000000000404')$$,'23514',NULL,'legacy path cannot bypass configured rubric');
SELECT throws_ok($$SELECT public.complete_tahfidz_scored_exam('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000012','ustadz',(SELECT result_id FROM public.tahfidz_session_write_requests WHERE tenant_id='d2000000-0000-4000-8000-000000000009' AND client_request_id='d2000000-0000-4000-8000-000000000403'),'d2000000-0000-4000-8000-000000000407','{"tajwid":90,"makhraj":80,"kelancaran":70}',NULL)$$,'42501',NULL,'other teacher cannot assess');
SELECT is((SELECT count(*)::int FROM public.tahfidz_exam_assessments WHERE tenant_id='d2000000-0000-4000-8000-000000000009'),0,'rejected assessment rolled back');
SELECT is((public.complete_tahfidz_scored_exam('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000013','ustadz',(SELECT result_id FROM public.tahfidz_session_write_requests WHERE tenant_id='d2000000-0000-4000-8000-000000000009' AND client_request_id='d2000000-0000-4000-8000-000000000403'),'d2000000-0000-4000-8000-000000000405','{"tajwid":90,"makhraj":80,"kelancaran":70}',NULL)->>'predicate'),'jayyid_jiddan','weighted predicate');
SELECT is((SELECT final_score::int FROM public.tahfidz_exam_assessments WHERE tenant_id='d2000000-0000-4000-8000-000000000009'),81,'weighted score saved');
SELECT is((public.complete_tahfidz_scored_exam('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000013','ustadz',(SELECT result_id FROM public.tahfidz_session_write_requests WHERE tenant_id='d2000000-0000-4000-8000-000000000009' AND client_request_id='d2000000-0000-4000-8000-000000000403'),'d2000000-0000-4000-8000-000000000405','{"tajwid":90,"makhraj":80,"kelancaran":70}',NULL)->>'alreadyApplied'),'true','assessment retry idempotent');
SELECT is((public.save_tahfidz_exam_rubric('d2000000-0000-4000-8000-000000000009','d2000000-0000-4000-8000-000000000011','d2000000-0000-4000-8000-000000000406','munaqasyah','{"tajwid":50,"makhraj":25,"kelancaran":25}','{"mumtaz":90,"jayyid_jiddan":80,"jayyid":70,"maqbul":60}')->>'version')::int,2,'new rubric version');
SELECT is((SELECT final_score::int FROM public.tahfidz_exam_assessments WHERE tenant_id='d2000000-0000-4000-8000-000000000009'),81,'historical score preserved');
SELECT * FROM finish(true);
ROLLBACK;
