-- Scheduling requests carry no case narrative. Linked Santri/Wali scope,
-- counselor assignment, idempotency, append-only events, and consent boundary.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();

INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e2010000-0000-4000-8000-000000000001','appt-test-a','Appointment Test A','active'),
 ('e2010000-0000-4000-8000-000000000002','appt-test-b','Appointment Test B','active');

INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e2010000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','appt-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2010000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','appt-counselor@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2010000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','appt-student@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2010000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','appt-guardian@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2010000-0000-4000-8000-000000000015','00000000-0000-0000-0000-000000000000','authenticated','authenticated','appt-other-counselor@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2010000-0000-4000-8000-000000000016','00000000-0000-0000-0000-000000000000','authenticated','authenticated','appt-admin-b@test.invalid','',now(),'{}','{}',now(),now());

INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e2010000-0000-4000-8000-000000000011','e2010000-0000-4000-8000-000000000001','appt-admin@test.invalid','Admin Janji','admin','active','{"boarding":true,"boarding.tab.counseling-appointments":true,"boarding.action.manage-counseling-appointments":true,"boarding.field.counseling-appointment-identifiers":true}'),
 ('e2010000-0000-4000-8000-000000000012','e2010000-0000-4000-8000-000000000001','appt-counselor@test.invalid','Konselor Uji','ustadz','active','{"boarding":true,"boarding.tab.counseling-appointments":true,"boarding.action.manage-counseling-appointments":true,"boarding.field.counseling-appointment-identifiers":true,"boarding.tab.counseling":true,"boarding.action.record-counseling":true,"boarding.field.counseling-student-identifiers":true,"boarding.field.counseling-notes":true}'),
 ('e2010000-0000-4000-8000-000000000013','e2010000-0000-4000-8000-000000000001','appt-student@test.invalid','Santri Janji','santri','active','{"boarding":true,"boarding.tab.counseling-appointments":true,"boarding.action.request-counseling-appointment":true}'),
 ('e2010000-0000-4000-8000-000000000014','e2010000-0000-4000-8000-000000000001','appt-guardian@test.invalid','Wali Janji','wali_santri','active','{"boarding":true,"boarding.tab.counseling-appointments":true,"boarding.action.request-counseling-appointment":true}'),
 ('e2010000-0000-4000-8000-000000000015','e2010000-0000-4000-8000-000000000001','appt-other-counselor@test.invalid','Konselor Lain','ustadz','active','{"boarding":true,"boarding.tab.counseling-appointments":true,"boarding.action.manage-counseling-appointments":true,"boarding.field.counseling-appointment-identifiers":true,"boarding.tab.counseling":true,"boarding.action.record-counseling":true,"boarding.field.counseling-student-identifiers":true,"boarding.field.counseling-notes":true}'),
 ('e2010000-0000-4000-8000-000000000016','e2010000-0000-4000-8000-000000000002','appt-admin-b@test.invalid','Admin Tenant B','admin','active','{"boarding":true,"boarding.tab.counseling-appointments":true,"boarding.action.manage-counseling-appointments":true,"boarding.field.counseling-appointment-identifiers":true}');

INSERT INTO public.tenant_reference_items(tenant_id,domain,code,name,description,status,nis_grade_code,created_by_user_id,updated_by_user_id) VALUES
 ('e2010000-0000-4000-8000-000000000001','academic_grade_level','APPT_GRADE_VII','VII','Grade for appointment tests.','active','07','e2010000-0000-4000-8000-000000000011','e2010000-0000-4000-8000-000000000011'),
 ('e2010000-0000-4000-8000-000000000001','academic_grade_level','APPT_GRADE_VIII','VIII','Grade for appointment tests.','active','08','e2010000-0000-4000-8000-000000000011','e2010000-0000-4000-8000-000000000011'),
 ('e2010000-0000-4000-8000-000000000002','academic_grade_level','APPT_B_GRADE_VII','VII','Grade for appointment tests.','active','07','e2010000-0000-4000-8000-000000000016','e2010000-0000-4000-8000-000000000016');

INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
 ('e2010000-0000-4000-8000-000000000021','e2010000-0000-4000-8000-000000000001','APPT-A-001','Santri Janji A',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
 ('e2010000-0000-4000-8000-000000000022','e2010000-0000-4000-8000-000000000001','APPT-A-002','Santri Janji B',decode(repeat('ac',44),'hex'),decode(repeat('ce',32),'hex'),'VIII'),
 ('e2010000-0000-4000-8000-000000000023','e2010000-0000-4000-8000-000000000002','APPT-B-001','Santri Tenant B',decode(repeat('ad',44),'hex'),decode(repeat('cf',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
 ('e2010000-0000-4000-8000-000000000031','e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000021','9910200001','Santri Janji A','L','VII',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'Active'),
 ('e2010000-0000-4000-8000-000000000032','e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000022','9910200002','Santri Janji B','P','VIII',decode(repeat('35',44),'hex'),decode(repeat('57',32),'hex'),'Active'),
 ('e2010000-0000-4000-8000-000000000033','e2010000-0000-4000-8000-000000000002','e2010000-0000-4000-8000-000000000023','9910200003','Santri Tenant B','L','VII',decode(repeat('36',44),'hex'),decode(repeat('58',32),'hex'),'Active');
UPDATE public.profiles SET linked_santri_id='e2010000-0000-4000-8000-000000000031'
WHERE user_id='e2010000-0000-4000-8000-000000000013';
INSERT INTO public.guardians(id,tenant_id,source_candidate_id,name,phone,status)
VALUES('e2010000-0000-4000-8000-000000000041','e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000021','Wali Janji','+620000000041','Active');
INSERT INTO public.guardian_students(tenant_id,guardian_id,student_id)
VALUES('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000041','e2010000-0000-4000-8000-000000000031');
INSERT INTO public.guardian_user_accounts(tenant_id,guardian_id,user_id,status)
VALUES('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000041','e2010000-0000-4000-8000-000000000014','active');

SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_appointment_requests'::regclass),'appointment requests force RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_appointment_events'::regclass),'appointment events force RLS');
SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_appointment_requests','SELECT'),'anon cannot read appointment requests directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_appointment_requests','SELECT'),'authenticated cannot read appointment requests directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_appointment_requests','DELETE'),'appointment requests cannot be deleted');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_appointment_events','UPDATE'),'appointment events remain append-only');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_appointment_events','DELETE'),'appointment events cannot be deleted');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_appointment_request(uuid,uuid,text,uuid,text,timestamp with time zone,timestamp with time zone,uuid,text)','EXECUTE'),'browser cannot call appointment creation RPC directly');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_appointment_request(uuid,uuid,text,uuid,text,timestamp with time zone,timestamp with time zone,uuid,text)','EXECUTE'),'trusted API can call appointment creation RPC');

SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_appointment_students('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000013','santri')),1,'Santri can select only the linked student');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_appointment_students('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000014','wali_santri')),1,'Wali can select only the linked student');
SELECT is((SELECT student_id FROM public.list_boarding_counseling_appointment_students('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000013','santri') LIMIT 1),'e2010000-0000-4000-8000-000000000031'::UUID,'Santri picker returns own linked student');

SELECT is((public.create_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000013','santri','e2010000-0000-4000-8000-000000000031','learning',now()+interval '2 days',now()+interval '2 days 1 hour','e2010000-0000-4000-8000-000000000051','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->>'alreadyApplied')::BOOLEAN,false,'Santri can create a scheduling-only request');
SELECT is((public.create_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000013','santri','e2010000-0000-4000-8000-000000000031','learning',now()+interval '2 days',now()+interval '2 days 1 hour','e2010000-0000-4000-8000-000000000051','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->>'alreadyApplied')::BOOLEAN,true,'replayed request is idempotent');
SELECT throws_ok($$SELECT public.create_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000013','santri','e2010000-0000-4000-8000-000000000031','personal',now()+interval '2 days',now()+interval '2 days 1 hour','e2010000-0000-4000-8000-000000000051','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')$$,'23505','Appointment request ID reused with different payload');
SELECT throws_ok($$SELECT public.create_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000013','santri','e2010000-0000-4000-8000-000000000032','personal',now()+interval '2 days',now()+interval '2 days 1 hour','e2010000-0000-4000-8000-000000000052','cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc')$$,'42501','Counseling appointment student scope denied');
SELECT throws_ok($$SELECT public.create_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000014','wali_santri','e2010000-0000-4000-8000-000000000032','personal',now()+interval '2 days',now()+interval '2 days 1 hour','e2010000-0000-4000-8000-000000000053','dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd')$$,'42501','Counseling appointment guardian scope denied');

SELECT is((public.create_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000011','admin','e2010000-0000-4000-8000-000000000032','career',now()+interval '3 days',now()+interval '3 days 1 hour','e2010000-0000-4000-8000-000000000054','eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')->>'alreadyApplied')::BOOLEAN,false,'Admin can create an assisted request within tenant scope');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_appointment_requests('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000011','admin')),2,'Admin sees tenant-scoped appointment requests');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_appointment_requests('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000014','wali_santri')),1,'Wali sees only linked student appointment requests');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_appointment_requests('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000015','ustadz')),0,'counselor sees no unassigned requests');

SELECT is((public.decide_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000011','admin',(SELECT id FROM public.boarding_counseling_appointment_requests WHERE client_request_id='e2010000-0000-4000-8000-000000000051'),'accept',now()+interval '2 days',now()+interval '2 days 1 hour','e2010000-0000-4000-8000-000000000012','e2010000-0000-4000-8000-000000000061','ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff')->>'success')::BOOLEAN,true,'Admin can schedule and explicitly assign an eligible counselor');
SELECT is((SELECT status FROM public.boarding_counseling_appointment_requests WHERE client_request_id='e2010000-0000-4000-8000-000000000051'),'accepted','accepted appointment has a selected counselor and schedule');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_appointment_requests('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000012','ustadz')),1,'explicitly assigned counselor sees their appointment');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_appointment_requests('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000015','ustadz')),0,'another counselor cannot see the assigned appointment');
SELECT is((public.decide_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000014','wali_santri',(SELECT id FROM public.boarding_counseling_appointment_requests WHERE client_request_id='e2010000-0000-4000-8000-000000000051'),'cancel',NULL,NULL,NULL,'e2010000-0000-4000-8000-000000000062','1111111111111111111111111111111111111111111111111111111111111111')->>'success')::BOOLEAN,true,'linked Wali can cancel the scheduled appointment');
SELECT is((public.decide_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000014','wali_santri',(SELECT id FROM public.boarding_counseling_appointment_requests WHERE client_request_id='e2010000-0000-4000-8000-000000000051'),'cancel',NULL,NULL,NULL,'e2010000-0000-4000-8000-000000000062','1111111111111111111111111111111111111111111111111111111111111111')->>'alreadyApplied')::BOOLEAN,true,'replayed cancellation remains idempotent after status changes');
SELECT throws_ok($$SELECT public.decide_boarding_counseling_appointment_request('e2010000-0000-4000-8000-000000000001','e2010000-0000-4000-8000-000000000014','wali_santri',(SELECT id FROM public.boarding_counseling_appointment_requests WHERE client_request_id='e2010000-0000-4000-8000-000000000051'),'cancel',NULL,NULL,NULL,'e2010000-0000-4000-8000-000000000062','2222222222222222222222222222222222222222222222222222222222222222')$$,'23505','Appointment decision ID reused with different payload');
SELECT is((SELECT status FROM public.boarding_counseling_appointment_requests WHERE client_request_id='e2010000-0000-4000-8000-000000000051'),'cancelled','cancellation removes scheduled metadata but preserves request history');
SELECT ok(NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='boarding_counseling_appointment_requests' AND column_name IN ('case_notes','note_ciphertext','description','narrative')),'appointment table has no case narrative field');
SELECT ok(EXISTS(SELECT 1 FROM public.boarding_counseling_appointment_events WHERE event_type='requested')
  AND EXISTS(SELECT 1 FROM public.boarding_counseling_appointment_events WHERE event_type='accepted')
  AND EXISTS(SELECT 1 FROM public.boarding_counseling_appointment_events WHERE event_type='cancelled'),'request lifecycle is append-only audited');

SELECT * FROM finish();
ROLLBACK;
