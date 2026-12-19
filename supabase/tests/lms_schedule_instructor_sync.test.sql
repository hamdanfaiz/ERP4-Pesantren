BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(14);
INSERT INTO public.tenants(id,slug,name,status)
VALUES ('e5800000-0000-4000-8000-000000000009','lms-schedule-test','LMS Schedule Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES
 ('e5800000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lms-schedule-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5800000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lms-schedule-teacher1@test.invalid','',now(),'{}','{}',now(),now()),
 ('e5800000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','lms-schedule-teacher2@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions)
VALUES
 ('e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000009','lms-schedule-admin@test.invalid','Admin Uji','admin','active','{"lms":true,"academic":true}'),
 ('e5800000-0000-4000-8000-000000000012','e5800000-0000-4000-8000-000000000009','lms-schedule-teacher1@test.invalid','Ustadz Satu','ustadz','active','{"lms":true}'),
 ('e5800000-0000-4000-8000-000000000013','e5800000-0000-4000-8000-000000000009','lms-schedule-teacher2@test.invalid','Ustadz Dua','ustadz','active','{"lms":true}');
INSERT INTO public.lms_categories(id,tenant_id,name,description,created_by,updated_by)
VALUES ('e5800000-0000-4000-8000-000000000303','e5800000-0000-4000-8000-000000000009','Umum','Kategori uji LMS',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
VALUES ('e5800000-0000-4000-8000-000000000009','academic_grade_level','PGTAP_GRADE_VII','VII','Jenjang uji','active','07',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
INSERT INTO public.tenant_reference_items(id,tenant_id,domain,code,name,description,status,created_by_user_id,updated_by_user_id)
VALUES
 ('e5800000-0000-4000-8000-000000000501','e5800000-0000-4000-8000-000000000009','academic_subject','MATH_UJI','Matematika','Mata pelajaran uji','active','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011'),
 ('e5800000-0000-4000-8000-000000000502','e5800000-0000-4000-8000-000000000009','academic_curriculum','CURR_UJI','Kurikulum Uji','Kurikulum pengujian','active','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
INSERT INTO public.master_data_records(tenant_id,category,id,name,grade)
VALUES ('e5800000-0000-4000-8000-000000000009','Kelas','K-1','VII','VII');
INSERT INTO public.lms_courses(id,tenant_id,category_id,category_name,title,description,grade,instructor_user_id,status,color,client_request_id,created_by,updated_by)
VALUES ('e5800000-0000-4000-8000-000000000301','e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000303','Umum','Kursus Uji','','VII','e5800000-0000-4000-8000-000000000012',
 'published','indigo','e5800000-0000-4000-8000-000000000302','e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
INSERT INTO public.academic_records(id,tenant_id,kind,teacher_user_id,record_data,created_by,updated_by)
VALUES ('e5800000-0000-4000-8000-000000000401','e5800000-0000-4000-8000-000000000009','schedule',
 'e5800000-0000-4000-8000-000000000013','{"subject":"Matematika","subjectReferenceId":"e5800000-0000-4000-8000-000000000501","curriculum":"Kurikulum Uji","curriculumReferenceId":"e5800000-0000-4000-8000-000000000502","className":"VII","classReferenceId":"K-1","day":"Senin","time":"07:00 - 08:00"}',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000011');
SELECT throws_ok($q$SELECT public.manage_lms_schedule_instructor('e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000012','e5800000-0000-4000-8000-000000000301',NULL,'inspect',NULL)$q$,
 '42501',NULL,'teacher cannot configure links');
SELECT throws_ok($q$SELECT public.manage_lms_schedule_instructor('e5800000-0000-4000-8000-000000000008',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000301',NULL,'inspect',NULL)$q$,
 '42501',NULL,'cross tenant denied');
SELECT ok((public.manage_lms_schedule_instructor('e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000301',NULL,'inspect',NULL)->'link')='null'::jsonb,'default unlinked');
SELECT throws_ok($q$SELECT public.manage_lms_schedule_instructor('e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000301','e5800000-0000-4000-8000-000000000401','enable','2000-01-01')$q$,
 '23514',NULL,'stale schedule rejected');
SELECT is((public.manage_lms_schedule_instructor('e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000301','e5800000-0000-4000-8000-000000000401','enable',
 (SELECT updated_at FROM public.academic_records WHERE id='e5800000-0000-4000-8000-000000000401'))->'link'->>'state'),'active','link enabled');
SELECT ok((SELECT instructor_user_id='e5800000-0000-4000-8000-000000000013' FROM public.lms_courses WHERE id='e5800000-0000-4000-8000-000000000301'),'initial teacher copied');
UPDATE public.academic_records SET teacher_user_id='e5800000-0000-4000-8000-000000000012',updated_at=now()
 WHERE id='e5800000-0000-4000-8000-000000000401';
SELECT ok((SELECT instructor_user_id='e5800000-0000-4000-8000-000000000012' FROM public.lms_courses WHERE id='e5800000-0000-4000-8000-000000000301'),'schedule changes synchronize');
UPDATE public.lms_courses SET instructor_user_id='e5800000-0000-4000-8000-000000000013'
 WHERE id='e5800000-0000-4000-8000-000000000301';
SELECT is((SELECT state FROM public.lms_schedule_instructor_links WHERE course_id='e5800000-0000-4000-8000-000000000301'),'review','manual override pauses link');
UPDATE public.academic_records SET teacher_user_id='e5800000-0000-4000-8000-000000000013',updated_at=now()
 WHERE id='e5800000-0000-4000-8000-000000000401';
SELECT ok((SELECT instructor_user_id='e5800000-0000-4000-8000-000000000013' FROM public.lms_courses WHERE id='e5800000-0000-4000-8000-000000000301'),'manual assignment preserved');
SELECT is((public.manage_lms_schedule_instructor('e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000301','e5800000-0000-4000-8000-000000000401','enable',
 (SELECT updated_at FROM public.academic_records WHERE id='e5800000-0000-4000-8000-000000000401'))->'link'->>'state'),'active','relink after review');
UPDATE public.academic_records SET deleted_at=now() WHERE id='e5800000-0000-4000-8000-000000000401';
SELECT is((SELECT state FROM public.lms_schedule_instructor_links WHERE course_id='e5800000-0000-4000-8000-000000000301'),'review','cancelled schedule requires review');
SELECT ok((public.manage_lms_schedule_instructor('e5800000-0000-4000-8000-000000000009',
 'e5800000-0000-4000-8000-000000000011','e5800000-0000-4000-8000-000000000301',NULL,'disable',NULL)->'link')='null'::jsonb,'unlink preserves course');
SELECT ok(NOT has_function_privilege('authenticated','public.manage_lms_schedule_instructor(uuid,uuid,uuid,uuid,text,timestamptz)','EXECUTE'),'server only');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.lms_schedule_instructor_links'::regclass),'forced RLS');
SELECT * FROM finish(true);
ROLLBACK;
