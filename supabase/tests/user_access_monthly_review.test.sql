-- Tenant isolation, role enforcement, idempotency and append-only access attestations.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO public.tenants (id, slug, name, status) VALUES
  ('e9300000-0000-4000-8000-000000000001','user-access-review-a','User Access Review A','active'),
  ('e9300000-0000-4000-8000-000000000002','user-access-review-b','User Access Review B','active');

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at) VALUES
  ('e9300000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','access-review-admin-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9300000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','access-review-staff-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9300000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','access-review-suspended-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9300000-0000-4000-8000-000000000014','00000000-0000-0000-0000-000000000000','authenticated','authenticated','access-review-denied-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9300000-0000-4000-8000-000000000015','00000000-0000-0000-0000-000000000000','authenticated','authenticated','access-review-student-a@test.invalid','',now(),'{}','{}',now(),now()),
  ('e9300000-0000-4000-8000-000000000016','00000000-0000-0000-0000-000000000000','authenticated','authenticated','access-review-admin-b@test.invalid','',now(),'{}','{}',now(),now());

INSERT INTO public.profiles (user_id, tenant_id, email, display_name, role, status, module_permissions) VALUES
  ('e9300000-0000-4000-8000-000000000011','e9300000-0000-4000-8000-000000000001','access-review-admin-a@test.invalid','Admin Review A','admin','active','{"users":true}'),
  ('e9300000-0000-4000-8000-000000000012','e9300000-0000-4000-8000-000000000001','access-review-staff-a@test.invalid','Pegawai Review A','ustadz','active','{"users":false}'),
  ('e9300000-0000-4000-8000-000000000013','e9300000-0000-4000-8000-000000000001','access-review-suspended-a@test.invalid','Akun Nonaktif Review A','pegawai','suspended','{}'),
  ('e9300000-0000-4000-8000-000000000014','e9300000-0000-4000-8000-000000000001','access-review-denied-a@test.invalid','Admin Ditolak Review A','admin','active','{"users":true,"users.action.manage-access":false}'),
  ('e9300000-0000-4000-8000-000000000015','e9300000-0000-4000-8000-000000000001','access-review-student-a@test.invalid','Santri Review A','santri','active','{}'),
  ('e9300000-0000-4000-8000-000000000016','e9300000-0000-4000-8000-000000000002','access-review-admin-b@test.invalid','Admin Review B','admin','active','{}');

SELECT ok(NOT has_table_privilege('anon','public.user_access_monthly_review_events','SELECT'), 'anonymous cannot read access review events');
SELECT ok(NOT has_table_privilege('authenticated','public.user_access_monthly_review_events','SELECT'), 'browser cannot read access review events directly');
SELECT ok(has_table_privilege('service_role','public.user_access_monthly_review_events','SELECT'), 'trusted backend can read protected review events');
SELECT ok(has_table_privilege('service_role','public.user_access_monthly_review_events','INSERT'), 'trusted backend can append protected review events');
SELECT ok(NOT has_table_privilege('service_role','public.user_access_monthly_review_events','UPDATE'), 'service role cannot rewrite an attestation');
SELECT ok(NOT has_table_privilege('service_role','public.user_access_monthly_review_events','DELETE'), 'service role cannot delete an attestation');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.user_access_monthly_review_events'::regclass), 'review event table enables RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid='public.user_access_monthly_review_events'::regclass), 'review event table forces RLS');
SELECT ok(NOT has_function_privilege('anon','public.get_user_access_monthly_review_state(uuid,uuid,text)','EXECUTE'), 'anonymous cannot invoke the review snapshot');
SELECT ok(NOT has_function_privilege('authenticated','public.get_user_access_monthly_review_state(uuid,uuid,text)','EXECUTE'), 'browser cannot invoke the review snapshot directly');
SELECT ok(has_function_privilege('service_role','public.get_user_access_monthly_review_state(uuid,uuid,text)','EXECUTE'), 'trusted backend can invoke the authorized review snapshot');
SELECT ok(NOT has_function_privilege('authenticated','public.record_user_access_monthly_review(uuid,uuid,text,text)','EXECUTE'), 'browser cannot record an attestation directly');
SELECT ok(has_function_privilege('service_role','public.record_user_access_monthly_review(uuid,uuid,text,text)','EXECUTE'), 'trusted backend can record an authorized attestation');

SET LOCAL ROLE service_role;
CREATE TEMP TABLE access_review_initial_state AS
SELECT public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000011','admin'
) AS state;
SELECT is((SELECT (state->>'profileCount')::INTEGER FROM access_review_initial_state), 5, 'snapshot counts only profiles in the current tenant');
SELECT is((SELECT (state->>'activeProfileCount')::INTEGER FROM access_review_initial_state), 4, 'snapshot counts active profiles');
SELECT is((SELECT (state->>'inactiveProfileCount')::INTEGER FROM access_review_initial_state), 1, 'snapshot counts non-active profiles');
SELECT ok(NOT ((SELECT state FROM access_review_initial_state) ? 'profiles'), 'snapshot does not return account rows');
SELECT ok(NOT ((SELECT state FROM access_review_initial_state) ? 'emails'), 'snapshot does not return email values');
SELECT ok(NOT ((SELECT state FROM access_review_initial_state) ? 'permissions'), 'snapshot does not return permission payloads');

CREATE TEMP TABLE access_review_first_write AS
SELECT public.record_user_access_monthly_review(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000011','admin',
  (SELECT state->>'snapshotSha256' FROM access_review_initial_state)
) AS result;
SELECT is((SELECT result->>'success' FROM access_review_first_write), 'true', 'authorized Admin can record an access attestation');
SELECT is((SELECT result->>'alreadyApplied' FROM access_review_first_write), 'false', 'first matching attestation is newly recorded');
SELECT is(jsonb_array_length(public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000011','admin')->'history'), 1,
  'tenant history includes the recorded attestation');
SELECT is(jsonb_array_length(public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000002','e9300000-0000-4000-8000-000000000016','admin')->'history'), 0,
  'another tenant cannot see the review history');
SELECT is((public.record_user_access_monthly_review(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000011','admin',
  (SELECT state->>'snapshotSha256' FROM access_review_initial_state)
)->>'alreadyApplied'), 'true', 'same-month retry is idempotent');

SELECT throws_ok($$SELECT public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000016','admin')$$,
  '42501','User access review permission denied','cross-tenant actor cannot inspect another tenant');
SELECT throws_ok($$SELECT public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000015','santri')$$,
  '42501','User access review permission denied','non-admin roles cannot inspect account access reviews');
SELECT throws_ok($$SELECT public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000014','admin')$$,
  '42501','User access review permission denied','explicitly denied access-management permission is honored');
SELECT throws_ok($q$SELECT public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000013','pegawai')$q$,
  '42501','User access review permission denied','inactive reviewers cannot create or inspect access reviews');

RESET ROLE;
UPDATE public.profiles SET role = 'super_admin', module_permissions = '{"users":false}'::JSONB
WHERE user_id = 'e9300000-0000-4000-8000-000000000014';
SET LOCAL ROLE service_role;
SELECT ok((public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000014','super_admin')->>'profileCount')::INTEGER = 5,
  'SuperAdmin baseline cannot be reduced by stale module overrides');

RESET ROLE;
UPDATE public.profiles SET role = 'admin', module_permissions = '{"users":null}'::JSONB
WHERE user_id = 'e9300000-0000-4000-8000-000000000014';
SET LOCAL ROLE service_role;
SELECT throws_ok($q$SELECT public.get_user_access_monthly_review_state(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000014','admin')$q$,
  '42501','User access review permission denied','explicitly null module permission fails closed');

RESET ROLE;
UPDATE public.profiles SET module_permissions = module_permissions || '{"users.field.module-access":false}'::JSONB
WHERE user_id = 'e9300000-0000-4000-8000-000000000012';
SET LOCAL ROLE service_role;
SELECT throws_ok($$SELECT public.record_user_access_monthly_review(
  'e9300000-0000-4000-8000-000000000001','e9300000-0000-4000-8000-000000000011','admin',
  (SELECT state->>'snapshotSha256' FROM access_review_initial_state))$$,
  '40001','Access changed since review preview; refresh before confirming','stale snapshot cannot be attested after account access changes');

RESET ROLE;
SELECT throws_ok($$UPDATE public.user_access_monthly_review_events SET reviewer_role='super_admin'$$,
  '42501','Monthly user access review events are append-only','review attestations cannot be rewritten');
SELECT throws_ok($$DELETE FROM public.user_access_monthly_review_events$$,
  '42501','Monthly user access review events are append-only','review attestations cannot be deleted');
SELECT throws_ok($$TRUNCATE public.user_access_monthly_review_events$$,
  '42501','Monthly user access review events are append-only','review attestations cannot be truncated');

SELECT * FROM finish();
ROLLBACK;

