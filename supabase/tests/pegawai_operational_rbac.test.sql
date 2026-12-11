-- Regression coverage for the default-deny operational Pegawai role.
-- Uses only synthetic records; pgTAP's test transaction rolls them back.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(70);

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
SELECT throws_ok(
  $$SELECT public.assert_cooperative_actor('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011',false)$$,
  '42501',
  'Cooperative module access required',
  'Cooperative mutation guard denies Pegawai until an explicit module grant exists'
);
SELECT throws_ok(
  $$SELECT public.assert_donation_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501',
  'Donation module access required',
  'Donation mutation guard denies Pegawai until an explicit module grant exists'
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
SELECT lives_ok(
  $$SELECT public.assert_cooperative_actor('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011',false)$$,
  'Cooperative mutation guard accepts an explicitly assigned Pegawai'
);
SELECT throws_ok(
  $$SELECT public.assert_cooperative_actor('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011',true)$$,
  '42501',
  'Finance module access required for wallet top-up',
  'Pegawai cannot use finance-requiring wallet operations'
);
SELECT lives_ok(
  $$SELECT public.assert_donation_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'Donation mutation guard accepts an explicitly assigned Pegawai'
);

UPDATE public.profiles
SET module_permissions = '{"cooperative":null,"donation":"true"}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_cooperative_actor('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011',false)$$,
  '42501', 'Cooperative module access required',
  'Cooperative guard rejects a null module grant'
);
SELECT throws_ok(
  $$SELECT public.assert_donation_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Donation module access required',
  'Donation guard rejects a non-boolean module grant'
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
SELECT lives_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'Admin role baseline permits Laundry when no override exists'
);
SELECT lives_ok(
  $$SELECT public.assert_facility_booking_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'Admin role baseline permits facility bookings when no override exists'
);
SELECT lives_ok(
  $$SELECT public.assert_cooperative_actor('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011',false)$$,
  'Admin role baseline permits Cooperative when no override exists'
);
SELECT lives_ok(
  $$SELECT public.assert_donation_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'Admin role baseline permits Donation when no override exists'
);

UPDATE public.profiles
SET module_permissions = '{"cooperative":false,"donation":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_cooperative_actor('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011',false)$$,
  '42501', 'Cooperative module access required',
  'Admin explicit Cooperative denial is enforced by the mutation guard'
);
SELECT throws_ok(
  $$SELECT public.assert_donation_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Donation module access required',
  'Admin explicit Donation denial is enforced by the mutation guard'
);

UPDATE public.profiles SET module_permissions = '{"laundry":null}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Laundry module access required',
  'Laundry guard rejects an explicit JSON null override'
);

UPDATE public.profiles SET module_permissions = '{"laundry":"true"}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Laundry module access required',
  'Laundry guard rejects a non-boolean override'
);

UPDATE public.profiles SET module_permissions = '{"laundry":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Laundry module access required',
  'Laundry guard respects an explicit boolean denial'
);

UPDATE public.profiles SET module_permissions = '{"laundry":true}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT lives_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'Laundry guard accepts an explicit boolean grant'
);

UPDATE public.profiles SET module_permissions = '{"ga":null,"boarding":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_facility_booking_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Facility booking permission required',
  'facility guard rejects explicit null and false denials on both owning modules'
);

UPDATE public.profiles SET module_permissions = '{"ga":false,"boarding":null}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_facility_booking_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Facility booking permission required',
  'facility guard rejects explicit false and null denials on both owning modules'
);

UPDATE public.profiles SET module_permissions = '{"ga":"true","boarding":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_facility_booking_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Facility booking permission required',
  'facility guard treats a malformed explicit value as a denial'
);

UPDATE public.profiles SET module_permissions = '{"ga":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT lives_ok(
  $$SELECT public.assert_facility_booking_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'facility guard inherits the other owning module when it is not overridden'
);

UPDATE public.profiles SET module_permissions = '{"ga":true,"boarding":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT lives_ok(
  $$SELECT public.assert_facility_booking_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'facility guard accepts an explicit grant for either owning module'
);

UPDATE public.profiles
SET role = 'super_admin', module_permissions = '{"laundry":false,"ga":null,"boarding":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT lives_ok(
  $$SELECT public.assert_tenant_laundry_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'SuperAdmin baseline bypasses tenant module overrides for Laundry'
);
SELECT lives_ok(
  $$SELECT public.assert_facility_booking_admin('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'SuperAdmin baseline bypasses tenant module overrides for facility bookings'
);

UPDATE public.profiles
SET role = 'admin', module_permissions = '{"healthcare":false,"ga":false,"marketplace":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.manage_healthcare_record('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011','{}'::jsonb)$$,
  '42501', 'Healthcare access denied',
  'Admin explicit Healthcare denial remains enforced'
);
SELECT throws_ok(
  $$SELECT public.manage_ga_facility('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011','{}'::jsonb)$$,
  '42501', 'General Affairs permission required',
  'Admin explicit General Affairs denial remains enforced'
);
SELECT throws_ok(
  $$SELECT public.assert_marketplace_writer('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Marketplace permission required',
  'Admin explicit Marketplace denial remains enforced'
);

UPDATE public.profiles
SET role = 'super_admin', module_permissions = '{"healthcare":false,"ga":false,"marketplace":false}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.manage_healthcare_record('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011','{}'::jsonb)$$,
  '23503', 'Student roster record is required',
  'SuperAdmin passes the Healthcare override gate and reaches record validation'
);
SELECT throws_ok(
  $$SELECT public.manage_ga_facility('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011','{}'::jsonb)$$,
  '22023', 'Request ID required',
  'SuperAdmin passes the General Affairs override gate and reaches request validation'
);
SELECT lives_ok(
  $$SELECT public.assert_marketplace_writer('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  'SuperAdmin Marketplace access ignores a tenant module override'
);
SELECT throws_ok(
  $$SELECT public.manage_marketplace_product_pre_payload_guard('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011','{}'::jsonb)$$,
  '22023', 'Request ID required',
  'SuperAdmin passes the Marketplace writer gate and reaches request validation'
);

UPDATE public.profiles
SET role = 'pegawai', module_permissions = '{"marketplace":true}'::jsonb
WHERE user_id = 'e1000000-0000-4000-8000-000000000011';
SELECT throws_ok(
  $$SELECT public.assert_marketplace_writer('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000011')$$,
  '42501', 'Marketplace permission required',
  'SuperAdmin bypass does not widen Marketplace access to Pegawai'
);

SELECT ok(NOT has_function_privilege('anon', 'public.assert_tenant_laundry_admin(uuid,uuid)', 'EXECUTE'), 'anon cannot execute the Laundry guard');
SELECT ok(NOT has_function_privilege('authenticated', 'public.assert_tenant_laundry_admin(uuid,uuid)', 'EXECUTE'), 'authenticated cannot execute the Laundry guard directly');
SELECT ok(has_function_privilege('service_role', 'public.assert_tenant_laundry_admin(uuid,uuid)', 'EXECUTE'), 'service_role can execute the Laundry guard');
SELECT ok(NOT has_function_privilege('anon', 'public.assert_cooperative_actor(uuid,uuid,boolean)', 'EXECUTE'), 'anon cannot execute the Cooperative guard');
SELECT ok(NOT has_function_privilege('authenticated', 'public.assert_cooperative_actor(uuid,uuid,boolean)', 'EXECUTE'), 'authenticated cannot execute the Cooperative guard directly');
SELECT ok(has_function_privilege('service_role', 'public.assert_cooperative_actor(uuid,uuid,boolean)', 'EXECUTE'), 'service_role can execute the Cooperative guard');
SELECT ok(NOT has_function_privilege('anon', 'public.assert_donation_admin(uuid,uuid)', 'EXECUTE'), 'anon cannot execute the Donation guard');
SELECT ok(NOT has_function_privilege('authenticated', 'public.assert_donation_admin(uuid,uuid)', 'EXECUTE'), 'authenticated cannot execute the Donation guard directly');
SELECT ok(NOT has_function_privilege('service_role', 'public.assert_donation_admin(uuid,uuid)', 'EXECUTE'), 'service_role calls the Donation guard only through its protected mutation functions');
SELECT ok(NOT has_function_privilege('anon', 'public.assert_facility_booking_admin(uuid,uuid)', 'EXECUTE'), 'anon cannot execute the facility booking guard');
SELECT ok(NOT has_function_privilege('authenticated', 'public.assert_facility_booking_admin(uuid,uuid)', 'EXECUTE'), 'authenticated cannot execute the facility booking guard directly');
SELECT ok(has_function_privilege('service_role', 'public.assert_facility_booking_admin(uuid,uuid)', 'EXECUTE'), 'service_role can execute the facility booking guard');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_proc p
  WHERE p.oid = 'public.assert_tenant_laundry_admin(uuid,uuid)'::regprocedure
    AND p.prosecdef
    AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp']
), 'Laundry guard is SECURITY DEFINER with a fixed search_path');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_proc p
  WHERE p.oid = 'public.assert_facility_booking_admin(uuid,uuid)'::regprocedure
    AND p.prosecdef
    AND p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp']
), 'facility booking guard is SECURITY DEFINER with a fixed search_path');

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
