-- All fixtures are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(13);
INSERT INTO public.tenants(id,slug,name,status)
VALUES ('e5700000-0000-4000-8000-000000000009','lms-class-test','LMS Class Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES
 ('e5700000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lms-class-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5700000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lms-class-teacher@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions)
VALUES
 ('e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000009','lms-class-admin@test.invalid','Admin Uji','admin','active','{"lms":true}'),
 ('e5700000-0000-4000-8000-000000000012','e5700000-0000-4000-8000-000000000009','lms-class-teacher@test.invalid','Ustadz Uji','ustadz','active','{"lms":true}');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
VALUES ('e5700000-0000-4000-8000-000000000009','academic_grade_level','PGTAP_GRADE_VII','VII','Jenjang uji','active','07','e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000011');
INSERT INTO public.master_data_records(tenant_id,category,id,name,capacity,grade)
VALUES ('e5700000-0000-4000-8000-000000000009','Kelas','K-1','Kelas Satu',NULL,'VII'),
 ('e5700000-0000-4000-8000-000000000009','Kamar','R-1','Kamar Satu',10,NULL);
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade)
VALUES
 ('e5700000-0000-4000-8000-000000000101','e5700000-0000-4000-8000-000000000009','LCS001','Santri A',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
 ('e5700000-0000-4000-8000-000000000102','e5700000-0000-4000-8000-000000000009','LCS002','Santri B',decode(repeat('ac',44),'hex'),decode(repeat('ce',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,class_id,room_id,status)
VALUES
 ('e5700000-0000-4000-8000-000000000201','e5700000-0000-4000-8000-000000000009','e5700000-0000-4000-8000-000000000101','9570000001','Santri A','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'K-1','R-1','active'),
 ('e5700000-0000-4000-8000-000000000202','e5700000-0000-4000-8000-000000000009','e5700000-0000-4000-8000-000000000102','9570000002','Santri B','P','VII',decode(repeat('35',44),'hex'),decode(repeat('57',32),'hex'),'K-1','R-1','active');
INSERT INTO public.lms_categories(id,tenant_id,name,description,created_by,updated_by)
VALUES ('e5700000-0000-4000-8000-000000000303','e5700000-0000-4000-8000-000000000009','Umum','Kategori uji LMS','e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000011');
INSERT INTO public.lms_courses(id,tenant_id,category_id,category_name,title,description,grade,instructor_user_id,status,color,client_request_id,created_by,updated_by)
VALUES ('e5700000-0000-4000-8000-000000000301','e5700000-0000-4000-8000-000000000009','e5700000-0000-4000-8000-000000000303','Umum','Kursus Uji','','VII',
 'e5700000-0000-4000-8000-000000000012','published','indigo','e5700000-0000-4000-8000-000000000302',
 'e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000011');
INSERT INTO public.lms_enrollments(tenant_id,course_id,student_id,enrolled_by,status)
VALUES ('e5700000-0000-4000-8000-000000000009','e5700000-0000-4000-8000-000000000301',
 'e5700000-0000-4000-8000-000000000201','e5700000-0000-4000-8000-000000000011','completed');
CREATE TEMP TABLE lms_class_preview AS SELECT public.enroll_lms_class(
 'e5700000-0000-4000-8000-000000000009','e5700000-0000-4000-8000-000000000011',
 'e5700000-0000-4000-8000-000000000301','K-1') AS result;
SELECT is((SELECT result->>'total' FROM lms_class_preview),'2','preview counts active class');
SELECT is((SELECT result->>'newCount' FROM lms_class_preview),'1','preview excludes existing enrollment');
SELECT is((SELECT result->>'added' FROM lms_class_preview),'0','preview does not write');
SELECT throws_ok($q$SELECT public.enroll_lms_class('e5700000-0000-4000-8000-000000000009',
 'e5700000-0000-4000-8000-000000000012','e5700000-0000-4000-8000-000000000301','K-1')$q$,
 '42501',NULL,'teacher cannot bulk enroll');
SELECT throws_ok($q$SELECT public.enroll_lms_class('e5700000-0000-4000-8000-000000000008',
 'e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000301','K-1')$q$,
 '42501',NULL,'cross-tenant access rejected');
SELECT throws_ok($q$SELECT public.enroll_lms_class('e5700000-0000-4000-8000-000000000009',
 'e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000301','K-404')$q$,
 'P0002',NULL,'unknown class rejected');
SELECT throws_ok($q$SELECT public.enroll_lms_class('e5700000-0000-4000-8000-000000000009',
 'e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000301','K-1',true,'stale')$q$,
 '23505',NULL,'stale preview rejected');
SELECT is(public.enroll_lms_class('e5700000-0000-4000-8000-000000000009',
 'e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000301','K-1',true,
 (SELECT result->>'fingerprint' FROM lms_class_preview))->>'added','1','only new student added');
SELECT is(public.enroll_lms_class('e5700000-0000-4000-8000-000000000009',
 'e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000301','K-1',true,
 (SELECT result->>'fingerprint' FROM lms_class_preview))->>'added','0','repeat does not duplicate');
SELECT is((SELECT status FROM public.lms_enrollments WHERE tenant_id='e5700000-0000-4000-8000-000000000009'
 AND student_id='e5700000-0000-4000-8000-000000000201'),'completed','completed history preserved');
UPDATE public.students SET status='inactive' WHERE id='e5700000-0000-4000-8000-000000000202';
SELECT throws_ok($q$SELECT public.enroll_lms_class('e5700000-0000-4000-8000-000000000009',
 'e5700000-0000-4000-8000-000000000011','e5700000-0000-4000-8000-000000000301','K-1',true,
 (SELECT result->>'fingerprint' FROM lms_class_preview))$q$,'23505',NULL,'changed roster rejected');
SELECT is((SELECT count(*)::integer FROM public.lms_enrollments WHERE tenant_id='e5700000-0000-4000-8000-000000000009'),2,'exactly two enrollments');
SELECT ok(NOT has_function_privilege('authenticated','public.enroll_lms_class(uuid,uuid,uuid,text,boolean,text)','EXECUTE'),'RPC is server only');
SELECT * FROM finish(true);
ROLLBACK;
