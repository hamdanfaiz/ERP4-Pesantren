-- Append-only growth and dental assessments remain tenant scoped and idempotent.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(18);

INSERT INTO public.tenants(id, slug, name, status)
VALUES ('e2600000-0000-4000-8000-000000000009', 'health-assessment-test', 'Health Assessment Test', 'active');
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('e2600000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'health-assessment-admin@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('e2600000-0000-4000-8000-000000000012', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'health-assessment-denied@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());
INSERT INTO public.profiles(user_id, tenant_id, email, display_name, role, status, module_permissions)
VALUES
  ('e2600000-0000-4000-8000-000000000011', 'e2600000-0000-4000-8000-000000000009', 'health-assessment-admin@test.invalid', 'Health Assessment Admin', 'admin', 'active', '{"healthcare":true}'),
  ('e2600000-0000-4000-8000-000000000012', 'e2600000-0000-4000-8000-000000000009', 'health-assessment-denied@test.invalid', 'Health Assessment Denied', 'admin', 'active', '{"healthcare":false}');

INSERT INTO public.tenant_reference_items (
  tenant_id, domain, code, name, description, status, nis_grade_code,
  created_by_user_id, updated_by_user_id
) VALUES (
  'e2600000-0000-4000-8000-000000000009', 'academic_grade_level', 'HAT_GRADE_VII', 'VII',
  'Jenjang kelas untuk skenario pengujian UKS.', 'active', '07',
  'e2600000-0000-4000-8000-000000000011', 'e2600000-0000-4000-8000-000000000011'
);

INSERT INTO public.candidates(id, tenant_id, registration_id, name, nik_ciphertext, nik_fingerprint, grade)
VALUES ('e2600000-0000-4000-8000-000000000101', 'e2600000-0000-4000-8000-000000000009', 'HAT001', 'Health Assessment Student', decode(repeat('ab',44),'hex'), decode(repeat('cd',32),'hex'), 'VII');
INSERT INTO public.students(id, tenant_id, source_candidate_id, nis, name, gender, grade, nik_ciphertext, nik_fingerprint, status)
VALUES ('e2600000-0000-4000-8000-000000000201', 'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000101', '9260000001', 'Health Assessment Student', 'L', 'VII', decode(repeat('34',44),'hex'), decode(repeat('56',32),'hex'), 'active');

SET LOCAL ROLE service_role;
SELECT is(public.create_healthcare_growth_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000501","studentId":"e2600000-0000-4000-8000-000000000201","measuredOn":"2026-12-20","heightCm":160,"weightKg":50,"observation":"Pengukuran berkala"}'::jsonb
)->>'alreadyApplied', 'false', 'first growth measurement is appended');
SELECT is(public.create_healthcare_growth_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000501","studentId":"e2600000-0000-4000-8000-000000000201","measuredOn":"2026-12-20","heightCm":160,"weightKg":50,"observation":"Pengukuran berkala"}'::jsonb
)->>'alreadyApplied', 'true', 'growth retry is idempotent');
SELECT is((SELECT bmi::TEXT FROM public.healthcare_growth_assessments WHERE tenant_id='e2600000-0000-4000-8000-000000000009' LIMIT 1), '19.53', 'BMI is derived from stored measures');
SELECT is((SELECT count(*)::INTEGER FROM public.healthcare_growth_assessments WHERE tenant_id='e2600000-0000-4000-8000-000000000009'), 1, 'retry does not duplicate growth history');
SELECT throws_ok($$SELECT public.create_healthcare_growth_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000501","studentId":"e2600000-0000-4000-8000-000000000201","measuredOn":"2026-12-20","heightCm":161,"weightKg":50,"observation":"Pengukuran berkala"}'::jsonb
)$$, '23505', 'Healthcare growth assessment request ID was already used for a different mutation', 'growth request key rejects changed payload');
SELECT throws_ok($$SELECT public.create_healthcare_growth_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000502","studentId":"e2600000-0000-4000-8000-000000000201","measuredOn":"2026-12-20","heightCm":2,"weightKg":50}'::jsonb
)$$, '22023', 'Invalid growth assessment values', 'invalid measurement is rejected');
SELECT throws_ok($$SELECT public.create_healthcare_growth_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000012',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000503","studentId":"e2600000-0000-4000-8000-000000000201","measuredOn":"2026-12-20","heightCm":160,"weightKg":50}'::jsonb
)$$, '42501', 'Healthcare access denied', 'module-disabled actor is denied');
SELECT throws_ok($$SELECT public.create_healthcare_growth_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000504","studentId":"e2600000-0000-4000-8000-000000000299","measuredOn":"2026-12-20","heightCm":160,"weightKg":50}'::jsonb
)$$, '23503', 'Student is outside tenant roster', 'cross-tenant or missing student is rejected');
SELECT is(public.create_healthcare_dental_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000601","studentId":"e2600000-0000-4000-8000-000000000201","examinedOn":"2026-12-20","oralStatus":"monitor","brushingStatus":"inconsistent","findings":"Perlu pemantauan","carePlan":"Edukasi kebersihan gigi"}'::jsonb
)->>'alreadyApplied', 'false', 'first dental assessment is appended');
SELECT is(public.create_healthcare_dental_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000601","studentId":"e2600000-0000-4000-8000-000000000201","examinedOn":"2026-12-20","oralStatus":"monitor","brushingStatus":"inconsistent","findings":"Perlu pemantauan","carePlan":"Edukasi kebersihan gigi"}'::jsonb
)->>'alreadyApplied', 'true', 'dental retry is idempotent');
SELECT is((SELECT oral_status FROM public.healthcare_dental_assessments WHERE tenant_id='e2600000-0000-4000-8000-000000000009' LIMIT 1), 'monitor', 'dental observation is stored');
SELECT throws_ok($$SELECT public.create_healthcare_dental_assessment(
  'e2600000-0000-4000-8000-000000000009', 'e2600000-0000-4000-8000-000000000011',
  '{"clientRequestId":"e2600000-0000-4000-8000-000000000601","studentId":"e2600000-0000-4000-8000-000000000201","examinedOn":"2026-12-20","oralStatus":"routine","brushingStatus":"inconsistent","findings":"Perlu pemantauan","carePlan":"Edukasi kebersihan gigi"}'::jsonb
)$$, '23505', 'Healthcare dental assessment request ID was already used for a different mutation', 'dental request key rejects changed payload');
SELECT ok(NOT has_table_privilege('anon', 'public.healthcare_growth_assessments', 'SELECT'), 'anonymous role cannot read growth data');
SELECT ok(NOT has_table_privilege('authenticated', 'public.healthcare_dental_assessments', 'INSERT'), 'authenticated role cannot write dental data directly');
SELECT ok(NOT has_table_privilege('service_role', 'public.healthcare_growth_assessments', 'UPDATE'), 'growth measurements cannot be overwritten through the service role');
SELECT ok(NOT has_table_privilege('service_role', 'public.healthcare_dental_assessments', 'DELETE'), 'dental assessments cannot be deleted through the service role');
SELECT ok(NOT has_function_privilege('anon', 'public.create_healthcare_growth_assessment(uuid,uuid,jsonb)', 'EXECUTE'), 'anonymous role cannot invoke the growth write RPC');
SELECT ok(NOT has_function_privilege('authenticated', 'public.create_healthcare_dental_assessment(uuid,uuid,jsonb)', 'EXECUTE'), 'authenticated role cannot invoke the dental write RPC');
SELECT * FROM finish();
ROLLBACK;
