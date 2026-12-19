-- Guarded CBT saves and submissions must preserve another device's work.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(15);
INSERT INTO public.tenants(id,slug,name,status)
VALUES ('e1900000-0000-4000-8000-000000000009','cbt-guard-test','CBT Deadline Test','active');
INSERT INTO auth.users (
  id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) VALUES
  ('e1900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'cbt-guard-student@test.invalid','',now(),'{ "provider":"email","providers":["email"] }','{}',now(),now()),
  ('e1900000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'cbt-guard-admin@test.invalid','',now(),'{ "provider":"email","providers":["email"] }','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions,linked_santri_id)
VALUES
  ('e1900000-0000-4000-8000-000000000011','e1900000-0000-4000-8000-000000000009',
   'cbt-guard-student@test.invalid','CBT Test Student','santri','active','{"cbt":true}',
   'e1900000-0000-4000-8000-000000000201'),
  ('e1900000-0000-4000-8000-000000000012','e1900000-0000-4000-8000-000000000009',
   'cbt-guard-admin@test.invalid','CBT Test Admin','admin','active','{"cbt":true}',NULL);
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint, grade)
VALUES ('e1900000-0000-4000-8000-000000000101','e1900000-0000-4000-8000-000000000009',
  'CBG001','CBT Test Student',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'), 'VII');
INSERT INTO public.students(
  id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status
) VALUES (
  'e1900000-0000-4000-8000-000000000201','e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000101','9190000001','CBT Test Student','L','VII',
  decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'active'
);
INSERT INTO public.cbt_questions(
  id,tenant_id,subject,grade,template,question_html,options,correct_answer,created_by,updated_by
) VALUES (
  'e1900000-0000-4000-8000-000000000301','e1900000-0000-4000-8000-000000000009',
  'Matematika','VII','Deadline Test','1 + 1 = ?','["1","2"]',1,
  'e1900000-0000-4000-8000-000000000012','e1900000-0000-4000-8000-000000000012'
);
INSERT INTO public.cbt_exams(
  id,tenant_id,title,subject,grade,starts_at,ends_at,duration_minutes,status,client_request_id,created_by,updated_by
) VALUES (
  'e1900000-0000-4000-8000-000000000401','e1900000-0000-4000-8000-000000000009',
  'Deadline Test','Matematika','VII',now()-interval '1 minute',now()+interval '1 hour',30,
  'published','e1900000-0000-4000-8000-000000000402',
  'e1900000-0000-4000-8000-000000000012','e1900000-0000-4000-8000-000000000012'
);
INSERT INTO public.cbt_exam_questions(tenant_id,exam_id,question_id,display_order)
VALUES ('e1900000-0000-4000-8000-000000000009','e1900000-0000-4000-8000-000000000401',
  'e1900000-0000-4000-8000-000000000301',0);
INSERT INTO public.cbt_exam_assignments(tenant_id,exam_id,student_id,assigned_by)
VALUES ('e1900000-0000-4000-8000-000000000009','e1900000-0000-4000-8000-000000000401',
  'e1900000-0000-4000-8000-000000000201','e1900000-0000-4000-8000-000000000012');


CREATE TEMP TABLE cbt_guard_attempt AS
SELECT (public.start_cbt_attempt('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011','e1900000-0000-4000-8000-000000000401')->>'attemptId')::uuid AS id;

SELECT ok(NOT has_function_privilege('authenticated','public.save_cbt_attempt_answers_guarded(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE'),
  'authenticated cannot call privileged save');
SELECT ok(NOT has_function_privilege('anon','public.submit_cbt_attempt_guarded(uuid,uuid,uuid,jsonb)','EXECUTE'),
  'anonymous cannot call privileged submit');
SELECT ok(has_function_privilege('service_role','public.save_cbt_attempt_answers_guarded(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE'),
  'server can call guarded save');
SELECT is(public.save_cbt_attempt_answers_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',id,'{"e1900000-0000-4000-8000-000000000301":1}','{}')->>'saved','true',
  'first answer saved') FROM cbt_guard_attempt;
SELECT is(public.save_cbt_attempt_answers_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',id,'{"e1900000-0000-4000-8000-000000000301":1}','{}')->>'saved','true',
  'lost response replay is idempotent') FROM cbt_guard_attempt;
SELECT throws_ok(format($q$SELECT public.save_cbt_attempt_answers_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',%L,'{}','{}')$q$,id),'23505',NULL,'stale save is rejected') FROM cbt_guard_attempt;
SELECT throws_ok(format($q$SELECT public.submit_cbt_attempt_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',%L,'{}')$q$,id),'23505',NULL,'stale submission is rejected') FROM cbt_guard_attempt;
SELECT throws_ok(format($q$SELECT public.save_cbt_attempt_answers_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000012',%L,'{}','{}')$q$,id),'42501',NULL,'admin cannot write as student') FROM cbt_guard_attempt;
SELECT throws_ok(format($q$SELECT public.save_cbt_attempt_answers_guarded('e1900000-0000-4000-8000-000000000008',
  'e1900000-0000-4000-8000-000000000011',%L,'{}','{}')$q$,id),'42501',NULL,'cross tenant denied') FROM cbt_guard_attempt;
SELECT throws_ok(format($q$SELECT public.save_cbt_attempt_answers_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',%L,'{"e1900000-0000-4000-8000-000000000301":99}',
  '{"e1900000-0000-4000-8000-000000000301":1}')$q$,id),'22023',NULL,'invalid option denied') FROM cbt_guard_attempt;
SELECT is(public.submit_cbt_attempt_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',id,'{"e1900000-0000-4000-8000-000000000301":1}')->>'submitted','true',
  'matching snapshot submitted') FROM cbt_guard_attempt;
SELECT is(public.submit_cbt_attempt_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',id,'{"e1900000-0000-4000-8000-000000000301":1}')->>'passed','true',
  'submission replay returns same grade') FROM cbt_guard_attempt;
SELECT throws_ok(format($q$SELECT public.save_cbt_attempt_answers_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000011',%L,'{}','{}')$q$,id),'23514',NULL,'submitted attempt cannot be edited') FROM cbt_guard_attempt;
SELECT is((SELECT answers FROM public.cbt_attempts WHERE id=(SELECT id FROM cbt_guard_attempt)),
  '{"e1900000-0000-4000-8000-000000000301":1}'::jsonb,'rejected writes preserve answers');
SELECT throws_ok(format($q$SELECT public.submit_cbt_attempt_guarded('e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000012',%L,'{}')$q$,id),'42501',NULL,'admin cannot submit another student attempt') FROM cbt_guard_attempt;
SELECT * FROM finish();
ROLLBACK;
