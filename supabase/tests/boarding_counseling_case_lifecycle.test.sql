-- Status and structured referrals are tenant-scoped, permission-gated,
-- append-only audited, and keep free-form case narrative out of referral rows.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT no_plan();

INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('e2040000-0000-4000-8000-000000000001','counseling-life-a','Counseling Lifecycle A','active'),
 ('e2040000-0000-4000-8000-000000000002','counseling-life-b','Counseling Lifecycle B','active');

INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('e2040000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-life-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2040000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-life-counselor@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2040000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-life-other@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2040000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-life-denied@test.invalid','',now(),'{}','{}',now(),now()),
 ('e2040000-0000-4000-8000-000000000015','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-life-admin-b@test.invalid','',now(),'{}','{}',now(),now());

INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
 ('e2040000-0000-4000-8000-000000000011','e2040000-0000-4000-8000-000000000001','counseling-life-admin@test.invalid','Admin Siklus','admin','active',
  '{"boarding":true,"boarding.tab.counseling-cases":true,"boarding.action.read-counseling-case-status":true,"boarding.action.manage-counseling-case-status":true,"boarding.field.counseling-case-status":true,"boarding.field.counseling-student-identifiers":true,"boarding.tab.counseling-referrals":true,"boarding.action.submit-counseling-referral":true,"boarding.action.read-counseling-referrals":true,"boarding.action.manage-counseling-referrals":true,"boarding.action.assign-counseling-referrals":true,"boarding.field.counseling-referral-identifiers":true,"boarding.field.counseling-referral-student-identifiers":true,"boarding.field.counseling-referral-external-provider":true}'),
 ('e2040000-0000-4000-8000-000000000012','e2040000-0000-4000-8000-000000000001','counseling-life-counselor@test.invalid','Ustadz Ditugaskan','ustadz','active',
  '{"boarding":true,"boarding.tab.counseling":true,"boarding.action.record-counseling":true,"boarding.field.counseling-student-identifiers":true,"boarding.field.counseling-notes":true,"boarding.tab.counseling-cases":true,"boarding.action.read-counseling-case-status":true,"boarding.action.manage-counseling-case-status":true,"boarding.field.counseling-case-status":true,"boarding.tab.counseling-referrals":true,"boarding.action.submit-counseling-referral":true,"boarding.action.read-counseling-referrals":true,"boarding.action.manage-counseling-referrals":true,"boarding.field.counseling-referral-identifiers":true,"boarding.field.counseling-referral-student-identifiers":true,"boarding.field.counseling-referral-external-provider":true}'),
 ('e2040000-0000-4000-8000-000000000013','e2040000-0000-4000-8000-000000000001','counseling-life-other@test.invalid','Ustadz Lain','ustadz','active',
  '{"boarding":true,"boarding.tab.counseling-cases":true,"boarding.action.read-counseling-case-status":true,"boarding.action.manage-counseling-case-status":true,"boarding.field.counseling-case-status":true,"boarding.field.counseling-student-identifiers":true,"boarding.tab.counseling-referrals":true,"boarding.action.read-counseling-referrals":true,"boarding.action.manage-counseling-referrals":true,"boarding.field.counseling-referral-identifiers":true,"boarding.field.counseling-referral-external-provider":true}'),
 ('e2040000-0000-4000-8000-000000000014','e2040000-0000-4000-8000-000000000001','counseling-life-denied@test.invalid','Tanpa Izin','admin','active','{"boarding":true}'),
 ('e2040000-0000-4000-8000-000000000015','e2040000-0000-4000-8000-000000000002','counseling-life-admin-b@test.invalid','Admin Tenant B','admin','active',
  '{"boarding":true,"boarding.tab.counseling-cases":true,"boarding.action.read-counseling-case-status":true,"boarding.action.manage-counseling-case-status":true,"boarding.field.counseling-case-status":true,"boarding.field.counseling-student-identifiers":true,"boarding.tab.counseling-referrals":true,"boarding.action.submit-counseling-referral":true,"boarding.action.read-counseling-referrals":true,"boarding.action.manage-counseling-referrals":true,"boarding.action.assign-counseling-referrals":true,"boarding.field.counseling-referral-identifiers":true,"boarding.field.counseling-referral-student-identifiers":true,"boarding.field.counseling-referral-external-provider":true}');

INSERT INTO public.students(id,tenant_id,source_system,source_record_id,name,status)
VALUES ('e2040000-0000-4000-8000-000000000031','e2040000-0000-4000-8000-000000000001','legacy_import','counseling-life-student','Santri Siklus','Active');
INSERT INTO public.boarding_counseling_sessions(id,tenant_id,student_id,counselor_user_id,session_on,topic_code,note_ciphertext,
  client_request_id,payload_fingerprint)
VALUES ('e2040000-0000-4000-8000-000000000041','e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000031',
  'e2040000-0000-4000-8000-000000000012',current_date,'academic','v1:'||repeat('ab',40),
  'e2040000-0000-4000-8000-000000000051',repeat('a',64));

SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_case_status_events'::regclass),'case status events force RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_referral_requests'::regclass),'referrals force RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_referral_events'::regclass),'referral events force RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_referral_requests','SELECT'),'browser cannot read referral rows directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_referral_requests','DELETE'),'referrals cannot be deleted');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_referral_events','UPDATE'),'referral event log is append-only');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_case_status_events','UPDATE'),'case status audit is append-only');
SELECT ok(has_column_privilege('service_role','public.boarding_counseling_sessions','case_status','UPDATE'),'trusted RPC can update only granted case status field');
SELECT ok(NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='boarding_counseling_referral_requests'
  AND column_name IN ('case_note','case_notes','description','narrative','summary')),'referral intake has no free-text case narrative');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_referral(uuid,uuid,text,text,text,text,uuid,text,uuid)','EXECUTE'),'browser cannot call referral RPC directly');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_referral(uuid,uuid,text,text,text,text,uuid,text,uuid)','EXECUTE'),'trusted API can call referral RPC');

SET LOCAL ROLE service_role;
SELECT is((SELECT case_status FROM public.list_boarding_counseling_case_statuses('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000011','admin') WHERE session_id='e2040000-0000-4000-8000-000000000041'),'open','new case begins open');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_case_statuses('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000012','ustadz')),1,'session author sees own case status');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_case_statuses('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000013','ustadz')),0,'unassigned counselor sees no case status');
SELECT throws_ok($$SELECT public.list_boarding_counseling_case_statuses('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000014','admin')$$,'42501','Counseling case status access denied','account without status permission is rejected');
SELECT is((public.set_boarding_counseling_case_status('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000041','e2040000-0000-4000-8000-000000000012','ustadz','in_progress','follow_up_needed','e2040000-0000-4000-8000-000000000061')->>'alreadyApplied')::BOOLEAN,false,'assigned case counselor can change status');
SELECT is((public.set_boarding_counseling_case_status('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000041','e2040000-0000-4000-8000-000000000012','ustadz','in_progress','follow_up_needed','e2040000-0000-4000-8000-000000000061')->>'alreadyApplied')::BOOLEAN,true,'case status retry is idempotent');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_case_status_events WHERE session_id='e2040000-0000-4000-8000-000000000041'),1,'case status retry creates only one event');
SELECT throws_ok($$SELECT public.set_boarding_counseling_case_status('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000041','e2040000-0000-4000-8000-000000000013','ustadz','monitoring','progress_review','e2040000-0000-4000-8000-000000000062')$$,'42501','Counseling case is outside assigned scope','unassigned counselor cannot change case status');

SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_referral_students('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000011','admin')),1,'referral student picker is tenant scoped');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_referral_counselors('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000011','admin','e2040000-0000-4000-8000-000000000031')),1,'Admin sees eligible explicit counselors for referral assignment');
SELECT is((public.create_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000031','learning','academic_progress','soon',repeat('b',64),'e2040000-0000-4000-8000-000000000011','admin','e2040000-0000-4000-8000-000000000071')->>'alreadyApplied'),'false','Admin can submit a structured referral');
SELECT is((public.create_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000031','learning','academic_progress','soon',repeat('b',64),'e2040000-0000-4000-8000-000000000011','admin','e2040000-0000-4000-8000-000000000071')->>'alreadyApplied'),'true','referral create retry is idempotent');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_referral_requests),1,'idempotent referral is not duplicated');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_referrals('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000012','ustadz')),0,'unassigned counselor does not see submitted referral');
SELECT throws_ok($$SELECT public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000013','ustadz','assign','e2040000-0000-4000-8000-000000000013',NULL,NULL,NULL,repeat('c',64),'e2040000-0000-4000-8000-000000000072')$$,'42501','Counseling referral transition denied','Ustadz cannot assign a counselor');
SELECT is((public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000011','admin','assign','e2040000-0000-4000-8000-000000000012',NULL,NULL,NULL,repeat('c',64),'e2040000-0000-4000-8000-000000000073')->>'alreadyApplied')::BOOLEAN,false,'Admin explicitly assigns an eligible counselor');
SELECT is((public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000011','admin','assign','e2040000-0000-4000-8000-000000000012',NULL,NULL,NULL,repeat('c',64),'e2040000-0000-4000-8000-000000000073')->>'alreadyApplied')::BOOLEAN,true,'assignment retry is idempotent despite event naming');
SELECT is((SELECT status FROM public.boarding_counseling_referral_requests LIMIT 1),'assigned','assignment status is persisted');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_referrals('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000012','ustadz')),1,'assigned counselor sees the referral');
SELECT is((public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000012','ustadz','accept',NULL,NULL,NULL,NULL,repeat('d',64),'e2040000-0000-4000-8000-000000000074')->>'status'),'accepted','assigned counselor can accept referral');
SELECT is((public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000012','ustadz','start',NULL,NULL,NULL,NULL,repeat('e',64),'e2040000-0000-4000-8000-000000000075')->>'status'),'in_progress','accepted referral can start');
SELECT is((public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000012','ustadz','refer_external',NULL,'psychologist','v1:'||repeat('cd',80),current_date+7,repeat('f',64),'e2040000-0000-4000-8000-000000000076')->>'status'),'referred_external','assigned counselor records a structured external referral');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_referrals('e2040000-0000-4000-8000-000000000001','e2040000-0000-4000-8000-000000000012','ustadz') WHERE external_provider_name_ciphertext IS NOT NULL),1,'assigned counselor with field permission sees encrypted provider only through trusted RPC');
SELECT is((public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000012','ustadz','monitor',NULL,NULL,NULL,NULL,repeat('1',64),'e2040000-0000-4000-8000-000000000077')->>'status'),'monitoring','external referral can return to monitoring without dropping its private provider details');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_referral_requests WHERE status='monitoring' AND external_provider_type='psychologist' AND external_provider_name_ciphertext IS NOT NULL),1,'encrypted provider details persist through monitoring');
SELECT is((public.transition_boarding_counseling_referral('e2040000-0000-4000-8000-000000000001',(SELECT id FROM public.boarding_counseling_referral_requests LIMIT 1),'e2040000-0000-4000-8000-000000000012','ustadz','close',NULL,NULL,NULL,NULL,repeat('2',64),'e2040000-0000-4000-8000-000000000078')->>'status'),'closed','assigned counselor can close a monitored referral');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_referral_events),7,'submission, assignment, accept, start, external referral, monitoring, and close are each audited once');
SELECT throws_ok($$SELECT public.list_boarding_counseling_referrals('e2040000-0000-4000-8000-000000000002','e2040000-0000-4000-8000-000000000011','admin')$$,'42501','Counseling referral access denied','cross-tenant referral reads are denied');

SELECT * FROM finish();
ROLLBACK;
