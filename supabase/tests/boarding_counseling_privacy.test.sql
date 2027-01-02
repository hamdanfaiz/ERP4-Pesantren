-- Tenant isolation, assigned-counselor scope, encryption boundary and idempotency.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO public.tenants (id, slug, name, status) VALUES
  ('e9100000-0000-4000-8000-000000000001','counseling-test-a','Counseling Test A','active'),
  ('e9100000-0000-4000-8000-000000000002','counseling-test-b','Counseling Test B','active');

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('e9100000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-admin-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-ustadz@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-unassigned@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-admin-b@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000015','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-ustadz-peer@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000016','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-super-admin-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000017','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-admin-no-note-permission@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000018','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-student@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000019','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-guardian@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9100000-0000-4000-8000-000000000020','00000000-0000-0000-0000-000000000000','authenticated','authenticated','counseling-unselected-guardian@test.invalid','',now(),'{}','{}',now(),now());

INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions) VALUES
  ('e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000001','counseling-admin-a@test.invalid','Admin A','admin','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000001','counseling-ustadz@test.invalid','Ustadz A','ustadz','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000013','e9100000-0000-4000-8000-000000000001','counseling-unassigned@test.invalid','Ustadz Tanpa Penugasan','ustadz','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000014','e9100000-0000-4000-8000-000000000002','counseling-admin-b@test.invalid','Admin B','admin','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000015','e9100000-0000-4000-8000-000000000001','counseling-ustadz-peer@test.invalid','Ustadz Peer','ustadz','active','{"boarding":true}'),
  ('e9100000-0000-4000-8000-000000000016','e9100000-0000-4000-8000-000000000001','counseling-super-admin-a@test.invalid','SuperAdmin A','super_admin','active','{"boarding":true,"boarding.tab.counseling":true,"boarding.field.counseling-student-identifiers":true,"boarding.field.counseling-notes":true}'),
  ('e9100000-0000-4000-8000-000000000017','e9100000-0000-4000-8000-000000000001','counseling-admin-no-note-permission@test.invalid','Admin Tanpa Izin Catatan','admin','active','{"boarding":true,"boarding.tab.counseling":true,"boarding.field.counseling-student-identifiers":true}'),
  ('e9100000-0000-4000-8000-000000000018','e9100000-0000-4000-8000-000000000001','counseling-student@test.invalid','Santri Uji','santri','active','{"boarding":true,"boarding.tab.counseling-consent":true,"boarding.action.respond-counseling-consent":true,"boarding.action.read-counseling-summary":true}'),
  ('e9100000-0000-4000-8000-000000000019','e9100000-0000-4000-8000-000000000001','counseling-guardian@test.invalid','Wali Uji','wali_santri','active','{"boarding":true,"boarding.tab.counseling-consent":true,"boarding.action.respond-counseling-consent":true,"boarding.action.read-counseling-summary":true}'),
  ('e9100000-0000-4000-8000-000000000020','e9100000-0000-4000-8000-000000000001','counseling-unselected-guardian@test.invalid','Wali Tidak Dipilih','wali_santri','active','{"boarding":true,"boarding.tab.counseling-consent":true,"boarding.action.respond-counseling-consent":true,"boarding.action.read-counseling-summary":true}');
UPDATE public.profiles SET linked_santri_id='e9100000-0000-4000-8000-000000000301'
WHERE user_id='e9100000-0000-4000-8000-000000000018';
UPDATE public.profiles
SET module_permissions = module_permissions || '{"boarding.tab.counseling":true,"boarding.action.record-counseling":true,"boarding.field.counseling-student-identifiers":true,"boarding.field.counseling-notes":true}'::JSONB
WHERE user_id IN ('e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000013','e9100000-0000-4000-8000-000000000014','e9100000-0000-4000-8000-000000000015');
UPDATE public.profiles
SET module_permissions = module_permissions || '{"boarding.action.manage-counseling-assignees":true}'::JSONB
WHERE user_id IN ('e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000013','e9100000-0000-4000-8000-000000000015');
UPDATE public.profiles
SET module_permissions = module_permissions || '{"boarding.action.publish-counseling-summary":true}'::JSONB
WHERE user_id IN ('e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000013','e9100000-0000-4000-8000-000000000015');
UPDATE public.profiles
SET module_permissions = module_permissions || '{"boarding.action.correct-counseling":true,"boarding.action.review-counseling-access":true}'::JSONB
WHERE user_id IN ('e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000016');
UPDATE public.profiles
SET module_permissions = module_permissions || '{"boarding.action.correct-counseling":true}'::JSONB
WHERE user_id IN ('e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000015');
\ir test_support/seed_tenant_reference_catalogs.psql

INSERT INTO public.organization_units (id, tenant_id, code, name, unit_type, status, created_by_user_id, updated_by_user_id)
VALUES ('e9100000-0000-4000-8000-000000000101','e9100000-0000-4000-8000-000000000001','COUNSEL-U','Unit Konseling','pesantren','active','e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000011');
UPDATE public.profiles SET organization_unit_id='e9100000-0000-4000-8000-000000000101'
WHERE user_id IN ('e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000013');
UPDATE public.profiles SET organization_unit_id='e9100000-0000-4000-8000-000000000101'
WHERE user_id='e9100000-0000-4000-8000-000000000015';

INSERT INTO public.master_data_records (tenant_id, category, id, name, organization_unit_id)
VALUES ('e9100000-0000-4000-8000-000000000001','Gedung','COUNSEL-G','Gedung Konseling','e9100000-0000-4000-8000-000000000101');
INSERT INTO public.master_data_records (tenant_id, category, id, name, parent_id, capacity, organization_unit_id)
VALUES ('e9100000-0000-4000-8000-000000000001','Kamar','COUNSEL-R','Ruang Konseling','COUNSEL-G',2,'e9100000-0000-4000-8000-000000000101');
INSERT INTO public.master_data_records (tenant_id, category, id, name, grade, organization_unit_id)
VALUES
  ('e9100000-0000-4000-8000-000000000001','Kelas','COUNSEL-C-A','Kelas Konseling A','VII','e9100000-0000-4000-8000-000000000101'),
  ('e9100000-0000-4000-8000-000000000002','Kelas','COUNSEL-C-B','Kelas Konseling B','VII',NULL);

INSERT INTO public.candidates (id, tenant_id, registration_id, name, nik_ciphertext, nik_fingerprint, grade) VALUES
  ('e9100000-0000-4000-8000-000000000201','e9100000-0000-4000-8000-000000000001','COUNSEL-A-001','Santri Tenant A',decode(repeat('ab',44),'hex'),decode(repeat('cd',32),'hex'),'VII'),
  ('e9100000-0000-4000-8000-000000000202','e9100000-0000-4000-8000-000000000002','COUNSEL-B-001','Santri Tenant B',decode(repeat('ac',44),'hex'),decode(repeat('ce',32),'hex'),'VII');
INSERT INTO public.students (id, tenant_id, source_candidate_id, nis, name, gender, grade, class_id,
  nik_ciphertext, nik_fingerprint, room_id, building_id, organization_unit_id, status) VALUES
  ('e9100000-0000-4000-8000-000000000301','e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000201','9910000001','Santri Tenant A','L','VII','COUNSEL-C-A',decode(repeat('34',44),'hex'),decode(repeat('56',32),'hex'),'COUNSEL-R','COUNSEL-G','e9100000-0000-4000-8000-000000000101','Active'),
  ('e9100000-0000-4000-8000-000000000302','e9100000-0000-4000-8000-000000000002','e9100000-0000-4000-8000-000000000202','9910000002','Santri Tenant B','L','VII','COUNSEL-C-B',decode(repeat('35',44),'hex'),decode(repeat('57',32),'hex'),NULL,NULL,NULL,'Active');

INSERT INTO public.guardians (id, tenant_id, source_candidate_id, name, phone, status)
VALUES ('e9100000-0000-4000-8000-000000000401','e9100000-0000-4000-8000-000000000001',
  'e9100000-0000-4000-8000-000000000201','Wali Uji','+620000000401','Active');
INSERT INTO public.guardian_students (tenant_id, guardian_id, student_id)
VALUES ('e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000401','e9100000-0000-4000-8000-000000000301');
INSERT INTO public.guardian_user_accounts (tenant_id, guardian_id, user_id)
VALUES ('e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000401','e9100000-0000-4000-8000-000000000019');

INSERT INTO public.boarding_staff_assignments (tenant_id, user_id, room_id, created_by_user_id)
VALUES
  ('e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','COUNSEL-R','e9100000-0000-4000-8000-000000000011'),
  ('e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000015','COUNSEL-R','e9100000-0000-4000-8000-000000000011');

SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_sessions','SELECT'), 'anon cannot read confidential sessions directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_sessions','SELECT'), 'authenticated cannot read confidential sessions directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_events','SELECT'), 'authenticated cannot read counseling audit metadata directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_consent_requests','SELECT'), 'authenticated cannot read consent metadata outside the trusted RPC');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_consent_events','SELECT'), 'authenticated cannot read append-only consent decisions directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_consent_events','UPDATE'), 'trusted role cannot rewrite a consent decision');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_consent_events','DELETE'), 'trusted role cannot delete consent history');
SELECT ok(NOT has_column_privilege('service_role','public.boarding_counseling_consent_requests','scheduled_at','UPDATE'), 'trusted role cannot move the scheduled start after consent is requested');
SELECT ok(has_column_privilege('service_role','public.boarding_counseling_consent_requests','student_decision','UPDATE'), 'trusted consent RPC can update the Santri decision state');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_session_corrections','SELECT'), 'browser role cannot read encrypted corrections directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_monthly_access_reviews','SELECT'), 'browser role cannot read monthly access reviews directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_session_corrections','UPDATE'), 'correction entries cannot be rewritten in place');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_session_corrections','DELETE'), 'correction entries cannot be deleted');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_monthly_access_reviews','UPDATE'), 'monthly access review entries cannot be rewritten');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_monthly_access_reviews','DELETE'), 'monthly access review entries cannot be deleted');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_session_corrections'::regclass), 'encrypted corrections force RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_monthly_access_reviews'::regclass), 'monthly access review snapshots force RLS');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_consent_request(uuid,uuid,uuid,date,timestamp with time zone,text,date,uuid,text,uuid,text,uuid[],text)','EXECUTE'), 'browser role cannot create a consent request directly');
SELECT ok(NOT has_function_privilege('authenticated','public.respond_boarding_counseling_consent_request(uuid,uuid,uuid,text,text,text,uuid)','EXECUTE'), 'browser role cannot forge a consent decision directly');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_consent_request(uuid,uuid,uuid,date,timestamp with time zone,text,date,uuid,text,uuid,text,uuid[],text)','EXECUTE'), 'trusted backend can create a consent request after route authorization');
SELECT ok(has_function_privilege('service_role','public.respond_boarding_counseling_consent_request(uuid,uuid,uuid,text,text,text,uuid)','EXECUTE'), 'trusted backend can record an authorized consent decision');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_sessions','UPDATE'), 'counseling sessions cannot be rewritten in place');
SELECT ok(has_column_privilege('service_role','public.boarding_counseling_sessions','print_enabled','UPDATE'), 'trusted RPC can update the explicit print choice');
SELECT ok(has_column_privilege('service_role','public.boarding_counseling_sessions','export_enabled','UPDATE'), 'trusted RPC can update the explicit export choice');
SELECT ok(NOT has_column_privilege('service_role','public.boarding_counseling_sessions','note_ciphertext','UPDATE'), 'output policy cannot rewrite the confidential note');
SELECT ok(has_column_privilege('service_role','public.boarding_counseling_sessions','case_visibility','UPDATE'), 'trusted RPC can update only the case visibility column');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_sessions','DELETE'), 'counseling sessions cannot be deleted before a retention policy exists');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_sessions'::regclass), 'counseling session table forces RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_events'::regclass), 'counseling audit table forces RLS');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.boarding_counseling_case_counselors'::regclass), 'explicit counselor assignment table forces RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_case_counselors','SELECT'), 'browser role cannot read explicit counselor assignments directly');
SELECT ok(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
  AND table_name='boarding_counseling_sessions' AND column_name='case_visibility'
  AND column_default LIKE '%restricted%'), 'new sessions default to the restricted visibility scope');
SELECT ok(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
  AND table_name='boarding_counseling_events' AND column_name IN ('note','note_ciphertext','payload','payload_fingerprint')),
  'counseling audit metadata schema has no note content or fingerprint column');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_sessions(uuid,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the session RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_sessions(uuid,uuid,text)','EXECUTE'), 'browser role cannot call session RPC directly');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_students(uuid,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the student list RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_students(uuid,uuid,text)','EXECUTE'), 'browser role cannot invoke the student list RPC');
SELECT ok(NOT has_function_privilege('anon','public.create_boarding_counseling_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid)','EXECUTE'), 'anonymous caller cannot invoke the create RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid)','EXECUTE'), 'browser role cannot invoke the create RPC');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_sessions_with_scope(uuid,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the scoped session list RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_sessions_with_scope(uuid,uuid,text)','EXECUTE'), 'browser role cannot call the scoped session list RPC directly');
SELECT ok(NOT has_function_privilege('anon','public.create_boarding_counseling_session_with_scope(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text)','EXECUTE'), 'anonymous caller cannot invoke the scoped create RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.create_boarding_counseling_session_with_scope(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text)','EXECUTE'), 'browser role cannot invoke the scoped create RPC directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_students(uuid,uuid,text)','EXECUTE'), 'trusted backend can call the scoped student list RPC');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_sessions(uuid,uuid,text)','EXECUTE'), 'trusted backend can call the scoped session RPC');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid)','EXECUTE'), 'trusted backend can call the scoped create RPC');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_sessions_with_scope(uuid,uuid,text)','EXECUTE'), 'trusted backend can call the case-scoped session list RPC');
SELECT ok(has_function_privilege('service_role','public.create_boarding_counseling_session_with_scope(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text)','EXECUTE'), 'trusted backend can call the case-scoped create RPC');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_counselor_candidates(uuid,uuid,uuid,text,uuid)','EXECUTE'), 'browser role cannot list counseling case candidates directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_counselor_candidates(uuid,uuid,uuid,text,uuid)','EXECUTE'), 'trusted backend can list explicitly assignable counselors');
SELECT ok(NOT has_function_privilege('authenticated','public.set_boarding_counseling_case_counselors(uuid,uuid,uuid,text,uuid[],uuid)','EXECUTE'), 'browser role cannot change case counselor access directly');
SELECT ok(has_function_privilege('service_role','public.set_boarding_counseling_case_counselors(uuid,uuid,uuid,text,uuid[],uuid)','EXECUTE'), 'trusted backend can change case counselor access');
SELECT ok(NOT has_function_privilege('anon','public.list_boarding_counseling_case_output_policy(uuid,uuid,text)','EXECUTE'), 'anonymous caller cannot read case output choices');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_case_output_policy(uuid,uuid,text)','EXECUTE'), 'browser role cannot call the case output-choice RPC directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_case_output_policy(uuid,uuid,text)','EXECUTE'), 'trusted backend can read scoped case output choices');
SELECT ok(NOT has_function_privilege('anon','public.set_boarding_counseling_case_output_policy(uuid,uuid,uuid,text,boolean,boolean,uuid)','EXECUTE'), 'anonymous caller cannot change case output choices');
SELECT ok(NOT has_function_privilege('authenticated','public.set_boarding_counseling_case_output_policy(uuid,uuid,uuid,text,boolean,boolean,uuid)','EXECUTE'), 'browser role cannot change case output choices directly');
SELECT ok(has_function_privilege('service_role','public.set_boarding_counseling_case_output_policy(uuid,uuid,uuid,text,boolean,boolean,uuid)','EXECUTE'), 'trusted backend can change scoped case output choices');
SELECT ok(NOT has_function_privilege('anon','public.audit_boarding_counseling_output_request(uuid,uuid,uuid,text,text,uuid)','EXECUTE'), 'anonymous caller cannot request counseling outputs');
SELECT ok(NOT has_function_privilege('authenticated','public.audit_boarding_counseling_output_request(uuid,uuid,uuid,text,text,uuid)','EXECUTE'), 'browser role cannot invoke output audit RPC directly');
SELECT ok(has_function_privilege('service_role','public.audit_boarding_counseling_output_request(uuid,uuid,uuid,text,text,uuid)','EXECUTE'), 'trusted backend can audit authorized counseling output requests');
SELECT ok(NOT has_function_privilege('authenticated','public.record_boarding_counseling_session_correction(uuid,uuid,uuid,text,text,text,uuid)','EXECUTE'), 'browser cannot append a counseling correction directly');
SELECT ok(has_function_privilege('service_role','public.record_boarding_counseling_session_correction(uuid,uuid,uuid,text,text,text,uuid)','EXECUTE'), 'trusted backend can append an authorized encrypted correction');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_session_corrections(uuid,uuid,uuid,text)','EXECUTE'), 'browser cannot read counseling corrections directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_session_corrections(uuid,uuid,uuid,text)','EXECUTE'), 'trusted backend can read case-scoped counseling corrections');
SELECT ok(NOT has_function_privilege('authenticated','public.record_boarding_counseling_monthly_access_review(uuid,date,uuid,text)','EXECUTE'), 'browser cannot record a monthly review directly');
SELECT ok(has_function_privilege('service_role','public.record_boarding_counseling_monthly_access_review(uuid,date,uuid,text)','EXECUTE'), 'trusted backend can record an authorized monthly review');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_access_events(uuid,date,uuid,text,integer,integer)','EXECUTE'), 'browser cannot list tenant counseling audit events directly');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_access_events(uuid,date,uuid,text,integer,integer)','EXECUTE'), 'trusted backend can list metadata-only monthly audit pages');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_case_summary_events','SELECT'), 'browser role cannot read encrypted summary event rows directly');
SELECT ok(NOT has_function_privilege('authenticated','public.list_boarding_counseling_shared_summaries(uuid,uuid,text)','EXECUTE'), 'browser role cannot invoke the shared-summary RPC directly');
SELECT ok(has_function_privilege('service_role','public.set_boarding_counseling_case_summary(uuid,uuid,uuid,text,text,text,text,boolean,uuid)','EXECUTE'), 'trusted backend can publish or revoke selected encrypted summaries');
SELECT ok(has_function_privilege('service_role','public.list_boarding_counseling_shared_summaries(uuid,uuid,text)','EXECUTE'), 'trusted backend can list only recipient-authorized summaries');

SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_students(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  1,'Admin receives active students from its own tenant only');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_students(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  1,'Ustadz with record permission receives active students from the current tenant');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_students(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')),
  1,'Ustadz with counseling record permission can select a tenant student without a room assignment');

SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_guardian_candidates(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000011','admin')
  WHERE guardian_user_id='e9100000-0000-4000-8000-000000000019'),1,
  'only an active Wali linked to the selected Santri is offered for case consent');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_guardian_candidates(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000013','ustadz')
  WHERE guardian_user_id='e9100000-0000-4000-8000-000000000019'),1,
  'an authorized Ustadz can request consent without a room assignment');

CREATE TEMP TABLE counseling_consent_created AS
SELECT public.create_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 1,
  ((CURRENT_DATE + 1)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','wellbeing',NULL,
  'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401','restricted',ARRAY[]::UUID[],'v2') AS result;
SELECT is((SELECT result->>'status' FROM counseling_consent_created),'pending',
  'a consent request begins pending and stores no session note');
SELECT throws_ok($$SELECT public.create_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 2,
  ((CURRENT_DATE + 2)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','wellbeing',NULL,
  'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000408','restricted',ARRAY[]::UUID[],'v1')$$,
  '42501','Permintaan persetujuan konseling tidak valid atau tidak diizinkan',
  'a request with an older disclosure version is rejected');
SELECT is((SELECT consent_text_version FROM public.list_boarding_counseling_consent_requests(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000018','santri')
  WHERE session_client_request_id='e9100000-0000-4000-8000-000000000401'),'v2',
  'the Santri can verify the version of the informed consent text');
SELECT throws_ok($$SELECT public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_consent_created),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v1',
  'e9100000-0000-4000-8000-000000000599')$$,
  'PT409','Versi teks persetujuan sudah berubah; muat ulang permintaan',
  'stale consent text versions return a non-retryable HTTP conflict');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_sessions
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'),0,
  'creating a consent request does not create a counseling session');
SELECT is((SELECT (request.scheduled_at AT TIME ZONE 'Asia/Jakarta')::DATE
  FROM public.boarding_counseling_consent_requests request
  WHERE request.session_client_request_id='e9100000-0000-4000-8000-000000000401'),CURRENT_DATE + 1,
  'scheduled start is stored as an instant on the tenant-local requested date');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_consent_requests(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000018','santri')),
  1,'linked Santri can see its own pending consent request without note access');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_consent_requests(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000019','wali_santri')),
  1,'the explicitly selected Wali can see its own pending consent request');
SELECT is((SELECT assigned_counselor_names FROM public.list_boarding_counseling_consent_requests(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000018','santri')
  WHERE session_client_request_id='e9100000-0000-4000-8000-000000000401'),ARRAY[]::TEXT[],
  'restricted consent clearly has no additional assigned counselor');
SELECT throws_ok($$SELECT public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_consent_created),
  'e9100000-0000-4000-8000-000000000020','wali_santri','approved','v2',
  'e9100000-0000-4000-8000-000000000503')$$,
  '42501','Permintaan bukan milik Wali yang dipilih untuk kasus ini',
  'a different Wali cannot approve a request merely because they have the Wali role');
SET CONSTRAINTS boarding_counseling_sessions_require_pre_session_consent IMMEDIATE;
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 1,'wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401')$$,
  '42501','Persetujuan Santri dan Wali harus aktif sebelum waktu sesi yang dijadwalkan',
  'session insert is rejected before both Santri and selected Wali consent');
SET CONSTRAINTS boarding_counseling_sessions_require_pre_session_consent DEFERRED;
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_consent_created),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2',
  'e9100000-0000-4000-8000-000000000501')->>'status','pending',
  'Santri approval alone does not make a consent request ready');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_consent_created),
  'e9100000-0000-4000-8000-000000000018','santri','withdrawn','v2',
  'e9100000-0000-4000-8000-000000000504')->>'status','pending',
  'Santri can withdraw while the selected Wali is still pending');
SET CONSTRAINTS boarding_counseling_sessions_require_pre_session_consent IMMEDIATE;
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 1,'wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401')$$,
  '42501','Persetujuan Santri dan Wali harus aktif sebelum waktu sesi yang dijadwalkan',
  'a withdrawn approval cannot authorize a counseling session');
SET CONSTRAINTS boarding_counseling_sessions_require_pre_session_consent DEFERRED;
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_consent_created),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2',
  'e9100000-0000-4000-8000-000000000505')->>'status','pending',
  'Santri can approve again before the selected Wali responds');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_consent_created),
  'e9100000-0000-4000-8000-000000000019','wali_santri','approved','v2',
  'e9100000-0000-4000-8000-000000000502')->>'status','approved',
  'both explicit approvals make the request ready for note recording');
SELECT ok((SELECT count(*)=2 AND bool_and(latest.decision='approved' AND latest.created_at < request.scheduled_at)
  FROM public.boarding_counseling_consent_requests request
  JOIN LATERAL (
    SELECT DISTINCT ON (event.party) event.party, event.decision, event.created_at
    FROM public.boarding_counseling_consent_events event
    WHERE event.tenant_id=request.tenant_id AND event.request_id=request.id
    ORDER BY event.party, event.created_at DESC, event.id DESC
  ) latest ON TRUE
  WHERE request.session_client_request_id='e9100000-0000-4000-8000-000000000401'),
  'both approval events are timestamped before the scheduled start');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_consent_created),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2',
  'e9100000-0000-4000-8000-000000000501')->>'alreadyApplied','true',
  'retrying the same consent decision is idempotent');

CREATE TEMP TABLE counseling_additional_consent_requests (request_key UUID PRIMARY KEY, request_id UUID NOT NULL);
INSERT INTO counseling_additional_consent_requests VALUES
  ('e9100000-0000-4000-8000-000000000405',
   (public.create_boarding_counseling_consent_request(
     'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
     'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 1,
     ((CURRENT_DATE + 1)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','adaptation',NULL,
     'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000405',
     'restricted',ARRAY[]::UUID[],'v2')->>'requestId')::UUID),
  ('e9100000-0000-4000-8000-000000000406',
   (public.create_boarding_counseling_consent_request(
     'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
     'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 1,
     ((CURRENT_DATE + 1)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','social',NULL,
     'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000406',
     'assigned_counselors',ARRAY['e9100000-0000-4000-8000-000000000013'::UUID],'v2')->>'requestId')::UUID),
  ('e9100000-0000-4000-8000-000000000404',
   (public.create_boarding_counseling_consent_request(
     'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
     'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 1,
     ((CURRENT_DATE + 1)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','wellbeing',NULL,
     'e9100000-0000-4000-8000-000000000013','ustadz','e9100000-0000-4000-8000-000000000404',
     'restricted',ARRAY[]::UUID[],'v2')->>'requestId')::UUID);
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT request_id FROM counseling_additional_consent_requests WHERE request_key='e9100000-0000-4000-8000-000000000405'),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2','e9100000-0000-4000-8000-000000000508')->>'status','pending',
  'Santri consent is recorded for the restricted case');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT request_id FROM counseling_additional_consent_requests WHERE request_key='e9100000-0000-4000-8000-000000000405'),
  'e9100000-0000-4000-8000-000000000019','wali_santri','approved','v2','e9100000-0000-4000-8000-000000000509')->>'status','approved',
  'selected Wali consent is recorded for the restricted case');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT request_id FROM counseling_additional_consent_requests WHERE request_key='e9100000-0000-4000-8000-000000000406'),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2','e9100000-0000-4000-8000-000000000510')->>'status','pending',
  'Santri consent is recorded for the shared case');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT request_id FROM counseling_additional_consent_requests WHERE request_key='e9100000-0000-4000-8000-000000000406'),
  'e9100000-0000-4000-8000-000000000019','wali_santri','approved','v2','e9100000-0000-4000-8000-000000000511')->>'status','approved',
  'selected Wali consent is recorded for the shared case');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT request_id FROM counseling_additional_consent_requests WHERE request_key='e9100000-0000-4000-8000-000000000404'),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2','e9100000-0000-4000-8000-000000000512')->>'status','pending',
  'Santri consent is recorded for the no-room-assignment case');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT request_id FROM counseling_additional_consent_requests WHERE request_key='e9100000-0000-4000-8000-000000000404'),
  'e9100000-0000-4000-8000-000000000019','wali_santri','approved','v2','e9100000-0000-4000-8000-000000000513')->>'status','approved',
  'selected Wali consent is recorded for the no-room-assignment case');
SELECT is((SELECT assigned_counselor_names FROM public.list_boarding_counseling_consent_requests(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000018','santri')
  WHERE session_client_request_id='e9100000-0000-4000-8000-000000000406'),
  ARRAY['Ustadz Tanpa Penugasan']::TEXT[],
  'informed consent names each explicitly selected counselor in the same tenant');

INSERT INTO public.boarding_counseling_consent_requests (
  tenant_id,student_id,requester_user_id,selected_guardian_user_id,session_on,scheduled_at,topic_code,
  case_visibility,assigned_counselor_user_ids,session_client_request_id,consent_text_version
) VALUES (
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000019',
  CURRENT_DATE,clock_timestamp()-INTERVAL '1 minute','wellbeing','restricted',ARRAY[]::UUID[],
  'e9100000-0000-4000-8000-000000000407','v2');
SELECT throws_ok($$SELECT public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',
  (SELECT id FROM public.boarding_counseling_consent_requests WHERE session_client_request_id='e9100000-0000-4000-8000-000000000407'),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2',
  'e9100000-0000-4000-8000-000000000506')$$,
  '42501','Permintaan persetujuan tidak dapat diubah setelah waktu mulai yang dijadwalkan',
  'an approval arriving after the scheduled start is rejected');
SELECT throws_ok($$SELECT public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',
  (SELECT id FROM public.boarding_counseling_consent_requests WHERE session_client_request_id='e9100000-0000-4000-8000-000000000407'),
  'e9100000-0000-4000-8000-000000000018','santri','declined','v2',
  'e9100000-0000-4000-8000-000000000507')$$,
  '42501','Permintaan persetujuan tidak dapat diubah setelah waktu mulai yang dijadwalkan',
  'a new decline or withdrawal decision cannot mutate an expired request');

SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24','wellbeing',
  'v1:' || repeat('ab',5029),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000402')$$,
  '22023','Data sesi konseling tidak valid','rejects ciphertext beyond the 5000-byte note cap');

CREATE TEMP TABLE counseling_created AS
SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 1,'wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401') AS result;
SELECT is((SELECT result->>'success' FROM counseling_created),'true','active tenant Admin can record an encrypted session');
SELECT is((SELECT result->>'alreadyApplied' FROM counseling_created),'false','first counseling request is not a replay');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_sessions WHERE tenant_id='e9100000-0000-4000-8000-000000000001'),1,'one encrypted session is created');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events WHERE tenant_id='e9100000-0000-4000-8000-000000000001'),1,'session creation appends one metadata-only audit event');
SELECT ok((SELECT note_ciphertext LIKE 'v1:%' AND note_ciphertext <> 'Konseling rahasia' FROM public.boarding_counseling_sessions WHERE tenant_id='e9100000-0000-4000-8000-000000000001'), 'database stores only an opaque encrypted payload');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  1,'tenant Admin can read its own session through the trusted RPC');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001' AND event_type='session_read'),
  1,'reading a session appends access metadata without note contents');
SELECT throws_ok($$SELECT public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','ustadz')$$,
  '42501','Akun tidak dapat membaca catatan konseling pada tenant ini','caller cannot claim a different role');
SELECT is(public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 1,'wellbeing',
  'v1:' || repeat('ef',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401')->>'alreadyApplied','true','same idempotency key returns the original session without duplicate events');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events WHERE tenant_id='e9100000-0000-4000-8000-000000000001'),2,'idempotent create retry does not duplicate audit metadata');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  0,'assigned Ustadz cannot read a different counselor’s note');
SELECT is(public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 1,'adaptation',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000012','ustadz',
  'e9100000-0000-4000-8000-000000000405')->>'success','true','Ustadz with record permission can record a tenant student case');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  1,'Ustadz can read their own note for an assigned student');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000015','ustadz')),
  0,'another Ustadz in the same room cannot read the first counselor’s note without explicit case assignment');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  2,'tenant Admin can review both sessions within the tenant');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  2,'tenant Admin can read both restricted sessions through the case-scoped RPC');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-26','social',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000406','assigned_counselors')$$,
  '42501','Cakupan bersama harus memakai daftar konselor per kasus','legacy scoped create cannot widen access without explicit assignees');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_counselor_candidates(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000012','ustadz',NULL)
  WHERE counselor_user_id='e9100000-0000-4000-8000-000000000015'),1,
  'a Ustadz with explicit counseling permissions is available for per-case selection');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_counselor_candidates(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000013','ustadz',NULL)
  WHERE counselor_user_id='e9100000-0000-4000-8000-000000000015'),1,
  'Ustadz without a room assignment can explicitly select a counselor for the tenant case');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_counselor_candidates(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000302',
  'e9100000-0000-4000-8000-000000000012','ustadz',NULL)$$,
  'P0002','Santri tidak ditemukan pada tenant ini','candidate lookup cannot enumerate counselors for a foreign-tenant student');
CREATE TEMP TABLE counseling_shared_created AS
SELECT public.create_boarding_counseling_session_with_selected_counselors(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 1,'social',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000012','ustadz',
  'e9100000-0000-4000-8000-000000000406','assigned_counselors',
  ARRAY['e9100000-0000-4000-8000-000000000013'::UUID]) AS result;
SET CONSTRAINTS boarding_counseling_sessions_require_pre_session_consent IMMEDIATE;
SELECT is((SELECT result->>'success' FROM counseling_shared_created),'true','assigned Ustadz can create a case with an explicitly selected counselor');
SELECT is((SELECT result->>'alreadyApplied' FROM counseling_shared_created),'false','first shared case request is not a replay');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')),
  1,'explicitly selected counselor can read the shared case without a room assignment');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000015','ustadz')),
  0,'an unselected Ustadz cannot read the case');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  3,'tenant Admin can read both visibility scopes inside the tenant');
SELECT is(public.set_boarding_counseling_case_summary(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz',
  'v1:' || repeat('aa',30),'v1:' || repeat('bb',30),repeat('cc',32),false,
  'e9100000-0000-4000-8000-000000000700')->>'success','true',
  'assigned counselor can publish separate encrypted summaries for both selected audiences');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_case_summaries(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)
    AND student_summary_ciphertext='v1:' || repeat('aa',30)
    AND guardian_summary_ciphertext='v1:' || repeat('bb',30)),1,
  'assigned counselor can read the current audience-specific publication');
SELECT is((SELECT summary_ciphertext FROM public.list_boarding_counseling_shared_summaries(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000018','santri')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'v1:' || repeat('aa',30),'linked Santri receives only the summary authored for the Santri');
SELECT is((SELECT summary_ciphertext FROM public.list_boarding_counseling_shared_summaries(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000019','wali_santri')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'v1:' || repeat('bb',30),'only the explicitly selected Wali receives the Wali summary');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_shared_summaries(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000020','wali_santri')),
  0,'a different Wali cannot read a summary even if they have the recipient role');
SELECT ok(position('note_ciphertext' in pg_get_function_result(
  'public.list_boarding_counseling_shared_summaries(uuid,uuid,text)'::REGPROCEDURE)) = 0,
  'the Santri/Wali projection contains no raw-note column');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)
    AND event_type='counseling_summary_read'),2,
  'Santri and selected Wali summary reads are audited without the summary body');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND event_type IN ('counseling_summary_published','counseling_summary_read')
    AND (event_metadata::TEXT LIKE '%' || ('v1:' || repeat('aa',30)) || '%'
      OR event_metadata::TEXT LIKE '%' || ('v1:' || repeat('bb',30)) || '%')),
  'summary content and ciphertext never enter the counseling audit metadata');
SELECT throws_ok($$SELECT public.set_boarding_counseling_case_summary(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000015','ustadz',
  'v1:' || repeat('cc',30),NULL,repeat('ce',32),false,'e9100000-0000-4000-8000-000000000701')$$,
  '42501','Kasus tidak ditemukan untuk konselor yang ditugaskan',
  'a same-tenant Ustadz without explicit case assignment cannot publish a summary');
SELECT is(public.set_boarding_counseling_case_summary(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz',
  'v1:' || repeat('ab',30),'v1:' || repeat('bc',30),repeat('cc',32),false,
  'e9100000-0000-4000-8000-000000000700')->>'alreadyApplied','true',
  'retrying the same summary publication is idempotent');
SELECT throws_ok($$UPDATE public.boarding_counseling_case_summary_events
  SET student_summary_ciphertext='v1:' || repeat('dd',30)
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND client_request_id='e9100000-0000-4000-8000-000000000700'$$,
  '42501',NULL,
  'published counseling summaries cannot be overwritten');
SELECT is(public.set_boarding_counseling_case_summary(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz',NULL,NULL,repeat('dd',32),true,
  'e9100000-0000-4000-8000-000000000702')->>'success','true',
  'the assigned counselor can revoke a published summary through an append-only event');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_shared_summaries(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000018','santri')),
  0,'a revocation removes the published summary from the Santri portal');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_shared_summaries(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000019','wali_santri')),
  0,'a revocation removes the published summary from the selected Wali portal');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000016','super_admin')),
  3,'tenant SuperAdmin with detailed counseling permission can read cases in the active tenant');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000017','admin')$$,
  '42501','Izin rinci konseling tidak aktif untuk akun ini',
  'Admin role cannot bypass the detailed permission required to read raw counseling notes');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000002','e9100000-0000-4000-8000-000000000016','super_admin')$$,
  '42501','Akun tidak dapat membaca catatan konseling pada tenant ini',
  'SuperAdmin profile scoped to tenant A cannot read tenant B counseling notes');
SELECT is(public.set_boarding_counseling_case_counselors(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz',ARRAY[]::UUID[],
  'e9100000-0000-4000-8000-000000000407')->>'success','true','case author can revoke explicit counselor access');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')),
  0,'revoked counselor immediately loses access');
SELECT is((SELECT count(*)::integer FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001' AND event_type='counselor_revoked'
    AND subject_user_id='e9100000-0000-4000-8000-000000000013'),1,'counselor revocation is audited without note content');
SELECT is(public.set_boarding_counseling_case_counselors(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz',ARRAY['e9100000-0000-4000-8000-000000000013'::UUID],
  'e9100000-0000-4000-8000-000000000408')->>'success','true','case author can reassign a previously revoked counselor');
UPDATE public.profiles SET module_permissions = module_permissions || '{"boarding.field.counseling-notes":false}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000013';
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_sessions_with_scope(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')$$,
  '42501','Izin rinci konseling tidak aktif untuk akun ini',
  'explicit assignment does not bypass a current note permission denial');
UPDATE public.profiles SET module_permissions = module_permissions || '{"boarding.field.counseling-notes":true}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000013';
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24','social',
  'v1:' || repeat('ef',30),NULL,repeat('ef',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000401')$$,
  '23505','Kunci permintaan konseling telah digunakan untuk data berbeda','same request ID cannot change its confidential payload');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000302','2026-12-24','wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('de',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000402')$$,
  'P0002','Santri tidak ditemukan pada tenant ini','a foreign tenant student cannot receive a session');
SELECT throws_ok($$SELECT public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301','2026-12-24',NULL,
  'v1:' || repeat('ab',30),NULL,repeat('de',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000403')$$,
  '22023','Data sesi konseling tidak valid','null topic code is rejected');
SELECT is(public.create_boarding_counseling_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 1,'wellbeing',
  'v1:' || repeat('ab',30),NULL,repeat('de',32),'e9100000-0000-4000-8000-000000000013','ustadz',
  'e9100000-0000-4000-8000-000000000404')->>'success','true',
  'Ustadz with explicit counseling permission can record a tenant case without a room assignment');
SELECT is((SELECT count(*)::integer FROM public.list_boarding_counseling_sessions(
  'e9100000-0000-4000-8000-000000000002','e9100000-0000-4000-8000-000000000014','admin')),
  0,'another tenant cannot read counseling sessions');

SELECT is((SELECT print_enabled::TEXT || ':' || export_enabled::TEXT
  FROM public.list_boarding_counseling_case_output_policy(
    'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'false:false','case print and export choices default to disabled');
SELECT throws_ok($$SELECT public.set_boarding_counseling_case_output_policy(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000013','ustadz',true,true,'e9100000-0000-4000-8000-000000000409')$$,
  '42501','Izin mengelola keluaran kasus konseling tidak aktif',
  'selected counselor cannot change output choices without a separate detailed permission');
UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.action.manage-counseling-output":true,"boarding.action.print-counseling":true,"boarding.action.export-counseling":true}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000013';
SELECT throws_ok($$SELECT public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000013','ustadz','export','e9100000-0000-4000-8000-000000000413')$$,
  '42501','Keluaran ini tidak diaktifkan untuk kasus atau akses Anda telah dicabut',
  'a separate action grant cannot bypass the counselor-selected case output policy');
SELECT is(public.set_boarding_counseling_case_output_policy(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000013','ustadz',true,true,'e9100000-0000-4000-8000-000000000409')->>'alreadyApplied',
  'false','explicitly assigned counselor may enable case print/export with its separate permission');
SELECT is((SELECT print_enabled::TEXT || ':' || export_enabled::TEXT
  FROM public.list_boarding_counseling_case_output_policy(
    'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'true:true','output choices are visible only through the authorized case scope');
SELECT is(public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000013','ustadz','export','e9100000-0000-4000-8000-000000000410')->>'success',
  'true','an enabled export action is audited for the assigned counselor');
SELECT is(public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000013','ustadz','print','e9100000-0000-4000-8000-000000000411')->>'success',
  'true','an enabled print action is audited for the assigned counselor');
UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.action.print-counseling":true,"boarding.action.export-counseling":true}'::JSONB
WHERE user_id IN ('e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000016');
SELECT is((SELECT print_enabled::TEXT || ':' || export_enabled::TEXT
  FROM public.list_boarding_counseling_case_output_policy(
    'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'true:true','tenant Admin with detailed note permission can read the counselor-selected output choices');
SELECT is(public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin','print','e9100000-0000-4000-8000-000000000415')->>'success',
  'true','tenant Admin can request an enabled print with the separate action permission');
SELECT is(public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin','export','e9100000-0000-4000-8000-000000000416')->>'success',
  'true','tenant Admin can request an enabled export with the separate action permission');
SELECT is((SELECT print_enabled::TEXT || ':' || export_enabled::TEXT
  FROM public.list_boarding_counseling_case_output_policy(
    'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000016','super_admin')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'true:true','tenant SuperAdmin with detailed note permission can read the counselor-selected output choices');
SELECT is(public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000016','super_admin','print','e9100000-0000-4000-8000-000000000417')->>'success',
  'true','tenant SuperAdmin can request an enabled print with the separate action permission');
SELECT is(public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000016','super_admin','export','e9100000-0000-4000-8000-000000000418')->>'success',
  'true','tenant SuperAdmin can request an enabled export with the separate action permission');
UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.action.print-counseling":true,"boarding.action.export-counseling":true}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000017';
SELECT throws_ok($$SELECT public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000017','admin','print','e9100000-0000-4000-8000-000000000419')$$,
  '42501','Izin rinci konseling tidak aktif untuk akun ini',
  'Admin output permission cannot bypass a missing raw-note field permission');
SELECT throws_ok($$SELECT public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000014','admin','print','e9100000-0000-4000-8000-000000000420')$$,
  '42501','Akun tidak dapat meminta keluaran konseling',
  'Admin from another tenant cannot request output for this case');
SELECT throws_ok($$SELECT public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000002',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000013','ustadz','export','e9100000-0000-4000-8000-000000000412')$$,
  '42501','Akun tidak dapat meminta keluaran konseling',
  'a case output request cannot cross the tenant boundary');
UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.action.print-counseling":true,"boarding.action.export-counseling":true}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000015';
SELECT throws_ok($$SELECT public.audit_boarding_counseling_output_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000015','ustadz','export','e9100000-0000-4000-8000-000000000414')$$,
  '42501','Keluaran ini tidak diaktifkan untuk kasus atau akses Anda telah dicabut',
  'another Ustadz in the same room cannot use output without explicit case assignment');

UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.action.manage-counseling-attachments":true}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000012';
UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.action.read-counseling-attachments":true}'::JSONB
WHERE user_id IN ('e9100000-0000-4000-8000-000000000011','e9100000-0000-4000-8000-000000000013',
  'e9100000-0000-4000-8000-000000000014','e9100000-0000-4000-8000-000000000016',
  'e9100000-0000-4000-8000-000000000015');
UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.action.manage-counseling-attachments":true}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000015';
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
  WHERE oid='public.boarding_counseling_attachments'::regclass),
  'private counseling attachment metadata forces RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_attachments','SELECT'),
  'browser role cannot read counseling attachments directly');
SELECT ok(has_column_privilege('service_role','public.boarding_counseling_sessions','attachments_enabled','UPDATE'),
  'trusted counseling RPC can change only the per-case attachment switch');
SELECT ok((SELECT public IS FALSE FROM storage.buckets WHERE id='erp4-private-counseling-attachments'),
  'counseling attachment storage bucket is private');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.list_boarding_counseling_attachments(uuid,uuid,uuid,text)','EXECUTE'),
  'browser role cannot call the attachment list RPC directly');
SELECT ok(has_function_privilege('service_role',
  'public.list_boarding_counseling_attachments(uuid,uuid,uuid,text)','EXECUTE'),
  'trusted backend can call the scoped attachment list RPC');
SELECT is((SELECT attachments_enabled::TEXT FROM public.boarding_counseling_sessions
  WHERE id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'false','counseling attachments default to disabled');
SELECT throws_ok($$SELECT public.set_boarding_counseling_case_attachments_enabled(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin',true,'e9100000-0000-4000-8000-000000000430')$$,
  '22023','Pilihan lampiran kasus tidak valid','Admin cannot change the counselor-selected attachment policy');
SELECT throws_ok($$SELECT public.reserve_boarding_counseling_attachment_upload(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000432',
  'e9100000-0000-4000-8000-000000000432','application/pdf',100,133,repeat('aa',32))$$,
  '42501','Lampiran dinonaktifkan untuk kasus ini atau akses telah dicabut',
  'attachment upload is rejected before a counselor enables the per-case policy');
SELECT is(public.set_boarding_counseling_case_attachments_enabled(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz',true,'e9100000-0000-4000-8000-000000000430')->>'alreadyApplied',
  'false','case author can explicitly enable private attachments');
SELECT is((SELECT attachments_enabled::TEXT FROM public.list_boarding_counseling_case_attachment_policy(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  'true','tenant Admin with note and attachment-read permissions can inspect the enabled policy');
UPDATE public.profiles SET module_permissions = module_permissions ||
  '{"boarding.field.counseling-notes":true}'::JSONB
WHERE user_id='e9100000-0000-4000-8000-000000000017';
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_case_attachment_policy(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000017','admin')),
  0,'an Admin without attachment permission receives no attachment policy metadata');
SELECT is(public.reserve_boarding_counseling_attachment_upload(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000432',
  'e9100000-0000-4000-8000-000000000432','application/pdf',100,133,repeat('aa',32))->>'alreadyCompleted',
  'false','assigned case counselor can reserve an encrypted upload');
SELECT is(public.reserve_boarding_counseling_attachment_upload(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000432',
  'e9100000-0000-4000-8000-000000000432','application/pdf',100,133,repeat('aa',32))->>'alreadyCompleted',
  'false','repeating the exact upload reservation is idempotent');
SELECT throws_ok($$SELECT public.reserve_boarding_counseling_attachment_upload(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000432',
  'e9100000-0000-4000-8000-000000000432','application/pdf',100,133,repeat('bb',32))$$,
  '23505','Kunci upload lampiran digunakan untuk isi yang berbeda',
  'the same upload idempotency key cannot reserve different attachment bytes');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_attachments(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin')),
  0,'pending ciphertext is not listed as an available attachment');
SELECT is(public.finalize_boarding_counseling_attachment_upload(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000432',133,repeat('aa',32))->>'success',
  'true','trusted service can finalize the verified ciphertext reservation');
SELECT throws_ok($$SELECT public.finalize_boarding_counseling_attachment_upload(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz','e9100000-0000-4000-8000-000000000432',NULL,NULL)$$,
  '22023','Metadata berkas verifikasi tidak valid','finalization rejects missing verified object metadata');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_attachments(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000013','ustadz')),
  1,'explicitly assigned counselor can read attachment metadata within the case');
SELECT is((SELECT count(*)::INTEGER FROM public.read_boarding_counseling_attachment(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000432','e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000434')),
  1,'tenant Admin with explicit permissions can request verified private attachment metadata');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND client_request_id='e9100000-0000-4000-8000-000000000434'
    AND session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)
    AND actor_user_id='e9100000-0000-4000-8000-000000000011'
    AND event_type='session_attachment_download_requested'
    AND event_metadata->>'attachmentId'='e9100000-0000-4000-8000-000000000432'),
  1,'attachment download audit records the exact actor, case, and attachment');
SELECT is((SELECT count(*)::INTEGER FROM public.read_boarding_counseling_attachment(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000432','e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000434')),
  1,'the same exact download request can be safely retried');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND client_request_id='e9100000-0000-4000-8000-000000000434'
    AND event_type='session_attachment_download_requested'),
  1,'an exact download retry does not create duplicate audit events');
SELECT throws_ok($$SELECT * FROM public.read_boarding_counseling_attachment(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000432','e9100000-0000-4000-8000-000000000013','ustadz',
  'e9100000-0000-4000-8000-000000000434')$$,
  '23505','Kunci permintaan unduh digunakan untuk tindakan lain',
  'a prior download audit key cannot suppress a different actor read');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_attachments(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000015','ustadz')$$,
  '42501','Akses lampiran konseling ditolak','a room-assigned but unselected counselor cannot read attachments');
SELECT throws_ok($$SELECT public.reserve_boarding_counseling_attachment_upload(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000015','ustadz','e9100000-0000-4000-8000-000000000436',
  'e9100000-0000-4000-8000-000000000436','application/pdf',100,133,repeat('cc',32))$$,
  '42501','Akses lampiran konseling ditolak','a counselor without case assignment cannot upload despite an attachment action grant');
SELECT throws_ok($$SELECT * FROM public.list_boarding_counseling_attachments(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000014','admin')$$,
  '42501','Akses lampiran konseling ditolak','a different tenant cannot enumerate attachment metadata');
SELECT is(public.set_boarding_counseling_case_attachments_enabled(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000012','ustadz',false,'e9100000-0000-4000-8000-000000000435')->>'alreadyApplied',
  'false','case author can disable future attachment access');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_attachments(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin')),
  0,'disabling a case hides stored attachment metadata without deleting ciphertext');
SELECT throws_ok($$SELECT * FROM public.read_boarding_counseling_attachment(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000432','e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000438')$$,
  'P0002','Lampiran tidak ditemukan pada tenant ini','disabled attachment cannot be downloaded');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND event_type IN ('session_print_requested','session_export_requested','case_attachment_policy_changed',
      'session_attachment_uploaded','session_attachment_download_requested')
    AND event_metadata ?| ARRAY['note','note_ciphertext','payload','payload_fingerprint','file_bytes','file_name']),
  0,'output and attachment audit records do not contain note content, attachment content, or fingerprints');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND event_type IN ('case_output_policy_changed','session_print_requested','session_export_requested')
    AND (event_metadata::TEXT LIKE '%' || ('v1:' || repeat('ef',30)) || '%'
      OR event_metadata::TEXT LIKE '%' || repeat('ef',32) || '%')),
  'output audit metadata contains neither note ciphertext nor note fingerprint values');

CREATE TEMP TABLE counseling_correction_original AS
SELECT note_ciphertext FROM public.boarding_counseling_sessions
WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
  AND id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created);
SELECT is(public.record_boarding_counseling_session_correction(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin','v1:' || repeat('ed',40),repeat('ed',32),
  'e9100000-0000-4000-8000-000000000601')->>'alreadyApplied','false',
  'tenant Admin with explicit correction permission appends a new encrypted correction');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_session_corrections
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  1,'the correction is stored as a separate append-only record');
SELECT is((SELECT note_ciphertext FROM public.boarding_counseling_sessions
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)),
  (SELECT note_ciphertext FROM counseling_correction_original),
  'appending a correction leaves the original encrypted note byte-for-byte unchanged');
SELECT is(public.record_boarding_counseling_session_correction(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin','v1:' || repeat('ed',40),repeat('ed',32),
  'e9100000-0000-4000-8000-000000000601')->>'alreadyApplied','true',
  'an exact correction retry is idempotent');
SELECT throws_ok($$SELECT public.record_boarding_counseling_session_correction(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000015','ustadz','v1:' || repeat('ec',40),repeat('ec',32),
  'e9100000-0000-4000-8000-000000000602')$$,
  '42501','Akses koreksi kasus konseling ditolak',
  'an unselected counselor cannot append a correction even when granted the action');
SELECT throws_ok($$SELECT public.list_boarding_counseling_session_corrections(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000015','ustadz')$$,
  '42501','Akses riwayat koreksi kasus konseling ditolak',
  'an unselected counselor cannot read a case correction history');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_session_corrections(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011','admin')),
  1,'tenant Admin can read the correction history through the scoped trusted RPC');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_shared_created)
    AND event_type='session_correction_read'),
  1,'reading a correction appends metadata-only access audit');

INSERT INTO public.boarding_counseling_events (
  tenant_id, session_id, actor_user_id, client_request_id, event_type, created_at
) VALUES (
  'e9100000-0000-4000-8000-000000000001',
  (SELECT (result->>'sessionId')::UUID FROM counseling_shared_created),
  'e9100000-0000-4000-8000-000000000011',
  'e9100000-0000-4000-8000-000000000603', 'session_read',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '2 days')::TIMESTAMPTZ
);
SELECT is((public.list_boarding_counseling_access_events(
  'e9100000-0000-4000-8000-000000000001',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE,
  'e9100000-0000-4000-8000-000000000011','admin',0,100)->>'totalCount'),'1',
  'Admin can inspect a closed month of access events before recording review');
SELECT is((public.list_boarding_counseling_access_events(
  'e9100000-0000-4000-8000-000000000001',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE,
  'e9100000-0000-4000-8000-000000000011','admin',0,100)->'events'->0->>'actorName'),'Admin A',
  'monthly access event review identifies the staff actor');
SELECT ok(NOT (((public.list_boarding_counseling_access_events(
  'e9100000-0000-4000-8000-000000000001',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE,
  'e9100000-0000-4000-8000-000000000011','admin',0,100)->'events'->0) ? 'sessionId')),
  'monthly review event projection does not expose session or student identifiers');
SELECT throws_ok($$SELECT public.list_boarding_counseling_access_events(
  'e9100000-0000-4000-8000-000000000001',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE,
  'e9100000-0000-4000-8000-000000000015','ustadz',0,100)$$,
  '42501','Permintaan tinjauan akses tidak valid atau tidak diizinkan',
  'Ustadz cannot inspect monthly counseling access events');
CREATE TEMP TABLE counseling_review_created AS
SELECT public.record_boarding_counseling_monthly_access_review(
  'e9100000-0000-4000-8000-000000000001',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE,
  'e9100000-0000-4000-8000-000000000011','admin') AS result;
SELECT is((SELECT result->>'success' FROM counseling_review_created),'true',
  'tenant Admin with explicit review permission can record the previous closed month');
SELECT is((SELECT result->'eventCounts'->>'session_read' FROM counseling_review_created),'1',
  'monthly review stores event-type counts without access to raw event rows');
SELECT is(public.record_boarding_counseling_monthly_access_review(
  'e9100000-0000-4000-8000-000000000001',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE,
  'e9100000-0000-4000-8000-000000000011','admin')->>'alreadyApplied','true',
  'repeating a review for the same actor and month does not rewrite or duplicate the snapshot');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_monthly_access_reviews(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000016','super_admin')
  WHERE review_month=(date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE),
  1,'tenant SuperAdmin can review metadata-only monthly access evidence');
SELECT throws_ok($$SELECT public.record_boarding_counseling_monthly_access_review(
  'e9100000-0000-4000-8000-000000000001',date_trunc('month', CURRENT_DATE)::DATE,
  'e9100000-0000-4000-8000-000000000011','admin')$$,
  '22023','Pilih bulan kalender yang sudah berakhir untuk ditinjau',
  'an open month cannot be represented as a completed monthly review');
SELECT throws_ok($$SELECT public.record_boarding_counseling_monthly_access_review(
  'e9100000-0000-4000-8000-000000000001',
  (date_trunc('month', CURRENT_DATE) - INTERVAL '1 month')::DATE,
  'e9100000-0000-4000-8000-000000000012','ustadz')$$,
  '42501','Izin tinjauan akses konseling ditolak',
  'a counselor cannot record the Admin/SuperAdmin monthly access review');

SELECT ok((SELECT relrowsecurity AND relforcerowsecurity
  FROM pg_class WHERE oid='public.boarding_counseling_service_kind_links'::regclass),
  'service-kind metadata forces RLS');
SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_service_kind_links','SELECT'),
  'anonymous callers cannot read service-kind metadata directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_service_kind_links','SELECT'),
  'browser callers cannot read service-kind metadata directly');
SELECT ok(has_table_privilege('service_role','public.boarding_counseling_service_kind_links','SELECT'),
  'trusted service can read service-kind metadata for scoped RPC responses');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.create_boarding_counseling_typed_consent_request(uuid,uuid,uuid,date,timestamp with time zone,text,date,uuid,text,uuid,text,uuid[],text,text)','EXECUTE'),
  'browser callers cannot create a typed counseling consent directly');
SELECT ok(has_function_privilege('service_role',
  'public.create_boarding_counseling_typed_consent_request(uuid,uuid,uuid,date,timestamp with time zone,text,date,uuid,text,uuid,text,uuid[],text,text)','EXECUTE'),
  'trusted service can create a typed consent after route authorization');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.create_boarding_counseling_typed_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text,uuid[],text)','EXECUTE'),
  'browser callers cannot create a typed counseling session directly');
SELECT ok(has_function_privilege('service_role',
  'public.create_boarding_counseling_typed_session(uuid,uuid,date,text,text,date,text,uuid,text,uuid,text,uuid[],text)','EXECUTE'),
  'trusted service can create a typed session after route authorization');

CREATE TEMP TABLE counseling_mediation_request AS
SELECT public.create_boarding_counseling_typed_consent_request(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 5,
  ((CURRENT_DATE + 5)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','social',NULL,
  'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000801','restricted',ARRAY[]::UUID[],'v2','mediation') AS result;
SELECT is((SELECT result->>'status' FROM counseling_mediation_request),'pending',
  'a mediation request uses the existing per-student consent workflow');
SELECT is((SELECT service_kind FROM public.list_boarding_counseling_request_service_kinds(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000018','santri')
  WHERE request_id=(SELECT (result->>'requestId')::UUID FROM counseling_mediation_request)),
  'mediation','the linked Santri can see the mediation type for its own request');
SELECT is((SELECT service_kind FROM public.list_boarding_counseling_request_service_kinds(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000019','wali_santri')
  WHERE request_id=(SELECT (result->>'requestId')::UUID FROM counseling_mediation_request)),
  'mediation','the explicitly selected Wali sees the same service type');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_request_service_kinds(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000020','wali_santri')
  WHERE request_id=(SELECT (result->>'requestId')::UUID FROM counseling_mediation_request)),
  0,'an unselected Wali cannot enumerate service-type metadata');
SELECT is(public.create_boarding_counseling_typed_consent_request(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 5,
  ((CURRENT_DATE + 5)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','social',NULL,
  'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000801','restricted',ARRAY[]::UUID[],'v2','mediation')->>'alreadyApplied',
  'true','an exact mediation consent retry is idempotent');
SELECT throws_ok($$SELECT public.create_boarding_counseling_typed_consent_request(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 5,
  ((CURRENT_DATE + 5)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','social',NULL,
  'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000801','restricted',ARRAY[]::UUID[],'v2','home_visit')$$,
  '23505','ID permintaan persetujuan sudah digunakan untuk jenis layanan berbeda',
  'a consent idempotency key cannot be replayed as another service kind');

SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_mediation_request),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2',
  'e9100000-0000-4000-8000-000000000802')->>'status','pending',
  'mediation remains pending until the selected Wali consents');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_mediation_request),
  'e9100000-0000-4000-8000-000000000019','wali_santri','approved','v2',
  'e9100000-0000-4000-8000-000000000803')->>'status','approved',
  'mediation can be recorded only after both selected participants consent');
CREATE TEMP TABLE counseling_mediation_session AS
SELECT public.create_boarding_counseling_typed_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 5,'social',
  'v1:' || repeat('ab',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000801','restricted',ARRAY[]::UUID[],'mediation') AS result;
SELECT is((SELECT result->>'success' FROM counseling_mediation_session),'true',
  'the typed mediation session reuses the existing encrypted per-student session flow');
SELECT is((SELECT service_kind FROM public.list_boarding_counseling_session_service_kinds(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')
  WHERE session_id=(SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session)),
  'mediation','authorized session projection carries its service type');
SELECT throws_ok($$SELECT public.create_boarding_counseling_typed_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',CURRENT_DATE + 5,'social',
  'v1:' || repeat('ab',30),NULL,repeat('cd',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000801','restricted',ARRAY[]::UUID[],'home_visit')$$,
  '23514','Jenis layanan sesi berbeda dari permintaan yang disetujui',
  'a session cannot change the service type approved by the Santri and selected Wali');

CREATE TEMP TABLE counseling_home_visit_request AS
SELECT public.create_boarding_counseling_typed_consent_request(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000301',
  'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 6,
  ((CURRENT_DATE + 6)::TIMESTAMP + TIME '13:00') AT TIME ZONE 'Asia/Jakarta','family',CURRENT_DATE + 8,
  'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000804','restricted',ARRAY[]::UUID[],'v2','home_visit') AS result;
SELECT is((SELECT service_kind FROM public.list_boarding_counseling_request_service_kinds(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000019','wali_santri')
  WHERE request_id=(SELECT (result->>'requestId')::UUID FROM counseling_home_visit_request)),
  'home_visit','the selected Wali sees that the consent request is for a home visit');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_sessions
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001'
    AND id=(SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session)),
  1,'mediation creates one existing encrypted student-scoped session, not a group-access record');

SELECT ok(NOT has_table_privilege('anon','public.boarding_counseling_mediation_baps','SELECT'),
  'anonymous callers cannot read mediation BAPs directly');
SELECT ok(NOT has_table_privilege('authenticated','public.boarding_counseling_mediation_bap_participants','SELECT'),
  'browser callers cannot enumerate mediation BAP participants directly');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_mediation_baps','UPDATE'),
  'mediation BAPs cannot be rewritten in place');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_mediation_baps','DELETE'),
  'mediation BAPs cannot be deleted');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_mediation_bap_participants','UPDATE'),
  'mediation BAP participants cannot be rewritten in place');
SELECT ok(NOT has_table_privilege('service_role','public.boarding_counseling_mediation_bap_participants','DELETE'),
  'mediation BAP participants cannot be deleted');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
  WHERE oid='public.boarding_counseling_mediation_baps'::regclass),
  'encrypted mediation BAPs force row-level security');
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
  WHERE oid='public.boarding_counseling_mediation_bap_participants'::regclass),
  'mediation BAP participant links force row-level security');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.create_boarding_counseling_mediation_bap(uuid,uuid,text,uuid[],date,text,date,text,text,uuid)','EXECUTE'),
  'browser callers cannot create mediation BAPs directly');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.list_boarding_counseling_mediation_baps(uuid,uuid,text)','EXECUTE'),
  'browser callers cannot list mediation BAPs directly');

INSERT INTO public.candidates (id, tenant_id, registration_id, name, nik_ciphertext, nik_fingerprint, grade) VALUES
  ('e9100000-0000-4000-8000-000000000203','e9100000-0000-4000-8000-000000000001','COUNSEL-A-002','Santri Mediasi Kedua',
    decode(repeat('ad',44),'hex'),decode(repeat('cf',32),'hex'),'VII');
INSERT INTO public.students (id, tenant_id, source_candidate_id, nis, name, gender, grade, class_id,
  nik_ciphertext, nik_fingerprint, room_id, building_id, organization_unit_id, status) VALUES
  ('e9100000-0000-4000-8000-000000000303','e9100000-0000-4000-8000-000000000001',
   'e9100000-0000-4000-8000-000000000203','9910000003','Santri Mediasi Kedua','L','VII','COUNSEL-C-A',
   decode(repeat('36',44),'hex'),decode(repeat('58',32),'hex'),'COUNSEL-R','COUNSEL-G',
   'e9100000-0000-4000-8000-000000000101','Active');
INSERT INTO public.guardian_students (tenant_id, guardian_id, student_id)
VALUES ('e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000401',
  'e9100000-0000-4000-8000-000000000303');
UPDATE public.profiles SET linked_santri_id='e9100000-0000-4000-8000-000000000303'
WHERE user_id='e9100000-0000-4000-8000-000000000018';
CREATE TEMP TABLE counseling_mediation_request_second AS
SELECT public.create_boarding_counseling_typed_consent_request(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000303',
  'e9100000-0000-4000-8000-000000000019',CURRENT_DATE + 5,
  ((CURRENT_DATE + 5)::TIMESTAMP + TIME '14:00') AT TIME ZONE 'Asia/Jakarta','social',NULL,
  'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000805','restricted',ARRAY[]::UUID[],'v2','mediation') AS result;
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_mediation_request_second),
  'e9100000-0000-4000-8000-000000000018','santri','approved','v2',
  'e9100000-0000-4000-8000-000000000806')->>'status','pending',
  'the second mediation participant must approve their individual request');
SELECT is(public.respond_boarding_counseling_consent_request(
  'e9100000-0000-4000-8000-000000000001',(SELECT (result->>'requestId')::UUID FROM counseling_mediation_request_second),
  'e9100000-0000-4000-8000-000000000019','wali_santri','approved','v2',
  'e9100000-0000-4000-8000-000000000807')->>'status','approved',
  'the second selected Wali must also approve before the mediation session is recorded');
CREATE TEMP TABLE counseling_mediation_session_second AS
SELECT public.create_boarding_counseling_typed_session(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000303',CURRENT_DATE + 5,'social',
  'v1:' || repeat('ac',30),NULL,repeat('ce',32),'e9100000-0000-4000-8000-000000000011','admin',
  'e9100000-0000-4000-8000-000000000805','restricted',ARRAY[]::UUID[],'mediation') AS result;
INSERT INTO public.boarding_counseling_case_counselors (tenant_id, session_id, counselor_user_id, assigned_by_user_id)
SELECT 'e9100000-0000-4000-8000-000000000001', ids.session_id,
  'e9100000-0000-4000-8000-000000000012','e9100000-0000-4000-8000-000000000011'
FROM unnest(ARRAY[
  (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session),
  (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session_second)
]) ids(session_id);

CREATE TEMP TABLE counseling_mediation_bap AS
SELECT public.create_boarding_counseling_mediation_bap(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz',
  ARRAY[(SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session),
    (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session_second)],
  CURRENT_DATE + 5,'agreement',CURRENT_DATE + 7,'v1:' || repeat('ef',40),repeat('ab',32),
  'e9100000-0000-4000-8000-000000000808') AS result;
SELECT is((SELECT result->>'success' FROM counseling_mediation_bap),'true',
  'an explicitly assigned counselor can create one encrypted BAP across separately consented mediation sessions');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_mediation_baps(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  1,'the assigned counselor can read the BAP only after being assigned to every participant case');
SELECT is((SELECT jsonb_array_length(participants)::INTEGER FROM public.list_boarding_counseling_mediation_baps(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz')),
  2,'the authorized BAP projection contains both participants');
INSERT INTO public.boarding_counseling_case_counselors (tenant_id, session_id, counselor_user_id, assigned_by_user_id)
SELECT 'e9100000-0000-4000-8000-000000000001',
  (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session),
  'e9100000-0000-4000-8000-000000000013','e9100000-0000-4000-8000-000000000011';
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_mediation_baps(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz')),
  0,'a counselor assigned to only one participant case cannot read the cross-student BAP');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_mediation_baps(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000011','admin')),
  1,'tenant Admin with note permission can read the mediation BAP');
SELECT is((SELECT count(*)::INTEGER FROM public.list_boarding_counseling_mediation_baps(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000016','super_admin')),
  1,'tenant SuperAdmin with note permission can read the mediation BAP');
SELECT is(public.create_boarding_counseling_mediation_bap(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz',
  ARRAY[(SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session),
    (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session_second)],
  CURRENT_DATE + 5,'agreement',CURRENT_DATE + 7,'v1:' || repeat('ef',40),repeat('ab',32),
  'e9100000-0000-4000-8000-000000000808')->>'alreadyApplied','true',
  'a byte-identical BAP retry with the same request ID is idempotent');
SELECT throws_ok($$SELECT public.create_boarding_counseling_mediation_bap(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000013','ustadz',
  ARRAY[(SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session),
    (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session_second)],
  CURRENT_DATE + 5,'agreement',CURRENT_DATE + 7,'v1:' || repeat('ef',40),repeat('ac',32),
  'e9100000-0000-4000-8000-000000000809')$$,
  '42501','Pilih sesi mediasi berbeda pada tanggal yang sama dan hanya untuk kasus yang dapat dibaca akun ini',
  'a counselor not assigned to every participant case cannot create a cross-student BAP');
SELECT throws_ok($$SELECT public.create_boarding_counseling_mediation_bap(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz',
  ARRAY[(SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session),
    (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session_second)],
  CURRENT_DATE + 6,'agreement',CURRENT_DATE + 7,'v1:' || repeat('ef',40),repeat('ad',32),
  'e9100000-0000-4000-8000-000000000810')$$,
  '42501','Pilih sesi mediasi berbeda pada tanggal yang sama dan hanya untuk kasus yang dapat dibaca akun ini',
  'a BAP cannot combine sessions from a different date');
SELECT throws_ok($$SELECT public.create_boarding_counseling_mediation_bap(
  'e9100000-0000-4000-8000-000000000001','e9100000-0000-4000-8000-000000000012','ustadz',
  ARRAY[(SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session),
    (SELECT (result->>'sessionId')::UUID FROM counseling_mediation_session)],
  CURRENT_DATE + 5,'agreement',CURRENT_DATE + 7,'v1:' || repeat('ef',40),repeat('ae',32),
  'e9100000-0000-4000-8000-000000000811')$$,
  '22023','Data berita acara mediasi tidak valid',
  'a BAP cannot include the same individual session twice');
SELECT is((SELECT count(*)::INTEGER FROM public.boarding_counseling_events
  WHERE tenant_id='e9100000-0000-4000-8000-000000000001' AND event_type='mediation_bap_recorded'),
  2,'BAP creation audits each participant session without copying note content into the audit record');

SELECT * FROM finish();
ROLLBACK;
