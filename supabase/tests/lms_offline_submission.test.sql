-- LMS assignment retries are payload-bound; grade corrections retain immutable history.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(10);

INSERT INTO public.tenants(id,slug,name,status)
VALUES ('e2500000-0000-4000-8000-000000000009','lms-offline-integrity','LMS Submission Integrity','active');
INSERT INTO auth.users (
  id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) VALUES
  ('e2500000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'lms-workflow-student-one@test.invalid','',now(),'{"provider":"email","providers":["email"]}','{}',now(),now()),
  ('e2500000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'lms-workflow-student-two@test.invalid','',now(),'{"provider":"email","providers":["email"]}','{}',now(),now()),
  ('e2500000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'lms-workflow-admin-one@test.invalid','',now(),'{"provider":"email","providers":["email"]}','{}',now(),now()),
  ('e2500000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'lms-workflow-admin-two@test.invalid','',now(),'{"provider":"email","providers":["email"]}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions,linked_santri_id)
VALUES
  ('e2500000-0000-4000-8000-000000000011','e2500000-0000-4000-8000-000000000009',
   'lms-workflow-student-one@test.invalid','LMS Student One','santri','active','{"lms":true}','e2500000-0000-4000-8000-000000000201'),
  ('e2500000-0000-4000-8000-000000000012','e2500000-0000-4000-8000-000000000009',
   'lms-workflow-student-two@test.invalid','LMS Student Two','santri','active','{"lms":true}','e2500000-0000-4000-8000-000000000202'),
  ('e2500000-0000-4000-8000-000000000013','e2500000-0000-4000-8000-000000000009',
   'lms-workflow-admin-one@test.invalid','LMS Admin One','admin','active','{"lms":true}',NULL),
  ('e2500000-0000-4000-8000-000000000014','e2500000-0000-4000-8000-000000000009',
   'lms-workflow-admin-two@test.invalid','LMS Admin Two','admin','active','{"lms":true}',NULL);
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint, grade)
VALUES
  ('e2500000-0000-4000-8000-000000000101','e2500000-0000-4000-8000-000000000009',
   'LSI001','LMS Student One',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'), 'VII'),
  ('e2500000-0000-4000-8000-000000000102','e2500000-0000-4000-8000-000000000009',
   'LSI002','LMS Student Two',decode(repeat('ac',44),'hex'),decode(repeat('ce',32),'hex'), 'VII');
INSERT INTO public.students(
  id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status
) VALUES
  ('e2500000-0000-4000-8000-000000000201','e2500000-0000-4000-8000-000000000009',
   'e2500000-0000-4000-8000-000000000101','9250000001','LMS Student One','L','VII',
   decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'active'),
  ('e2500000-0000-4000-8000-000000000202','e2500000-0000-4000-8000-000000000009',
   'e2500000-0000-4000-8000-000000000102','9250000002','LMS Student Two','P','VII',
   decode(repeat('35',44),'hex'),decode(repeat('57',32),'hex'),'active');

INSERT INTO public.lms_courses(
  id,tenant_id,category_id,category_name,title,description,grade,instructor_user_id,status,color,
  client_request_id,created_by,updated_by
) VALUES (
  'e2500000-0000-4000-8000-000000000301','e2500000-0000-4000-8000-000000000009',
  (SELECT id FROM public.lms_categories WHERE tenant_id='e2500000-0000-4000-8000-000000000009' AND name='Umum'),
  'Umum','Kelas LMS','Tugas','VII','e2500000-0000-4000-8000-000000000013','published','indigo',
  'e2500000-0000-4000-8000-000000000302',
  'e2500000-0000-4000-8000-000000000013','e2500000-0000-4000-8000-000000000013'
);
INSERT INTO public.lms_assignments(
  id,tenant_id,course_id,title,instructions,due_at,allow_late,max_score,status,client_request_id,created_by,updated_by
) VALUES (
  'e2500000-0000-4000-8000-000000000401','e2500000-0000-4000-8000-000000000009',
  'e2500000-0000-4000-8000-000000000301','Tugas Pertama','Kumpulkan jawaban.','2099-04-01T12:00:00Z',
  false,100,'published','e2500000-0000-4000-8000-000000000402',
  'e2500000-0000-4000-8000-000000000013','e2500000-0000-4000-8000-000000000013'
);
INSERT INTO public.lms_enrollments(tenant_id,course_id,student_id,enrolled_by)
VALUES
  ('e2500000-0000-4000-8000-000000000009','e2500000-0000-4000-8000-000000000301',
   'e2500000-0000-4000-8000-000000000201','e2500000-0000-4000-8000-000000000013'),
  ('e2500000-0000-4000-8000-000000000009','e2500000-0000-4000-8000-000000000301',
   'e2500000-0000-4000-8000-000000000202','e2500000-0000-4000-8000-000000000013');

SET LOCAL ROLE service_role;
CREATE TEMP TABLE offline_first AS SELECT public.submit_lms_offline_assignment(
  'e2500000-0000-4000-8000-000000000009','e2500000-0000-4000-8000-000000000011',
  'e2500000-0000-4000-8000-000000000501','e2500000-0000-4000-8000-000000000401','Jawaban luring','') AS result;
SELECT is((SELECT result->>'alreadyApplied' FROM offline_first),'false','first offline response is recorded');
SELECT is(public.submit_lms_offline_assignment(
  'e2500000-0000-4000-8000-000000000009','e2500000-0000-4000-8000-000000000011',
  'e2500000-0000-4000-8000-000000000501','e2500000-0000-4000-8000-000000000401','Jawaban luring','')->>'id',
  (SELECT result->>'id' FROM offline_first),'retry returns the same response');
SELECT throws_ok($q$SELECT public.submit_lms_offline_assignment(
  'e2500000-0000-4000-8000-000000000009','e2500000-0000-4000-8000-000000000011',
  'e2500000-0000-4000-8000-000000000501','e2500000-0000-4000-8000-000000000401','Berbeda','')$q$,
  '23505',NULL,'request identity is bound to payload');
SELECT throws_ok($q$SELECT public.submit_lms_offline_assignment(
  'e2500000-0000-4000-8000-000000000009','e2500000-0000-4000-8000-000000000011',
  'e2500000-0000-4000-8000-000000000502','e2500000-0000-4000-8000-000000000401','Jawaban lama','')$q$,
  '23505',NULL,'another request cannot overwrite an existing response');
SELECT is((SELECT response_text FROM public.lms_submissions WHERE tenant_id='e2500000-0000-4000-8000-000000000009'
  AND assignment_id='e2500000-0000-4000-8000-000000000401' AND student_id='e2500000-0000-4000-8000-000000000201'),
  'Jawaban luring','existing response is unchanged');
SELECT throws_ok($q$SELECT public.submit_lms_offline_assignment(
  'e2500000-0000-4000-8000-000000000008','e2500000-0000-4000-8000-000000000011',
  'e2500000-0000-4000-8000-000000000503','e2500000-0000-4000-8000-000000000401','Jawaban','')$q$,
  '42501',NULL,'tenant isolation');
RESET ROLE;
UPDATE public.lms_assignments SET due_at=now()-interval '1 hour',allow_late=false
  WHERE tenant_id='e2500000-0000-4000-8000-000000000009' AND id='e2500000-0000-4000-8000-000000000401';
SET LOCAL ROLE service_role;
SELECT throws_ok($q$SELECT public.submit_lms_offline_assignment(
  'e2500000-0000-4000-8000-000000000009','e2500000-0000-4000-8000-000000000012',
  'e2500000-0000-4000-8000-000000000504','e2500000-0000-4000-8000-000000000401','Terlambat','')$q$,
  '23514',NULL,'server deadline applies on replay');
RESET ROLE;
SELECT ok(NOT has_function_privilege('anon','public.submit_lms_offline_assignment(uuid,uuid,uuid,uuid,text,text)','EXECUTE'),'anonymous denied');
SELECT ok(NOT has_function_privilege('authenticated','public.submit_lms_offline_assignment(uuid,uuid,uuid,uuid,text,text)','EXECUTE'),'authenticated direct access denied');
SELECT ok(has_function_privilege('service_role','public.submit_lms_offline_assignment(uuid,uuid,uuid,uuid,text,text)','EXECUTE'),'server role allowed');
SELECT * FROM finish();
ROLLBACK;
