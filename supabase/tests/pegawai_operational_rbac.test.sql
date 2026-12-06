-- Regression coverage for the default-deny operational Pegawai role.
-- Uses only synthetic records; pgTAP's test transaction rolls them back.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(24);

INSERT INTO public.tenants (id, slug, legacy_tenant_key, name, status)
VALUES (
  'e1000000-0000-4000-8000-000000000001',
  'pegawai-rbac-test',
  'pegawai-rbac-test',
  'Tenant Pegawai RBAC Test',
  'active'
);

INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES (
  'e1000000-0000-4000-8000-000000000011',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'pegawai-rbac@test.invalid', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now()
);

-- Inserting the compatibility profile also exercises the identity sync trigger
-- and the expanded role constraint added by the migration under test.
INSERT INTO public.user_profiles (
  id, email, name, role, tenant_id, status, module_permissions
)
VALUES (
  'e1000000-0000-4000-8000-000000000011',
  'pegawai-rbac@test.invalid',
  'Pegawai Uji',
  'Pegawai',
  'e1000000-0000-4000-8000-000000000001',
  'active',
  '{}'::jsonb
);

SELECT is(
  (SELECT role::TEXT FROM public.profiles WHERE user_id = 'e1000000-0000-4000-8000-000000000011'),
  'pegawai',
  'compatibility profile maps Pegawai to the canonical database role'
);
SELECT is(
  (SELECT role::TEXT FROM public.user_profiles WHERE id = 'e1000000-0000-4000-8000-000000000011'),
  'Pegawai',
  'legacy profile constraint accepts the Pegawai role'
);

SET LOCAL request.jwt.claim.sub = 'e1000000-0000-4000-8000-000000000011';

SELECT ok(NOT private.has_module_access('hris'), 'Pegawai has no HRIS access by default');
SELECT ok(NOT private.has_module_access('cooperative'), 'Pegawai has no Cooperative access by default');
SELECT ok(NOT private.has_module_access('laundry'), 'Pegawai has no Laundry access by default');
SELECT ok(NOT private.has_module_access('donation'), 'Pegawai has no Donation access by default');
SELECT throws_ok(
  $$SELECT public.hris_assert_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501',
  'Izin SDM tenant diperlukan',
  'HRIS guard denies Pegawai until an explicit HRIS grant exists'
);
SELECT throws_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501',
  'Laundry module access required',
  'Laundry mutation guard denies Pegawai until an explicit module grant exists'
);

UPDATE public.profiles
SET module_permissions = '{"hris":true,"cooperative":true,"laundry":true,"donation":true}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';

SELECT ok(private.has_module_access('hris'), 'explicit HRIS grant enables only that assigned module');
SELECT ok(private.has_module_access('cooperative'), 'explicit Cooperative grant is accepted');
SELECT ok(private.has_module_access('laundry'), 'explicit Laundry grant is accepted');
SELECT ok(private.has_module_access('donation'), 'explicit Donation grant is accepted');
SELECT lives_ok(
  $$SELECT public.hris_assert_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'HRIS guard accepts an explicitly assigned Pegawai'
);
SELECT lives_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'Laundry mutation guard accepts an explicitly assigned Pegawai'
);

UPDATE public.profiles
SET module_permissions = '{"finance":true,"settings":true}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';

SELECT ok(NOT private.has_module_access('finance'), 'an explicit out-of-ceiling Finance grant is denied');
SELECT ok(NOT private.has_module_access('settings'), 'an explicit platform Settings grant is denied');

UPDATE public.profiles
SET module_permissions = '{"hris":"true"}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT ok(NOT private.has_module_access('hris'), 'a non-boolean module grant fails closed');

UPDATE public.profiles
SET role = 'admin', module_permissions = '{}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT ok(private.has_module_access('hris'), 'Admin role-baseline access remains intact when no override exists');

UPDATE public.profiles
SET role = 'pegawai', status = 'suspended', module_permissions = '{"hris":true}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT ok(NOT private.has_module_access('hris'), 'a suspended profile cannot use an assigned module');

UPDATE public.profiles
SET status = 'active'
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
UPDATE public.tenants
SET status = 'suspended'
WHERE id = 'e1000000-0000-4000-8000-000000000001';
SELECT ok(NOT private.has_module_access('hris'), 'a suspended tenant cannot use an assigned module');

SELECT ok(has_function_privilege('authenticated', 'private.has_module_access(text)', 'EXECUTE'), 'authenticated can use the RLS helper');
SELECT ok(NOT has_function_privilege('anon', 'private.has_module_access(text)', 'EXECUTE'), 'anon cannot execute the RLS helper');
SELECT ok(NOT has_function_privilege('service_role', 'private.has_module_access(text)', 'EXECUTE'), 'service_role cannot execute the RLS helper directly');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'private'
    AND p.proname = 'has_module_access'
    AND p.prosecdef
    AND p.proconfig @> ARRAY['search_path=pg_catalog, public']
), 'RLS helper is SECURITY DEFINER with a fixed search path');

SELECT * FROM finish();
ROLLBACK;
