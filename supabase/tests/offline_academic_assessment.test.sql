-- Synthetic retries must not report success when an academic request key is reused.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();

INSERT INTO public.tenants(id,slug,name,status)
VALUES ('e1900000-0000-4000-8000-000000000009','academic-idempotency-test','Academic Idempotency Test','active');
INSERT INTO auth.users (
  id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) VALUES
  ('e1900000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'academic-idempotency-one@test.invalid','',now(),'{"provider":"email","providers":["email"]}','{}',now(),now()),
  ('e1900000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'academic-idempotency-two@test.invalid','',now(),'{"provider":"email","providers":["email"]}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions)
VALUES
  ('e1900000-0000-4000-8000-000000000011','e1900000-0000-4000-8000-000000000009',
   'academic-idempotency-one@test.invalid','Academic Admin One','admin','active','{"academic":true}'),
  ('e1900000-0000-4000-8000-000000000012','e1900000-0000-4000-8000-000000000009',
   'academic-idempotency-two@test.invalid','Academic Admin Two','admin','active','{"academic":true}');
\ir test_support/seed_tenant_reference_catalogs.psql
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint, grade)
VALUES ('e1900000-0000-4000-8000-000000000101','e1900000-0000-4000-8000-000000000009',
  'AID001','Academic Test Student',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'), 'VII');
INSERT INTO public.students(
  id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status
) VALUES (
  'e1900000-0000-4000-8000-000000000201','e1900000-0000-4000-8000-000000000009',
  'e1900000-0000-4000-8000-000000000101','9190000001','Academic Test Student','L','VII',
  decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'active'
);


SET LOCAL ROLE service_role;
CREATE TEMP TABLE assessment_fixture AS SELECT pg_temp.test_academic_references(
  'e1900000-0000-4000-8000-000000000009',
  '{"studentId":"e1900000-0000-4000-8000-000000000201","studentName":"Academic Test Student","className":"VII","subject":"Matematika","assessmentType":"Kuis","category":"Formative","score":88,"_offlineFirst":true}'::jsonb
) AS record;
SELECT is((public.save_academic_record('e1900000-0000-4000-8000-000000000009','e1900000-0000-4000-8000-000000000011',
 'assessment',NULL,'e1900000-0000-4000-8000-000000000501',(SELECT record FROM assessment_fixture))->>'alreadyApplied'),'false','offline first saved');
SELECT is((public.save_academic_record('e1900000-0000-4000-8000-000000000009','e1900000-0000-4000-8000-000000000011',
 'assessment',NULL,'e1900000-0000-4000-8000-000000000501',(SELECT record FROM assessment_fixture))->>'alreadyApplied'),'true','lost response replay is idempotent');
SELECT throws_ok($$SELECT public.save_academic_record('e1900000-0000-4000-8000-000000000009','e1900000-0000-4000-8000-000000000011',
 'assessment',NULL,'e1900000-0000-4000-8000-000000000502',(SELECT record FROM assessment_fixture)||'{"score":91}'::jsonb)$$,
 '23505','Penilaian sejenis sudah tercatat. Tinjau riwayat sebelum mencoba lagi.','another device cannot overwrite or duplicate');
SELECT is((public.save_academic_record('e1900000-0000-4000-8000-000000000009','e1900000-0000-4000-8000-000000000011',
 'assessment',NULL,'e1900000-0000-4000-8000-000000000503',(SELECT record||'{"category":"Summative"}'::jsonb FROM assessment_fixture))->>'alreadyApplied'),'false','different category can be recorded');
SELECT is((SELECT count(*)::int FROM public.academic_records WHERE tenant_id='e1900000-0000-4000-8000-000000000009' AND kind='assessment'),2,'only distinct assessments persisted');
SELECT is((public.save_academic_record('e1900000-0000-4000-8000-000000000009','e1900000-0000-4000-8000-000000000011',
 'assessment',NULL,'e1900000-0000-4000-8000-000000000504',(SELECT record-'_offlineFirst' FROM assessment_fixture))->>'alreadyApplied'),'false','online behavior remains compatible');
RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
