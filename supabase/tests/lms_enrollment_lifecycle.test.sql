-- Synthetic fixtures and status changes are rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(13);
INSERT INTO public.tenants(id,slug,name,status)
VALUES ('e5800000-0000-4000-8000-000000000009','lms-life-test','LMS Life Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES
 ('e5800000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','life-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5800000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','life-teacher@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions)
VALUES
 ('e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000009','life-admin@test.invalid','Admin Uji','admin','active','{"lms":true}'),
 ('e5800000-0000-4000-8000-000000000012','e5800000-0000-4000-8000-000000000009','life-teacher@test.invalid','Ustadz Uji','ustadz','active','{"lms":true}');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
VALUES ('e5800000-0000-4000-8000-000000000009','academic_grade_level','LIFE_GRADE_VII','VII','Jenjang uji','active','07',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
INSERT INTO public.master_data_records(tenant_id,category,id,name,capacity,grade)
VALUES ('e5800000-0000-4000-8000-000000000009','Kelas','K-LIFE','Kelas Uji',NULL,'VII'),
 ('e5800000-0000-4000-8000-000000000009','Kamar','R-LIFE','Kamar Uji',10,NULL);
INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade)
VALUES ('e5800000-0000-4000-8000-000000000101','e5800000-0000-4000-8000-000000000009','LIFE001','Santri Uji',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,class_id,room_id,status)
VALUES ('e5800000-0000-4000-8000-000000000201','e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000101','9570000003','Santri Uji','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'K-LIFE','R-LIFE','active');
INSERT INTO public.lms_categories(id,tenant_id,name,description,created_by,updated_by)
VALUES ('e5800000-0000-4000-8000-000000000303','e5800000-0000-4000-8000-000000000009','Umum','Kategori uji',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
INSERT INTO public.lms_courses(id,tenant_id,category_id,category_name,title,description,grade,instructor_user_id,status,color,client_request_id,created_by,updated_by)
VALUES ('e5800000-0000-4000-8000-000000000301','e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000303',
 'Umum','Kursus Uji','','VII','e5800000-0000-4000-8000-000000000012','published','indigo',
 'e5800000-0000-4000-8000-000000000302','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
INSERT INTO public.lms_enrollments(id,tenant_id,course_id,student_id,enrolled_by,status,updated_at)
VALUES ('e5800000-0000-4000-8000-000000000401','e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000301','e5800000-0000-4000-8000-000000000201',
 'e5800000-0000-4000-8000-000000000011','active','2026-01-01T00:00:00Z');
SELECT throws_ok($q$SELECT public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000012','e5800000-0000-4000-8000-000000000401','withdrawn','2026-01-01T00:00:00Z','Alasan uji','e5800000-0000-4000-8000-000000000501')$q$,'42501',NULL,'teacher cannot change enrollment');
SELECT throws_ok($q$SELECT public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000008','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000401','withdrawn','2026-01-01T00:00:00Z','Alasan uji','e5800000-0000-4000-8000-000000000501')$q$,'42501',NULL,'tenant isolation');
SELECT throws_ok($q$UPDATE public.lms_enrollments SET status='withdrawn' WHERE id='e5800000-0000-4000-8000-000000000401'$q$,'55000',NULL,'direct status change blocked');
SELECT is(public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000401','withdrawn','2026-01-01T00:00:00Z','Alasan uji','e5800000-0000-4000-8000-000000000501')->>'alreadyApplied','false','withdraw reviewed enrollment');
SELECT is(public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000401','withdrawn','2026-01-01T00:00:00Z','Alasan uji','e5800000-0000-4000-8000-000000000501')->>'alreadyApplied','true','retry is idempotent');
SELECT throws_ok($q$SELECT public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000401','active','2026-01-01T00:00:00Z','Alasan uji','e5800000-0000-4000-8000-000000000502')$q$,'23505',NULL,'stale revision rejected');
SELECT throws_ok($q$SELECT public.manage_lms_catalog('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000011','enroll','{"courseId":"e5800000-0000-4000-8000-000000000301","studentId":"e5800000-0000-4000-8000-000000000201"}')$q$,'55000',NULL,'legacy enrollment cannot silently reactivate');
SELECT is(public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000401','active',(SELECT updated_at FROM public.lms_enrollments WHERE id='e5800000-0000-4000-8000-000000000401'),'Santri kembali','e5800000-0000-4000-8000-000000000502')->>'status','active','reviewed reinstatement');
SELECT is(public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000401','completed',(SELECT updated_at FROM public.lms_enrollments WHERE id='e5800000-0000-4000-8000-000000000401'),'Kursus tuntas','e5800000-0000-4000-8000-000000000503')->>'status','completed','reviewed completion');
SELECT throws_ok($q$SELECT public.set_lms_enrollment_status('e5800000-0000-4000-8000-000000000009','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000401','active',(SELECT updated_at FROM public.lms_enrollments WHERE id='e5800000-0000-4000-8000-000000000401'),'Uji ulang','e5800000-0000-4000-8000-000000000504')$q$,'55000',NULL,'completion is final');
SELECT is((SELECT count(*)::integer FROM public.lms_enrollment_status_events WHERE tenant_id='e5800000-0000-4000-8000-000000000009'),3,'three audit events');
SELECT ok(NOT has_function_privilege('authenticated','public.set_lms_enrollment_status(uuid,uuid,uuid,text,timestamptz,text,uuid)','EXECUTE'),'RPC server only');
SELECT ok(NOT has_table_privilege('authenticated','public.lms_enrollment_status_events','SELECT'),'audit table private');
SELECT * FROM finish(true);
ROLLBACK;
