-- Aggregate workload reports are admin-only and omit all student identifiers
-- and narrative fields from their result contract.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();

INSERT INTO public.tenants(id,slug,name,time_zone,status) VALUES
 ('e2050000-0000-4000-8000-000000000001','counseling-workload-a','Counseling Workload A','Asia/Jakarta','active'),
 ('e2050000-0000-4000-8000-000000000002','counseling-workload-b','Counseling Workload B','Asia/Makassar','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e2050000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','workload-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2050000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','workload-counselor@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2050000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','workload-denied@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e2050000-0000-4000-8000-000000000011','e2050000-0000-4000-8000-000000000001','workload-admin@test.invalid','Admin Rekap','admin','active',
  '{"boarding":true,"boarding.tab.counseling-workload":true,"boarding.action.read-counseling-workload":true,"boarding.field.counseling-workload":true}'),
 ('e2050000-0000-4000-8000-000000000012','e2050000-0000-4000-8000-000000000001','workload-counselor@test.invalid','Konselor Rekap','ustadz','active',
  '{"boarding":true,"boarding.tab.counseling":true,"boarding.action.record-counseling":true,"boarding.field.counseling-student-identifiers":true,"boarding.field.counseling-notes":true}'),
 ('e2050000-0000-4000-8000-000000000013','e2050000-0000-4000-8000-000000000001','workload-denied@test.invalid','Admin Tanpa Izin','admin','active','{"boarding":true}');
INSERT INTO public.students(id,tenant_id,source_system,source_record_id,name,status) VALUES
 ('e2050000-0000-4000-8000-000000000031','e2050000-0000-4000-8000-000000000001','legacy_import','counseling-workload-student','Santri Rahasia','active');
INSERT INTO public.boarding_counseling_sessions(id,tenant_id,student_id,counselor_user_id,session_on,topic_code,note_ciphertext,client_request_id,payload_fingerprint)
VALUES ('e2050000-0000-4000-8000-000000000041','e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000031',
 'e2050000-0000-4000-8000-000000000012',current_date,'academic','v1:'||repeat('ab',40),
 'e2050000-0000-4000-8000-000000000051',repeat('a',64));

INSERT INTO public.academic_terms(id,tenant_id,name,starts_on,ends_on,status,created_by,updated_by)
VALUES ('e2050000-0000-4000-8000-000000000021','e2050000-0000-4000-8000-000000000001','Periode Rekap','2027-01-01','2027-12-31','open',
 'e2050000-0000-4000-8000-000000000011','e2050000-0000-4000-8000-000000000011');
INSERT INTO public.boarding_counseling_programs(tenant_id,academic_term_id,code,title,service_area,outline,starts_on,ends_on,status,created_by_user_id,client_request_id,payload_fingerprint)
VALUES ('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000021','CWR-001','Program Rekap','learning','',
 current_date,current_date+30,'published','e2050000-0000-4000-8000-000000000011','e2050000-0000-4000-8000-000000000061',repeat('b',64));
INSERT INTO public.boarding_counseling_service_sessions(tenant_id,program_id,service_kind,service_area,title,starts_at,ends_at,facilitator_user_id,status,created_by_user_id,client_request_id,payload_fingerprint)
VALUES ('e2050000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_programs WHERE code='CWR-001'),
 'group','learning','Layanan kelompok',(current_date+1)::timestamp AT TIME ZONE 'Asia/Jakarta',
 ((current_date+1)::timestamp + interval '1 hour') AT TIME ZONE 'Asia/Jakarta','e2050000-0000-4000-8000-000000000012','completed',
 'e2050000-0000-4000-8000-000000000011','e2050000-0000-4000-8000-000000000062',repeat('c',64));
INSERT INTO public.boarding_counseling_service_sessions(tenant_id,program_id,service_kind,service_area,title,starts_at,ends_at,facilitator_user_id,status,created_by_user_id,client_request_id,payload_fingerprint)
VALUES ('e2050000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_programs WHERE code='CWR-001'),
 'classical','learning','Layanan klasikal',(current_date+2)::timestamp AT TIME ZONE 'Asia/Jakarta',
 ((current_date+2)::timestamp + interval '45 minutes') AT TIME ZONE 'Asia/Jakarta','e2050000-0000-4000-8000-000000000012','completed',
 'e2050000-0000-4000-8000-000000000011','e2050000-0000-4000-8000-000000000065',repeat('f',64));
INSERT INTO public.boarding_counseling_service_attendance(tenant_id,service_session_id,student_id,status,recorded_by_user_id)
SELECT 'e2050000-0000-4000-8000-000000000001',s.id,'e2050000-0000-4000-8000-000000000031','present','e2050000-0000-4000-8000-000000000012'
FROM public.boarding_counseling_service_sessions s
WHERE s.client_request_id IN ('e2050000-0000-4000-8000-000000000062','e2050000-0000-4000-8000-000000000065');
INSERT INTO public.boarding_counseling_referral_requests(tenant_id,student_id,requester_user_id,assigned_counselor_user_id,service_area,reason_code,status,client_request_id,payload_fingerprint)
VALUES ('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000031','e2050000-0000-4000-8000-000000000011',
 'e2050000-0000-4000-8000-000000000012','learning','academic_progress','assigned','e2050000-0000-4000-8000-000000000063',repeat('d',64));
INSERT INTO public.boarding_counseling_appointment_requests(tenant_id,student_id,requester_user_id,requester_role,service_area,preferred_start_at,preferred_end_at,status,
 assigned_counselor_user_id,scheduled_start_at,scheduled_end_at,client_request_id,payload_fingerprint)
VALUES ('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000031','e2050000-0000-4000-8000-000000000011','admin','learning',
 now()+interval '2 days',now()+interval '2 days 1 hour','accepted','e2050000-0000-4000-8000-000000000012',now()+interval '2 days',now()+interval '2 days 1 hour',
 'e2050000-0000-4000-8000-000000000064',repeat('e',64));

SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_workload(uuid,uuid,text,date,date)','EXECUTE'),'anon cannot call workload RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_workload(uuid,uuid,text,date,date)','EXECUTE'),'browser role cannot call workload RPC directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_workload(uuid,uuid,text,date,date)','EXECUTE'),'trusted server can call workload RPC');

SET LOCAL ROLE service_role;
SELECT is((SELECT individual_sessions FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),1::BIGINT,'report counts individual sessions in range');
SELECT is((SELECT active_cases FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),1::BIGINT,'report counts open cases without reading the note');
SELECT is((SELECT classical_sessions FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),1::BIGINT,'report counts classical services separately');
SELECT is((SELECT classical_service_hours FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),0.75::NUMERIC,'report totals completed classical service hours');
SELECT is((SELECT group_sessions FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),1::BIGINT,'report counts completed group services in tenant date range');
SELECT is((SELECT students_handled FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),1::BIGINT,'report counts distinct students handled across private and group services');
SELECT is((SELECT active_referrals FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),1::BIGINT,'report counts active assigned referrals');
SELECT is((SELECT scheduled_appointments FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)),1::BIGINT,'report counts accepted appointments in tenant date range');
SELECT ok(NOT (to_jsonb(report_row) ? 'student_id') AND NOT (to_jsonb(report_row) ? 'student_name') AND NOT (to_jsonb(report_row) ? 'note_ciphertext'),
 'report rows exclude student identifiers and confidential note ciphertext')
FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30) AS report_row
LIMIT 1;
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000013','admin',current_date-1,current_date+30)$$,
 '42501','Counseling workload access denied','Admin without the report tab, action, and field is rejected');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000012','ustadz',current_date-1,current_date+30)$$,
 '42501','Counseling workload access denied','counselors cannot access the admin workload report');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000002','e2050000-0000-4000-8000-000000000011','admin',current_date-1,current_date+30)$$,
 '42501','Counseling workload access denied','cross-tenant report requests are rejected');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date,current_date-1)$$,
 '22023','Invalid counseling workload range','reverse date range is rejected');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_workload('e2050000-0000-4000-8000-000000000001','e2050000-0000-4000-8000-000000000011','admin',current_date,current_date+366)$$,
 '22023','Invalid counseling workload range','date range over 366 days is rejected');

SELECT * FROM finish();
ROLLBACK;
