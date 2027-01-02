-- Tenant, role, counselor assignment, encryption boundary, and audit coverage.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO public.tenants (id,slug,name,status) VALUES
  ('e2700000-0000-4000-8000-000000000001','assessment-tenant-a','Assessment Tenant A','active'),
  ('e2700000-0000-4000-8000-000000000002','assessment-tenant-b','Assessment Tenant B','active');
INSERT INTO auth.users (id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
  ('e2700000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','assessment-admin@test.invalid','',now(),'{}','{}',now(),now()),
  ('e2700000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','assessment-counselor@test.invalid','',now(),'{}','{}',now(),now()),
  ('e2700000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','assessment-unassigned@test.invalid','',now(),'{}','{}',now(),now()),
  ('e2700000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','assessment-student@test.invalid','',now(),'{}','{}',now(),now()),
  ('e2700000-0000-4000-8000-000000000015','00000000-0000-0000-0000-000000000000','authenticated','authenticated','assessment-tenant-b-admin@test.invalid','',now(),'{}','{}',now(),now()),
  ('e2700000-0000-4000-8000-000000000016','00000000-0000-0000-0000-000000000000','authenticated','authenticated','assessment-denied-admin@test.invalid','',now(),'{}','{}',now(),now());

INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status,module_permissions) VALUES
  ('e2700000-0000-4000-8000-000000000011','e2700000-0000-4000-8000-000000000001','assessment-admin@test.invalid','Admin Asesmen','admin','active',
   '{"boarding":true,"boarding.tab.counseling-interest":true,"boarding.action.manage-counseling-assessments":true,"boarding.action.assign-counseling-assessments":true,"boarding.action.read-counseling-assessment-results":true,"boarding.field.counseling-assessment-forms":true,"boarding.field.counseling-assessment-student-identifiers":true,"boarding.field.counseling-assessment-responses":true}'),
  ('e2700000-0000-4000-8000-000000000012','e2700000-0000-4000-8000-000000000001','assessment-counselor@test.invalid','Ustadz Ditugaskan','ustadz','active',
   '{"boarding":true,"boarding.tab.counseling-interest":true,"boarding.action.assign-counseling-assessments":true,"boarding.action.read-counseling-assessment-results":true,"boarding.field.counseling-assessment-forms":true,"boarding.field.counseling-assessment-student-identifiers":true,"boarding.field.counseling-assessment-responses":true}'),
  ('e2700000-0000-4000-8000-000000000013','e2700000-0000-4000-8000-000000000001','assessment-unassigned@test.invalid','Ustadz Tidak Ditugaskan','ustadz','active',
   '{"boarding":true,"boarding.tab.counseling-interest":true,"boarding.action.assign-counseling-assessments":true,"boarding.action.read-counseling-assessment-results":true,"boarding.field.counseling-assessment-forms":true,"boarding.field.counseling-assessment-student-identifiers":true,"boarding.field.counseling-assessment-responses":true}'),
  ('e2700000-0000-4000-8000-000000000014','e2700000-0000-4000-8000-000000000001','assessment-student@test.invalid','Santri Asesmen','santri','active',
   '{"boarding":true,"boarding.tab.counseling-interest":true,"boarding.action.complete-counseling-assessment":true,"boarding.field.counseling-assessment-forms":true}'),
  ('e2700000-0000-4000-8000-000000000015','e2700000-0000-4000-8000-000000000002','assessment-tenant-b-admin@test.invalid','Admin Tenant B','admin','active',
   '{"boarding":true,"boarding.tab.counseling-interest":true,"boarding.action.manage-counseling-assessments":true,"boarding.field.counseling-assessment-forms":true}'),
  ('e2700000-0000-4000-8000-000000000016','e2700000-0000-4000-8000-000000000001','assessment-denied-admin@test.invalid','Admin Tanpa Hak Respons','admin','active',
   '{"boarding":true,"boarding.tab.counseling-interest":true,"boarding.action.assign-counseling-assessments":true,"boarding.action.read-counseling-assessment-results":true,"boarding.field.counseling-assessment-forms":true,"boarding.field.counseling-assessment-student-identifiers":true}');
UPDATE public.profiles SET linked_santri_id='e2700000-0000-4000-8000-000000000301'
WHERE tenant_id='e2700000-0000-4000-8000-000000000001' AND user_id='e2700000-0000-4000-8000-000000000014';

INSERT INTO public.tenant_reference_items (
  tenant_id,domain,code,name,description,nis_grade_code,created_by_user_id,updated_by_user_id
) VALUES
  ('e2700000-0000-4000-8000-000000000001','academic_grade_level','ASSESS_VII','VII','Jenjang sintetis untuk uji asesmen.','71','e2700000-0000-4000-8000-000000000011','e2700000-0000-4000-8000-000000000011'),
  ('e2700000-0000-4000-8000-000000000002','academic_grade_level','ASSESS_VII','VII','Jenjang sintetis untuk uji asesmen.','72','e2700000-0000-4000-8000-000000000015','e2700000-0000-4000-8000-000000000015');

INSERT INTO public.candidates(id,tenant_id,registration_id,name,nik_ciphertext,nik_fingerprint,grade) VALUES
  ('e2700000-0000-4000-8000-000000000201','e2700000-0000-4000-8000-000000000001','ASSESS-CAND-A','Santri Asesmen A',decode(repeat('a1',44),'hex'),decode(repeat('b1',32),'hex'),'VII'),
  ('e2700000-0000-4000-8000-000000000202','e2700000-0000-4000-8000-000000000002','ASSESS-CAND-B','Santri Asesmen B',decode(repeat('a2',44),'hex'),decode(repeat('b2',32),'hex'),'VII'),
  ('e2700000-0000-4000-8000-000000000203','e2700000-0000-4000-8000-000000000001','ASSESS-CAND-AKTIF','Santri Asesmen Aktif',decode(repeat('a3',44),'hex'),decode(repeat('b3',32),'hex'),'VII'),
  ('e2700000-0000-4000-8000-000000000204','e2700000-0000-4000-8000-000000000001','ASSESS-CAND-ALUMNI','Santri Alumni Asesmen',decode(repeat('a4',44),'hex'),decode(repeat('b4',32),'hex'),'VII'),
  ('e2700000-0000-4000-8000-000000000205','e2700000-0000-4000-8000-000000000001','ASSESS-CAND-STATUS','Santri Status Belum Dikenal',decode(repeat('a5',44),'hex'),decode(repeat('b5',32),'hex'),'VII');
INSERT INTO public.students(id,tenant_id,source_candidate_id,nis,name,gender,grade,nik_ciphertext,nik_fingerprint,status) VALUES
  ('e2700000-0000-4000-8000-000000000301','e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000201','9270000001','Santri Asesmen A','L','VII',decode(repeat('c1',44),'hex'),decode(repeat('d1',32),'hex'),'active'),
  ('e2700000-0000-4000-8000-000000000302','e2700000-0000-4000-8000-000000000002','e2700000-0000-4000-8000-000000000202','9270000002','Santri Asesmen B','P','VII',decode(repeat('c2',44),'hex'),decode(repeat('d2',32),'hex'),'active'),
  ('e2700000-0000-4000-8000-000000000303','e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000203','9270000003','Santri Asesmen Aktif','L','VII',decode(repeat('c3',44),'hex'),decode(repeat('d3',32),'hex'),'Aktif'),
  ('e2700000-0000-4000-8000-000000000304','e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000204','9270000004','Santri Alumni Asesmen','P','VII',decode(repeat('c4',44),'hex'),decode(repeat('d4',32),'hex'),'graduated'),
  ('e2700000-0000-4000-8000-000000000305','e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000205','9270000005','Santri Status Belum Dikenal','L','VII',decode(repeat('c5',44),'hex'),decode(repeat('d5',32),'hex'),'pending');

SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_assessment_forms'::regclass), 'assessment forms force RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_assessment_assignments'::regclass), 'assessment assignments force RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_assessment_responses'::regclass), 'encrypted responses force RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_assessment_events'::regclass), 'assessment audit events force RLS');
SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_assessment_responses','SELECT') AND NOT has_table_privilege('authenticated','public.boarding_counseling_assessment_responses','SELECT'), 'browser roles cannot read encrypted responses directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_assessment_responses','UPDATE,DELETE') AND NOT has_table_privilege('service_role','public.boarding_counseling_assessment_events','UPDATE,DELETE'), 'responses and audit entries are append-only for the trusted server');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_assessment_form(uuid,uuid,text,text,text,text,text,jsonb,uuid[],uuid,text)','EXECUTE') AND has_function_privilege('service_role','public.create_boarding_counseling_assessment_form(uuid,uuid,text,text,text,text,text,jsonb,uuid[],uuid,text)','EXECUTE'), 'only the trusted server can execute assessment mutations');

SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_assessment_students(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin')),2,
  'assessment roster contains only Active/Aktif students and excludes alumni and unknown statuses');
CREATE TEMP TABLE assessment_created AS SELECT public.create_boarding_counseling_assessment_form(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin',
  'PMB-2027-01','Penelusuran Minat dan Bakat','interest_talent','Pemetaan minat pendidikan',
  '[{"id":"q1","prompt":"Bidang yang diminati","domain":"career","options":[{"id":"science","label":"Sains","score":2,"outcomeCode":"science"},{"id":"social","label":"Sosial","score":1,"outcomeCode":"social"}]},{"id":"q2","prompt":"Cara belajar yang nyaman","domain":"learning","options":[{"id":"visual","label":"Visual","score":2},{"id":"practice","label":"Praktik","score":1}]}]'::jsonb,
  ARRAY['e2700000-0000-4000-8000-000000000012'::uuid],'e2700000-0000-4000-8000-000000000401','a1'::text || repeat('a',62)
) AS result;
SELECT is((SELECT result->>'alreadyApplied' FROM assessment_created),'false','Admin can create a structured interest and talent assessment');
SELECT is(public.create_boarding_counseling_assessment_form(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin',
  'PMB-2027-01','Penelusuran Minat dan Bakat','interest_talent','Pemetaan minat pendidikan',
  '[{"id":"q1","prompt":"Bidang yang diminati","domain":"career","options":[{"id":"science","label":"Sains","score":2,"outcomeCode":"science"},{"id":"social","label":"Sosial","score":1,"outcomeCode":"social"}]},{"id":"q2","prompt":"Cara belajar yang nyaman","domain":"learning","options":[{"id":"visual","label":"Visual","score":2},{"id":"practice","label":"Praktik","score":1}]}]'::jsonb,
  ARRAY['e2700000-0000-4000-8000-000000000012'::uuid],'e2700000-0000-4000-8000-000000000401','a1'::text || repeat('a',62))->>'alreadyApplied','true','an exact form retry is idempotent');
SELECT throws_ok($$SELECT public.create_boarding_counseling_assessment_form(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000016','admin',
  'PMB-DENIED','Form Ditolak','interest_talent','',
  '[{"id":"q1","prompt":"Minat belajar","domain":"career","options":[{"id":"a","label":"A","score":1},{"id":"b","label":"B","score":0}]}]'::jsonb,
  ARRAY['e2700000-0000-4000-8000-000000000012'::uuid],'e2700000-0000-4000-8000-000000000402',repeat('b',64))$$,'42501',NULL,'an actor without form-management action cannot create a form');
SELECT throws_ok($$SELECT public.create_boarding_counseling_assessment_form(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin',
  'PMB-BAD-CHOICE','Pilihan Tidak Valid','interest_talent','',
  '[{"id":"q1","prompt":"Minat belajar","domain":"career","options":[{"id":"a","label":"A","score":999},{"id":"b","label":"B","score":0}]}]'::jsonb,
  ARRAY['e2700000-0000-4000-8000-000000000012'::uuid],'e2700000-0000-4000-8000-000000000404',repeat('c',64))$$,'22023',NULL,'invalid choice score is still rejected');
SELECT throws_ok($$INSERT INTO public.boarding_counseling_assessment_forms(tenant_id,code,title,assessment_type,questions,created_by_user_id,client_request_id,payload_fingerprint)
  VALUES('e2700000-0000-4000-8000-000000000001','BAD-JSON','Invalid shape','akpd','{}'::jsonb,'e2700000-0000-4000-8000-000000000011','e2700000-0000-4000-8000-000000000403',repeat('c',64))$$,'23514',NULL,'a non-array question payload is rejected by the form constraint');

CREATE TEMP TABLE assessment_form_id AS SELECT (result->>'formId')::uuid AS id FROM assessment_created;
SELECT is((public.publish_boarding_counseling_assessment_form(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin',(SELECT id FROM assessment_form_id),'publish')->>'success'),'true','Admin publishes the immutable form');
SELECT is((public.publish_boarding_counseling_assessment_form(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin',(SELECT id FROM assessment_form_id),'publish')->>'alreadyApplied'),'true','a repeated publish operation is safe');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_assessment_events
  WHERE tenant_id='e2700000-0000-4000-8000-000000000001' AND form_id=(SELECT id FROM assessment_form_id) AND event_type='form_published'),1,'repeated publication creates one audit event');
SELECT is((public.assign_boarding_counseling_assessment(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000012','ustadz',(SELECT id FROM assessment_form_id),'e2700000-0000-4000-8000-000000000301',NULL,'e2700000-0000-4000-8000-000000000411',repeat('d',64))->>'alreadyApplied'),'false','an explicitly assigned counselor can assign the form to an active student');
SELECT is((public.assign_boarding_counseling_assessment(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000012','ustadz',(SELECT id FROM assessment_form_id),'e2700000-0000-4000-8000-000000000301',NULL,'e2700000-0000-4000-8000-000000000411',repeat('d',64))->>'alreadyApplied'),'true','an exact assignment retry is idempotent');
SELECT throws_ok($$SELECT public.assign_boarding_counseling_assessment(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000013','ustadz',(SELECT id FROM assessment_form_id),'e2700000-0000-4000-8000-000000000301',NULL,'e2700000-0000-4000-8000-000000000412',repeat('e',64))$$,'42501',NULL,'an unassigned counselor cannot distribute the form');
SELECT throws_ok($$SELECT public.assign_boarding_counseling_assessment(
  'e2700000-0000-4000-8000-000000000002','e2700000-0000-4000-8000-000000000015','admin',(SELECT id FROM assessment_form_id),'e2700000-0000-4000-8000-000000000302',NULL,'e2700000-0000-4000-8000-000000000413',repeat('f',64))$$,'42501',NULL,'a form from another tenant cannot be assigned');
SELECT throws_ok($$SELECT public.assign_boarding_counseling_assessment(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin',(SELECT id FROM assessment_form_id),'e2700000-0000-4000-8000-000000000304',NULL,'e2700000-0000-4000-8000-000000000414',repeat('a',64))$$,'23503',NULL,'PMB cannot be assigned to a graduated student');
SELECT throws_ok($$SELECT public.assign_boarding_counseling_assessment(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000011','admin',(SELECT id FROM assessment_form_id),'e2700000-0000-4000-8000-000000000305',NULL,'e2700000-0000-4000-8000-000000000415',repeat('b',64))$$,'23503',NULL,'PMB assignment fails closed for an unknown student status');

UPDATE public.profiles SET linked_santri_id='e2700000-0000-4000-8000-000000000304'
WHERE tenant_id='e2700000-0000-4000-8000-000000000001' AND user_id='e2700000-0000-4000-8000-000000000014';
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_assessment_assignments(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000014','santri')$$,
  '42501',NULL,'an alumni-linked respondent cannot open student PMB assessments');
UPDATE public.profiles SET linked_santri_id='e2700000-0000-4000-8000-000000000301'
WHERE tenant_id='e2700000-0000-4000-8000-000000000001' AND user_id='e2700000-0000-4000-8000-000000000014';

SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_assessment_assignments(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000014','santri')),1,'a student sees only their own assignment');
SELECT ok((SELECT student_name IS NULL FROM public.list_boarding_counseling_assessment_assignments(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000014','santri')),'student assignment response omits the respondent identity');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_assessment_responses(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000013','ustadz',(SELECT id FROM assessment_form_id))$$,'42501',NULL,'an unassigned counselor cannot read assessment responses');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_assessment_responses(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000016','admin',(SELECT id FROM assessment_form_id))$$,'42501',NULL,'a missing response-field permission blocks report data');

SELECT is((public.submit_boarding_counseling_assessment_response(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000014','santri',
  (SELECT id FROM public.boarding_counseling_assessment_assignments WHERE tenant_id='e2700000-0000-4000-8000-000000000001' LIMIT 1),
  'v1:'||repeat('ab',29),repeat('1',64),'e2700000-0000-4000-8000-000000000421',true)->>'alreadyApplied'),'false','student consent allows encrypted answers to be submitted');
SELECT is((public.submit_boarding_counseling_assessment_response(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000014','santri',
  (SELECT id FROM public.boarding_counseling_assessment_assignments WHERE tenant_id='e2700000-0000-4000-8000-000000000001' LIMIT 1),
  'v1:'||repeat('ab',29),repeat('1',64),'e2700000-0000-4000-8000-000000000421',true)->>'alreadyApplied'),'true','an identical submit retry returns the original response');
SELECT throws_ok($$SELECT public.submit_boarding_counseling_assessment_response(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000014','santri',
  (SELECT id FROM public.boarding_counseling_assessment_assignments WHERE tenant_id='e2700000-0000-4000-8000-000000000001' LIMIT 1),
  'v1:'||repeat('ab',29),repeat('1',64),'e2700000-0000-4000-8000-000000000422',false)$$,'22023',NULL,'missing student consent prevents submission');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_assessment_responses(
  'e2700000-0000-4000-8000-000000000001','e2700000-0000-4000-8000-000000000012','ustadz',(SELECT id FROM assessment_form_id))),1,'the assigned counselor can read encrypted responses through a scoped RPC');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_assessment_events
  WHERE tenant_id='e2700000-0000-4000-8000-000000000001' AND form_id=(SELECT id FROM assessment_form_id) AND event_type='report_read'),1,'a report read produces one metadata-only audit event');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.boarding_counseling_assessment_events
  WHERE tenant_id='e2700000-0000-4000-8000-000000000001'
    AND event_type='report_read' AND (to_jsonb(boarding_counseling_assessment_events) ?| ARRAY['answers_ciphertext','payload_fingerprint','student_id'])), 'assessment audit metadata does not contain answers, fingerprints, or student identity');

SELECT * FROM finish();
ROLLBACK;
