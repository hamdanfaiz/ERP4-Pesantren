-- Library fines are frozen on return and issued through existing Finance bills.
-- All fixtures are synthetic and the enclosing transaction is rolled back.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(33);

INSERT INTO public.tenants (id, slug, name, status) VALUES
  ('e6200000-0000-4000-8000-000000000001', 'library-fine-test', 'Library Fine Test', 'active'),
  ('f6200000-0000-4000-8000-000000000002', 'library-fine-other', 'Library Fine Other', 'active');
INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('e6200000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'library-fine-admin@test.invalid', '', now(), '{}', '{}', now(), now()),
  ('e6200000-0000-4000-8000-000000000012', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'library-fine-ustadz@test.invalid', '', now(), '{}', '{}', now(), now()),
  ('f6200000-0000-4000-8000-000000000013', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'library-fine-other@test.invalid', '', now(), '{}', '{}', now(), now());
INSERT INTO public.profiles (tenant_id, user_id, email, display_name, role, status, module_permissions) VALUES
  ('e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000011',
   'library-fine-admin@test.invalid', 'Admin Fine Test', 'admin', 'active', '{"library":true,"finance":true}'),
  ('e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000012',
   'library-fine-ustadz@test.invalid', 'Ustadz Fine Test', 'ustadz', 'active', '{"library":true}'),
  ('f6200000-0000-4000-8000-000000000002', 'f6200000-0000-4000-8000-000000000013',
   'library-fine-other@test.invalid', 'Admin Other Test', 'admin', 'active', '{"library":true,"finance":true}');
\ir test_support/seed_tenant_reference_catalogs.psql

INSERT INTO public.candidates (id, tenant_id, registration_id, name, nik_ciphertext, nik_fingerprint, grade) VALUES
  ('e6200000-0000-4000-8000-000000000101', 'e6200000-0000-4000-8000-000000000001',
   'LFT001', 'Santri Fine Test', decode(repeat('ab', 44), 'hex'), decode(repeat('cd', 32), 'hex'), 'VII'),
  ('f6200000-0000-4000-8000-000000000102', 'f6200000-0000-4000-8000-000000000002',
   'LFO001', 'Santri Fine Other', decode(repeat('ef', 44), 'hex'), decode(repeat('12', 32), 'hex'), 'VII');
INSERT INTO public.students (
  id, tenant_id, source_candidate_id, nis, name, gender, grade,
  nik_ciphertext, nik_fingerprint, status
) VALUES
  ('e6200000-0000-4000-8000-000000000201', 'e6200000-0000-4000-8000-000000000001',
   'e6200000-0000-4000-8000-000000000101', '9620000001', 'Santri Fine Test', 'L', 'VII',
   decode(repeat('34', 44), 'hex'), decode(repeat('56', 32), 'hex'), 'active'),
  ('f6200000-0000-4000-8000-000000000202', 'f6200000-0000-4000-8000-000000000002',
   'f6200000-0000-4000-8000-000000000102', '9620000002', 'Santri Fine Other', 'L', 'VII',
   decode(repeat('78', 44), 'hex'), decode(repeat('9a', 32), 'hex'), 'active');
INSERT INTO public.library_books (
  id, tenant_id, title, author, category, total_copies, status, created_by_user_id
) VALUES (
  'e6200000-0000-4000-8000-000000000301', 'e6200000-0000-4000-8000-000000000001',
  'Buku Uji Denda', 'Penulis Uji', 'Fikih', 3, 'active', 'e6200000-0000-4000-8000-000000000011'
);

SET LOCAL ROLE service_role;

SELECT is(
  public.save_tenant_library_fine_policy(
    'e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000011', 'admin', true,
    (SELECT id FROM public.tenant_reference_items
     WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'
       AND domain = 'finance_fee_type' AND code = 'PGTAP_BIAYA_PENDAFTARAN'),
    5000, 1, 12000, 0
  )->'policy'->>'version',
  '1', 'Admin can enable tenant fine policy against an active Finance fee type'
);
SELECT is((SELECT daily_rate FROM public.library_fine_policies
  WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'), 5000::numeric,
  'tenant fine rate is saved');
SELECT is((SELECT grace_days::text || '/' || maximum_amount::text FROM public.library_fine_policies
  WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'), '1/12000.00',
  'grace period and cap are saved');

CREATE TEMP TABLE fine_late_checkout AS
SELECT public.checkout_tenant_library_book(
  'e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000301',
  'e6200000-0000-4000-8000-000000000201', DATE '2026-12-01', DATE '2026-12-10',
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000401'
) AS result;
SELECT is((SELECT result->>'success' FROM fine_late_checkout), 'true', 'late-loan checkout succeeds');
CREATE TEMP TABLE fine_late_return AS
SELECT public.return_tenant_library_book(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'circulationId' FROM fine_late_checkout))::uuid, DATE '2026-12-15',
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000402'
) AS result;
SELECT is((SELECT result->>'success' FROM fine_late_return), 'true', 'late-loan return succeeds');
SELECT is((SELECT amount FROM public.library_fine_assessments
  WHERE circulation_id = (SELECT (result->>'circulationId')::uuid FROM fine_late_checkout)),
  12000::numeric, 'late fee applies the configured cap after grace days');
SELECT is((SELECT days_late::text || '/' || charged_days::text || '/' || policy_version::text
  FROM public.library_fine_assessments
  WHERE circulation_id = (SELECT (result->>'circulationId')::uuid FROM fine_late_checkout)),
  '5/4/1', 'assessment freezes lateness, charged days, and policy version');
SELECT ok((SELECT result->>'fineAssessmentId' IS NOT NULL FROM fine_late_return), 'return response identifies the assessment');
SELECT is(public.return_tenant_library_book(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'circulationId' FROM fine_late_checkout))::uuid, DATE '2026-12-15',
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000402'
)->>'alreadyApplied', 'true', 'same return request is idempotent');
SELECT is((SELECT count(*)::integer FROM public.library_fine_assessments
  WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'), 1,
  'retry does not duplicate a fine assessment');

CREATE TEMP TABLE fine_on_time_checkout AS
SELECT public.checkout_tenant_library_book(
  'e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000301',
  'e6200000-0000-4000-8000-000000000201', DATE '2026-12-01', DATE '2026-12-10',
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000403'
) AS result;
CREATE TEMP TABLE fine_on_time_return AS
SELECT public.return_tenant_library_book(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'circulationId' FROM fine_on_time_checkout))::uuid, DATE '2026-12-10',
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000404'
) AS result;
SELECT ok((SELECT result->>'fineAssessmentId' IS NULL FROM fine_on_time_return), 'on-time return has no fine assessment');
SELECT is((SELECT count(*)::integer FROM public.library_fine_assessments
  WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'), 1,
  'on-time return does not create an assessment');

CREATE TEMP TABLE fine_waiver_checkout AS
SELECT public.checkout_tenant_library_book(
  'e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000301',
  'e6200000-0000-4000-8000-000000000201', DATE '2026-12-01', DATE '2026-12-10',
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000405'
) AS result;
CREATE TEMP TABLE fine_waiver_return AS
SELECT public.return_tenant_library_book(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'circulationId' FROM fine_waiver_checkout))::uuid, DATE '2026-12-12',
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000406'
) AS result;
SELECT is((SELECT amount FROM public.library_fine_assessments
  WHERE circulation_id = (SELECT (result->>'circulationId')::uuid FROM fine_waiver_checkout)),
  5000::numeric, 'waiver candidate assessment is calculated');

CREATE TEMP TABLE fine_issue_result AS
SELECT public.issue_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'fineAssessmentId' FROM fine_late_return))::uuid,
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000407'
) AS result;
SELECT is((SELECT result->>'success' FROM fine_issue_result), 'true', 'issue creates a Finance bill');
SELECT is((SELECT b.amount::text || '/' || b.status FROM public.finance_bills b
  WHERE b.id = (SELECT (result->>'financeBillId')::uuid FROM fine_issue_result)),
  '12000.00/unpaid', 'issued bill preserves the assessed amount and remains unpaid');
SELECT is((SELECT finance_bill_id FROM public.library_fine_assessments
  WHERE id = (SELECT (result->>'assessmentId')::uuid FROM fine_issue_result)),
  (SELECT (result->>'financeBillId')::uuid FROM fine_issue_result), 'assessment links to the created Finance bill');
SELECT is((SELECT count(*)::integer FROM public.finance_ledger
  WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'
    AND source_type = 'bill' AND source_id = (SELECT (result->>'financeBillId')::uuid FROM fine_issue_result)),
  0, 'issuing a bill does not post a payment or ledger entry');
SELECT is(public.issue_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'fineAssessmentId' FROM fine_late_return))::uuid,
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000407'
)->>'financeBillId', (SELECT result->>'financeBillId' FROM fine_issue_result),
  'same issue request returns the original Finance bill');
SELECT is(public.issue_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'fineAssessmentId' FROM fine_late_return))::uuid,
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000408'
)->>'alreadyApplied', 'true', 'a new issue request cannot create a second Finance bill');
SELECT is((SELECT count(*)::integer FROM public.finance_bills
  WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'
    AND period = 'LIBFINE:' || (SELECT result->>'circulationId' FROM fine_late_checkout)),
  1, 'one fine assessment has at most one Finance bill');

CREATE TEMP TABLE fine_waive_result AS
SELECT public.waive_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'fineAssessmentId' FROM fine_waiver_return))::uuid,
  'e6200000-0000-4000-8000-000000000011', 'admin', 'Dibebaskan untuk uji kebijakan.',
  'e6200000-0000-4000-8000-000000000409'
) AS result;
SELECT is((SELECT result->>'status' FROM fine_waive_result), 'waived', 'waiver is recorded');
SELECT is((SELECT status || '/' || waiver_reason FROM public.library_fine_assessments
  WHERE id = (SELECT (result->>'assessmentId')::uuid FROM fine_waive_result)),
  'waived/Dibebaskan untuk uji kebijakan.', 'waiver reason and status persist');
SELECT ok(NOT EXISTS (
  SELECT 1 FROM public.finance_bills
  WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001'
    AND period = 'LIBFINE:' || (SELECT result->>'circulationId' FROM fine_waiver_checkout)
), 'waiving an assessment does not issue a Finance bill');
SELECT is((SELECT count(*)::integer FROM public.library_fine_events
  WHERE assessment_id = (SELECT (result->>'assessmentId')::uuid FROM fine_waive_result)
    AND event_type = 'waived'), 1, 'waiver audit event is append-only and recorded once');
SELECT is(public.waive_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  ((SELECT result->>'fineAssessmentId' FROM fine_waiver_return))::uuid,
  'e6200000-0000-4000-8000-000000000011', 'admin', 'Dibebaskan untuk uji kebijakan.',
  'e6200000-0000-4000-8000-000000000409'
)->>'alreadyApplied', 'false', 'same waiver request returns its original result');

SELECT throws_ok($$SELECT public.issue_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  (SELECT id FROM public.library_fine_assessments WHERE status = 'waived'),
  'e6200000-0000-4000-8000-000000000011', 'admin', 'e6200000-0000-4000-8000-000000000410')$$,
  '23514', 'Denda sudah dibebaskan', 'waived assessments cannot be issued');
SELECT throws_ok($$SELECT public.waive_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  (SELECT id FROM public.library_fine_assessments WHERE status = 'issued'),
  'e6200000-0000-4000-8000-000000000011', 'admin', 'Tidak jadi dibebaskan.',
  'e6200000-0000-4000-8000-000000000411')$$,
  '23514', 'Tagihan denda sudah diterbitkan; gunakan proses pembebasan Finance',
  'issued assessments must use the existing Finance waiver workflow');
SELECT throws_ok($$SELECT public.issue_tenant_library_fine(
  'e6200000-0000-4000-8000-000000000001',
  (SELECT id FROM public.library_fine_assessments WHERE status = 'issued'),
  'f6200000-0000-4000-8000-000000000013', 'admin', 'e6200000-0000-4000-8000-000000000412')$$,
  '42501', 'Profil Admin aktif tidak ditemukan pada tenant', 'another tenant cannot issue a fine');
SELECT throws_ok($$SELECT public.save_tenant_library_fine_policy(
  'e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000012', 'admin',
  true, (SELECT id FROM public.tenant_reference_items
    WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001' AND domain = 'finance_fee_type'
      AND code = 'PGTAP_BIAYA_PENDAFTARAN'), 5000, 1, 12000, 1)$$,
  '42501', 'Profil Admin aktif tidak ditemukan pada tenant', 'non-Admin profile cannot change fine policy');
SELECT throws_ok($$SELECT public.save_tenant_library_fine_policy(
  'e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000011', 'admin',
  true, (SELECT id FROM public.tenant_reference_items
    WHERE tenant_id = 'e6200000-0000-4000-8000-000000000001' AND domain = 'finance_fee_type'
      AND code = 'PGTAP_BIAYA_PENDAFTARAN'), 5000, 1, 12000, 0)$$,
  'PT409', 'Pengaturan denda berubah. Muat ulang sebelum menyimpan.', 'stale policy versions return a non-retryable HTTP conflict');
SELECT is(public.save_tenant_library_fine_policy(
  'e6200000-0000-4000-8000-000000000001', 'e6200000-0000-4000-8000-000000000011', 'admin',
  false, NULL, 5000, 1, 12000, 1)->'policy'->>'version', '2', 'Admin can disable the fine policy');
SELECT is((SELECT amount::text || '/' || policy_version::text || '/' || status
  FROM public.library_fine_assessments
  WHERE circulation_id = (SELECT (result->>'circulationId')::uuid FROM fine_late_checkout)),
  '12000.00/1/issued', 'policy changes do not rewrite an existing assessed fine');
SELECT is((SELECT count(*)::integer FROM public.library_fine_assessments
  WHERE tenant_id = 'f6200000-0000-4000-8000-000000000002'), 0,
  'fine assessments remain tenant-scoped');

SELECT * FROM finish();
ROLLBACK;
