-- RPL plans and group/classical service sessions stay tenant-scoped, private,
-- idempotent, and separate from encrypted individual counseling notes.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(73);

INSERT INTO public.tenants(id,slug,name,status)
VALUES ('e2970000-0000-4000-8000-000000000001','counseling-program-test','Counseling Program Test','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e2970000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','program-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2970000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','program-ustadz@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2970000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','program-denied@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e2970000-0000-4000-8000-000000000011','e2970000-0000-4000-8000-000000000001','program-admin@test.invalid','Admin Program Uji','admin','active',
  '{"boarding":true,"boarding.tab.counseling-programs":true,"boarding.action.manage-counseling-programs":true,"boarding.action.record-counseling-service-attendance":true,"boarding.field.counseling-programs":true,"boarding.field.counseling-service-student-identifiers":true}'),
 ('e2970000-0000-4000-8000-000000000012','e2970000-0000-4000-8000-000000000001','program-ustadz@test.invalid','Ustadz Program Uji','ustadz','active',
  '{"boarding":true,"boarding.tab.counseling-programs":true}'),
 ('e2970000-0000-4000-8000-000000000013','e2970000-0000-4000-8000-000000000001','program-denied@test.invalid','Akun Tanpa Izin','admin','active','{"boarding":true}');
INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id)
VALUES ('e2970000-0000-4000-8000-000000000001','academic_grade_level','CPR_GRADE_VII','VII','Jenjang uji program konseling.','active','07',
  'e2970000-0000-4000-8000-000000000011','e2970000-0000-4000-8000-000000000011');
INSERT INTO public.master_data_records(tenant_id,category,id,name,status,grade)
VALUES ('e2970000-0000-4000-8000-000000000001','Kelas','CPR-A','Kelas Konseling Uji','Active','VII');
INSERT INTO public.students(id,tenant_id,source_system,source_record_id,name,class_id,status)
VALUES ('e2970000-0000-4000-8000-000000000031','e2970000-0000-4000-8000-000000000001','legacy_import','counseling-program-student','Santri Program Uji','CPR-A','active');
INSERT INTO public.academic_terms(id,tenant_id,name,starts_on,ends_on,status,created_by,updated_by)
VALUES ('e2970000-0000-4000-8000-000000000021','e2970000-0000-4000-8000-000000000001','Periode Konseling Uji','2027-01-01','2027-12-31','open',
  'e2970000-0000-4000-8000-000000000011','e2970000-0000-4000-8000-000000000011');

SELECT ok(to_regclass('public.boarding_counseling_programs') IS NOT NULL,'RPL program table exists');
SELECT ok(to_regclass('public.boarding_counseling_service_sessions') IS NOT NULL,'service session table exists');
SELECT ok(to_regclass('public.boarding_counseling_service_attendance') IS NOT NULL,'service attendance table exists');
SELECT ok(to_regclass('public.boarding_counseling_service_events') IS NOT NULL,'append-only service event table exists');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.boarding_counseling_programs'::regclass),'programs have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.boarding_counseling_service_sessions'::regclass),'sessions have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.boarding_counseling_service_attendance'::regclass),'attendance has RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.boarding_counseling_service_events'::regclass),'service events have RLS enabled');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_programs'::regclass),'programs force RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_service_sessions'::regclass),'sessions force RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_service_attendance'::regclass),'attendance forces RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_service_events'::regclass),'service events force RLS');
SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_programs','SELECT'),'anon cannot read programs directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_programs','SELECT'),'authenticated cannot read programs directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_programs','DELETE'),'program records cannot be deleted');
SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_service_sessions','SELECT'),'anon cannot read sessions directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_service_sessions','SELECT'),'authenticated cannot read sessions directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_service_sessions','DELETE'),'service sessions cannot be deleted');
SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_service_attendance','SELECT'),'anon cannot read service attendance directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_service_attendance','SELECT'),'authenticated cannot read service attendance directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_service_attendance','DELETE'),'attendance cannot be deleted');
SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_service_events','SELECT'),'anon cannot read service audit directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_service_events','SELECT'),'authenticated cannot read service audit directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_service_events','UPDATE'),'service audit is append-only');

SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_program_terms(uuid,uuid,text)','EXECUTE'),'anon cannot call list terms RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_program_terms(uuid,uuid,text)','EXECUTE'),'browser cannot call list terms RPC');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_program_terms(uuid,uuid,text)','EXECUTE'),'server can call list terms RPC');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_programs(uuid,uuid,text)','EXECUTE'),'anon cannot call list programs RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_programs(uuid,uuid,text)','EXECUTE'),'browser cannot call list programs RPC');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_programs(uuid,uuid,text)','EXECUTE'),'server can call list programs RPC');
SELECT ok(NOT has_function_privilege('anon','public.create_boarding_counseling_program(uuid,uuid,text,uuid,text,text,text,text,date,date,uuid,text)','EXECUTE'),'anon cannot create an RPL');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_program(uuid,uuid,text,uuid,text,text,text,text,date,date,uuid,text)','EXECUTE'),'browser cannot create an RPL directly');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_program(uuid,uuid,text,uuid,text,text,text,text,date,date,uuid,text)','EXECUTE'),'server can create an RPL');
SELECT ok(NOT has_function_privilege('anon','public.set_boarding_counseling_program_status(uuid,uuid,text,uuid,text,uuid)','EXECUTE'),'anon cannot publish an RPL');
SELECT ok(NOT has_function_privilege('authenticated','public.set_boarding_counseling_program_status(uuid,uuid,text,uuid,text,uuid)','EXECUTE'),'browser cannot publish an RPL directly');
SELECT ok(has_function_privilege('service_role','public.set_boarding_counseling_program_status(uuid,uuid,text,uuid,text,uuid)','EXECUTE'),'server can publish an RPL');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_service_sessions(uuid,uuid,text)','EXECUTE'),'anon cannot list sessions');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_service_sessions(uuid,uuid,text)','EXECUTE'),'browser cannot list sessions directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_service_sessions(uuid,uuid,text)','EXECUTE'),'server can list sessions');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_service_students(uuid,uuid,text)','EXECUTE'),'anon cannot list service students');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_service_students(uuid,uuid,text)','EXECUTE'),'browser cannot list service students directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_service_students(uuid,uuid,text)','EXECUTE'),'server can list service students');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_service_facilitators(uuid,uuid,text)','EXECUTE'),'anon cannot list facilitators');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_service_facilitators(uuid,uuid,text)','EXECUTE'),'browser cannot list facilitators directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_service_facilitators(uuid,uuid,text)','EXECUTE'),'server can list facilitators');
SELECT ok(NOT has_function_privilege('anon','public.create_boarding_counseling_service_session(uuid,uuid,text,uuid,text,text,text,timestamp with time zone,timestamp with time zone,text,uuid,uuid,text)','EXECUTE'),'anon cannot create sessions');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_service_session(uuid,uuid,text,uuid,text,text,text,timestamp with time zone,timestamp with time zone,text,uuid,uuid,text)','EXECUTE'),'browser cannot create sessions directly');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_service_session(uuid,uuid,text,uuid,text,text,text,timestamp with time zone,timestamp with time zone,text,uuid,uuid,text)','EXECUTE'),'server can create sessions');
SELECT ok(NOT has_function_privilege('anon','public.record_boarding_counseling_service_attendance(uuid,uuid,text,uuid,uuid,text,uuid)','EXECUTE'),'anon cannot record attendance');
SELECT ok(NOT has_function_privilege('authenticated','public.record_boarding_counseling_service_attendance(uuid,uuid,text,uuid,uuid,text,uuid)','EXECUTE'),'browser cannot record attendance directly');
SELECT ok(has_function_privilege('service_role','public.record_boarding_counseling_service_attendance(uuid,uuid,text,uuid,uuid,text,uuid)','EXECUTE'),'server can record attendance');

SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_program_terms('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin')),1,'program terms are sourced from the open academic term');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_service_facilitators('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin')),1,'facilitator list contains only active authorized Ustadz');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_service_students('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin')),1,'service roster is tenant scoped');
SELECT is((public.create_boarding_counseling_program('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin','e2970000-0000-4000-8000-000000000021','CPR-001','Belajar Terarah','learning','Rencana penguatan belajar','2027-02-01','2027-06-30','e2970000-0000-4000-8000-000000000041',repeat('a',64))->>'alreadyApplied'),'false','first program create is recorded');
SELECT is((public.create_boarding_counseling_program('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin','e2970000-0000-4000-8000-000000000021','CPR-001','Belajar Terarah','learning','Rencana penguatan belajar','2027-02-01','2027-06-30','e2970000-0000-4000-8000-000000000041',repeat('a',64))->>'alreadyApplied'),'true','program create retry is idempotent');
SELECT throws_ok($$SELECT public.create_boarding_counseling_program('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin','e2970000-0000-4000-8000-000000000021','CPR-001','Changed title','learning','Rencana penguatan belajar','2027-02-01','2027-06-30','e2970000-0000-4000-8000-000000000041',repeat('b',64))$$,'23505','Counseling program request ID reused for another payload','changed program retry is rejected');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_programs('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin')),1,'program listing returns the tenant program');
SELECT is((public.set_boarding_counseling_program_status('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_programs WHERE code='CPR-001'),'publish','e2970000-0000-4000-8000-000000000042')->>'alreadyApplied'),'false','draft program can be published');
SELECT is((public.set_boarding_counseling_program_status('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_programs WHERE code='CPR-001'),'publish','e2970000-0000-4000-8000-000000000042')->>'alreadyApplied'),'true','program publish retry is idempotent');
SELECT is((SELECT status FROM public.boarding_counseling_programs WHERE code='CPR-001'),'published','program status transition is persisted');
SELECT is((public.create_boarding_counseling_service_session('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_programs WHERE code='CPR-001'),'classical','learning','Strategi Belajar','2027-03-10 09:00+00','2027-03-10 10:00+00','Materi strategi belajar','e2970000-0000-4000-8000-000000000012','e2970000-0000-4000-8000-000000000043',repeat('c',64))->>'alreadyApplied'),'false','service session is created under the published program');
SELECT is((public.create_boarding_counseling_service_session('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_programs WHERE code='CPR-001'),'classical','learning','Strategi Belajar','2027-03-10 09:00+00','2027-03-10 10:00+00','Materi strategi belajar','e2970000-0000-4000-8000-000000000012','e2970000-0000-4000-8000-000000000043',repeat('c',64))->>'alreadyApplied'),'true','session create retry is idempotent');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_service_sessions('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin')),1,'service listing returns the created session');
SELECT is((public.record_boarding_counseling_service_attendance('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_service_sessions LIMIT 1),'e2970000-0000-4000-8000-000000000031','present','e2970000-0000-4000-8000-000000000044')->>'alreadyApplied'),'false','service attendance is recorded');
SELECT is((public.record_boarding_counseling_service_attendance('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_service_sessions LIMIT 1),'e2970000-0000-4000-8000-000000000031','present','e2970000-0000-4000-8000-000000000044')->>'alreadyApplied'),'true','attendance retry is idempotent');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_service_attendance),1,'retry does not duplicate service attendance');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_service_events),'4','program, status, session, and attendance events are audited once');
SELECT throws_ok($$SELECT public.list_boarding_counseling_programs('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000013','admin')$$,'42501','Counseling program access denied','missing program permission is rejected by the database');
SELECT throws_ok($$SELECT public.list_boarding_counseling_programs('e2970000-0000-4000-8000-000000000099','e2970000-0000-4000-8000-000000000011','admin')$$,'42501','Counseling program access denied','cross-tenant request is rejected');
SELECT is((public.set_boarding_counseling_program_status('e2970000-0000-4000-8000-000000000001','e2970000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_programs WHERE code='CPR-001'),'close','e2970000-0000-4000-8000-000000000045')->>'alreadyApplied'),'false','published program can be closed');
SELECT is((SELECT status FROM public.boarding_counseling_programs WHERE code='CPR-001'),'closed','closed status is persisted');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_service_events),'5','program close is also append-only audited');

SELECT * FROM finish();
ROLLBACK;
