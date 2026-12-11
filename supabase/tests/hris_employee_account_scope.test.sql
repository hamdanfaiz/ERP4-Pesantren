-- HRIS employee-account linkage and Pegawai self-scope contract.
-- All rows are synthetic and the enclosing transaction rolls back.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(37);

SELECT ok(
  to_regprocedure('public.link_hris_employee_account(uuid,uuid,uuid,uuid,uuid)') IS NOT NULL,
  'employee account-link RPC exists with its expected signature'
);
SELECT ok(
  has_function_privilege('service_role', 'public.link_hris_employee_account(uuid,uuid,uuid,uuid,uuid)', 'EXECUTE'),
  'the trusted server role can execute the account-link RPC'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.link_hris_employee_account(uuid,uuid,uuid,uuid,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.link_hris_employee_account(uuid,uuid,uuid,uuid,uuid)', 'EXECUTE'),
  'browser roles cannot execute the account-link RPC directly'
);
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.hris_employee_account_link_events'::regclass),
  'account-link audit table has RLS enabled');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid = 'public.hris_employee_account_link_events'::regclass),
  'account-link audit table forces RLS');
SELECT ok(
  NOT has_table_privilege('anon', 'public.hris_employee_account_link_events', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.hris_employee_account_link_events', 'SELECT')
  AND NOT has_table_privilege('service_role', 'public.hris_employee_account_link_events', 'SELECT'),
  'browser and server API roles cannot read the private account-link audit table'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.hris_employee_account_link_events', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.hris_employee_account_link_events', 'DELETE'),
  'browser roles cannot modify or delete the account-link audit table'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.hris_employee_account_link_events'::regclass
      AND confrelid = 'public.profiles'::regclass
      AND contype = 'f'
  ),
  'historical account UUIDs do not block deleting an Auth profile later'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.enforce_hris_pegawai_attendance_scope()', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.enforce_hris_pegawai_attendance_scope()', 'EXECUTE'),
  'the trigger guard cannot be called directly by API roles'
);
SELECT ok(
  to_regprocedure('public.record_hris_attendance(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)') IS NOT NULL
  AND has_function_privilege('service_role', 'public.record_hris_attendance(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.record_hris_attendance(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.record_hris_attendance(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)', 'EXECUTE'),
  'the attendance RPC remains callable only by the trusted server role'
);

INSERT INTO public.tenants (id, slug, name, status)
VALUES
  ('d6000000-0000-4000-8000-000000000001', 'hris-account-scope-test', 'HRIS Account Scope Test', 'active'),
  ('d6000000-0000-4000-8000-000000000002', 'hris-account-scope-other', 'HRIS Account Scope Other', 'active');

INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES
  ('d6000000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-admin@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000012', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-denied-admin@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000013', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-pegawai-one@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000014', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-pegawai-two@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000015', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-pegawai-suspended@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000016', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-wrong-role@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000017', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-link-restricted@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000021', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-other-admin@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('d6000000-0000-4000-8000-000000000022', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hris-account-other-pegawai@test.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now());

INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions)
VALUES
  ('d6000000-0000-4000-8000-000000000011', 'd6000000-0000-4000-8000-000000000001', 'hris-account-admin@test.invalid', 'Admin HRIS Uji', 'admin', 'active', '{"hris":true}'),
  ('d6000000-0000-4000-8000-000000000012', 'd6000000-0000-4000-8000-000000000001', 'hris-account-denied-admin@test.invalid', 'Admin tanpa akses HRIS', 'admin', 'active', '{"hris":false}'),
  ('d6000000-0000-4000-8000-000000000013', 'd6000000-0000-4000-8000-000000000001', 'hris-account-pegawai-one@test.invalid', 'Pegawai Satu', 'pegawai', 'active', '{"hris":true}'),
  ('d6000000-0000-4000-8000-000000000014', 'd6000000-0000-4000-8000-000000000001', 'hris-account-pegawai-two@test.invalid', 'Pegawai Dua', 'pegawai', 'active', '{"hris":true,"hris.tab.employees":true,"hris.tab.attendance":true,"hris.action.record-attendance":true,"hris.field.employee-directory":true,"hris.field.attendance-records":true}'),
  ('d6000000-0000-4000-8000-000000000015', 'd6000000-0000-4000-8000-000000000001', 'hris-account-pegawai-suspended@test.invalid', 'Pegawai Ditangguhkan', 'pegawai', 'suspended', '{"hris":true}'),
  ('d6000000-0000-4000-8000-000000000016', 'd6000000-0000-4000-8000-000000000001', 'hris-account-wrong-role@test.invalid', 'Bukan Pegawai', 'ustadz', 'active', '{"hris":true}'),
  ('d6000000-0000-4000-8000-000000000017', 'd6000000-0000-4000-8000-000000000001', 'hris-account-link-restricted@test.invalid', 'Admin tanpa hak tautan akun', 'admin', 'active', '{"hris":true,"hris.field.employee-account-link":false}'),
  ('d6000000-0000-4000-8000-000000000021', 'd6000000-0000-4000-8000-000000000002', 'hris-account-other-admin@test.invalid', 'Admin Tenant Lain', 'admin', 'active', '{"hris":true}'),
  ('d6000000-0000-4000-8000-000000000022', 'd6000000-0000-4000-8000-000000000002', 'hris-account-other-pegawai@test.invalid', 'Pegawai Tenant Lain', 'pegawai', 'active', '{"hris":true}');

INSERT INTO public.organization_units (
  id, tenant_id, code, name, unit_type, status, created_by_user_id, updated_by_user_id
)
VALUES
  ('d6000000-0000-4000-8000-000000000201', 'd6000000-0000-4000-8000-000000000001', 'PENDIDIKAN', 'Pendidikan', 'lainnya', 'active', 'd6000000-0000-4000-8000-000000000011', 'd6000000-0000-4000-8000-000000000011'),
  ('d6000000-0000-4000-8000-000000000202', 'd6000000-0000-4000-8000-000000000001', 'KOPERASI', 'Koperasi', 'lainnya', 'active', 'd6000000-0000-4000-8000-000000000011', 'd6000000-0000-4000-8000-000000000011');

INSERT INTO public.tenant_reference_items (
  tenant_id, domain, code, name, description, status, created_by_user_id, updated_by_user_id
)
VALUES
  ('d6000000-0000-4000-8000-000000000001', 'hris_job_title', 'GURU', 'Guru', 'Jabatan sintetis untuk pengujian scope akun pegawai.', 'active', 'd6000000-0000-4000-8000-000000000011', 'd6000000-0000-4000-8000-000000000011'),
  ('d6000000-0000-4000-8000-000000000001', 'hris_job_title', 'KASIR', 'Kasir', 'Jabatan sintetis untuk pengujian scope akun pegawai.', 'active', 'd6000000-0000-4000-8000-000000000011', 'd6000000-0000-4000-8000-000000000011');

SELECT is(
  public.upsert_hris_employee(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000101', NULL, 'Pegawai Satu', 'Guru', 'Pendidikan',
    NULL, NULL, DATE '2024-01-15', 'active', 'd6000000-0000-4000-8000-000000000201'
  )->>'replayed', 'false', 'create first synthetic employee');
SELECT is(
  public.upsert_hris_employee(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000102', NULL, 'Pegawai Dua', 'Kasir', 'Koperasi',
    NULL, NULL, DATE '2024-02-15', 'active', 'd6000000-0000-4000-8000-000000000202'
  )->>'replayed', 'false', 'create second synthetic employee');

SELECT is(
  public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000101', 'd6000000-0000-4000-8000-000000000013',
    'd6000000-0000-4000-8000-000000000211'
  )->>'action', 'linked', 'Admin links an active Pegawai account');
SELECT is(
  (SELECT linked_user_id::TEXT FROM public.hris_employees WHERE tenant_id = 'd6000000-0000-4000-8000-000000000001' AND id = 'd6000000-0000-4000-8000-000000000101'),
  'd6000000-0000-4000-8000-000000000013', 'the employee row stores the account link');
SELECT ok(
  (SELECT previous_linked_user_id IS NULL AND linked_user_id = 'd6000000-0000-4000-8000-000000000013'::UUID AND action = 'linked'
   FROM public.hris_employee_account_link_events WHERE tenant_id = 'd6000000-0000-4000-8000-000000000001' AND client_request_id = 'd6000000-0000-4000-8000-000000000211'),
  'the audit event records the previous and new account mapping');
SELECT is(
  public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000101', 'd6000000-0000-4000-8000-000000000013',
    'd6000000-0000-4000-8000-000000000211'
  )->>'replayed', 'true', 'retrying the same account-link request is idempotent');
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000101', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000211'
  )$$,
  '23505', 'Request identifier was already used for another account link',
  'a request ID cannot be reused for a different account mapping'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000102', 'd6000000-0000-4000-8000-000000000013',
    'd6000000-0000-4000-8000-000000000212'
  )$$,
  '23505', 'duplicate key value violates unique constraint "hris_employees_tenant_id_linked_user_id_key"',
  'one Pegawai account cannot be linked to two employee records'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000012',
    'd6000000-0000-4000-8000-000000000102', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000213'
  )$$,
  '42501', 'Admin tenant dengan izin HRIS diperlukan',
  'an Admin without HRIS permission cannot link an account'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000017',
    'd6000000-0000-4000-8000-000000000102', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000219'
  )$$,
  '42501', 'HRIS employee account linking is not permitted',
  'an Admin account-level denial blocks linking in the database RPC'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000013',
    'd6000000-0000-4000-8000-000000000102', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000214'
  )$$,
  '42501', 'Only tenant administrators can link HRIS accounts',
  'a Pegawai cannot link accounts'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000102', 'd6000000-0000-4000-8000-000000000016',
    'd6000000-0000-4000-8000-000000000215'
  )$$,
  '42501', 'An active Pegawai account in this tenant is required',
  'a user with a different role cannot be linked'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000102', 'd6000000-0000-4000-8000-000000000015',
    'd6000000-0000-4000-8000-000000000216'
  )$$,
  '42501', 'An active Pegawai account in this tenant is required',
  'a suspended account cannot be linked'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000102', 'd6000000-0000-4000-8000-000000000022',
    'd6000000-0000-4000-8000-000000000217'
  )$$,
  '42501', 'An active Pegawai account in this tenant is required',
  'an account from another tenant cannot be linked'
);
SELECT throws_ok(
  $$SELECT public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000122', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000218'
  )$$,
  'P0002', 'Employee not found',
  'an employee from another tenant cannot be updated'
);

SELECT is(
  public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000101', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000221'
  )->>'action', 'reassigned', 'an Admin can reassign an employee to another active Pegawai account');
SELECT ok(
  (SELECT previous_linked_user_id = 'd6000000-0000-4000-8000-000000000013'::UUID AND linked_user_id = 'd6000000-0000-4000-8000-000000000014'::UUID AND action = 'reassigned'
   FROM public.hris_employee_account_link_events WHERE tenant_id = 'd6000000-0000-4000-8000-000000000001' AND client_request_id = 'd6000000-0000-4000-8000-000000000221'),
  'account reassignment preserves the prior linked account in the audit event');
SELECT is(
  (SELECT linked_user_id::TEXT FROM public.hris_employees WHERE tenant_id = 'd6000000-0000-4000-8000-000000000001' AND id = 'd6000000-0000-4000-8000-000000000101'),
  'd6000000-0000-4000-8000-000000000014', 'the reassignment is saved on the employee record');

SELECT lives_ok(
  $$INSERT INTO public.hris_attendance (tenant_id, employee_id, work_date, attendance_status, check_in_at, recorded_by_user_id)
    VALUES ('d6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000101', DATE '2026-12-11', 'present', TIMESTAMPTZ '2026-12-11 07:00:00+00', 'd6000000-0000-4000-8000-000000000014')$$,
  'a Pegawai can record attendance for the employee record linked to their account'
);
SELECT throws_ok(
  $$INSERT INTO public.hris_attendance (tenant_id, employee_id, work_date, attendance_status, check_in_at, recorded_by_user_id)
    VALUES ('d6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000102', DATE '2026-12-11', 'present', TIMESTAMPTZ '2026-12-11 07:00:00+00', 'd6000000-0000-4000-8000-000000000014')$$,
  '42501', 'Pegawai may only record attendance for their linked employee record',
  'the database trigger denies attendance against another employee record'
);
UPDATE public.profiles
SET module_permissions = jsonb_set(module_permissions, '{hris.action.record-attendance}', 'false'::JSONB)
WHERE tenant_id = 'd6000000-0000-4000-8000-000000000001' AND user_id = 'd6000000-0000-4000-8000-000000000014';
SELECT throws_ok(
  $$SELECT public.record_hris_attendance(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000101', DATE '2026-12-12', 'present',
    TIMESTAMPTZ '2026-12-12 07:00:00+00', NULL, 'd6000000-0000-4000-8000-000000000226'
  )$$,
  '42501', 'HRIS attendance is not permitted',
  'the attendance RPC honors an explicit per-account action denial'
);
UPDATE public.profiles
SET module_permissions = jsonb_set(module_permissions, '{hris.action.record-attendance}', 'true'::JSONB)
WHERE tenant_id = 'd6000000-0000-4000-8000-000000000001' AND user_id = 'd6000000-0000-4000-8000-000000000014';
SELECT is(
  public.record_hris_attendance(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000101', DATE '2026-12-13', 'present',
    TIMESTAMPTZ '2026-12-13 07:00:00+00', NULL, 'd6000000-0000-4000-8000-000000000224'
  )->>'status', 'present', 'a linked Pegawai can record attendance through the trusted attendance RPC'
);
SELECT throws_ok(
  $$SELECT public.record_hris_attendance(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000014',
    'd6000000-0000-4000-8000-000000000102', DATE '2026-12-14', 'present',
    TIMESTAMPTZ '2026-12-14 07:00:00+00', NULL, 'd6000000-0000-4000-8000-000000000225'
  )$$,
  '42501', 'Pegawai may only record attendance for their linked employee record',
  'the trusted attendance RPC denies an unlinked employee record'
);

SELECT is(
  public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000101', NULL,
    'd6000000-0000-4000-8000-000000000222'
  )->>'action', 'unlinked', 'an Admin can remove an account link');
SELECT throws_ok(
  $$INSERT INTO public.hris_attendance (tenant_id, employee_id, work_date, attendance_status, check_in_at, recorded_by_user_id)
    VALUES ('d6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000101', DATE '2026-12-12', 'present', TIMESTAMPTZ '2026-12-12 07:00:00+00', 'd6000000-0000-4000-8000-000000000014')$$,
  '42501', 'Pegawai may only record attendance for their linked employee record',
  'the database trigger denies attendance after the account link is removed'
);
SELECT is(
  public.link_hris_employee_account(
    'd6000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000011',
    'd6000000-0000-4000-8000-000000000101', NULL,
    'd6000000-0000-4000-8000-000000000223'
  )->>'action', 'unchanged', 'unlinking an already-unlinked employee is idempotent and audited');
SELECT is(
  (SELECT count(*)::INTEGER FROM public.hris_employee_account_link_events WHERE tenant_id = 'd6000000-0000-4000-8000-000000000001'),
  4, 'successful link, reassignment, unlink, and no-op requests each have one audit event');

SELECT * FROM finish();
ROLLBACK;
