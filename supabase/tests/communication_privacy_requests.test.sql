BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();
INSERT INTO public.tenants(id,slug,name,status) VALUES
 ('a8420000-0000-4000-8000-000000000001','privacy-test-a','Privacy A','active'),
 ('a8420000-0000-4000-8000-000000000002','privacy-test-b','Privacy B','active');
INSERT INTO auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) VALUES
 ('a8420000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','privacy-admin@test.invalid','',now(),'{}','{}',now(),now()),
 ('a8420000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','privacy-teacher@test.invalid','',now(),'{}','{}',now(),now()),
 ('a8420000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000000','authenticated','authenticated','privacy-foreign@test.invalid','',now(),'{}','{}',now(),now());
INSERT INTO public.profiles(user_id,tenant_id,email,display_name,role,status) VALUES
 ('a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000001','privacy-admin@test.invalid','Admin Uji','admin','active'),
 ('a8420000-0000-4000-8000-000000000012','a8420000-0000-4000-8000-000000000001','privacy-teacher@test.invalid','Ustadz Uji','ustadz','active'),
 ('a8420000-0000-4000-8000-000000000013','a8420000-0000-4000-8000-000000000002','privacy-foreign@test.invalid','Admin B','admin','active');
SELECT ok((SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class
 WHERE oid IN ('public.communication_privacy_requests'::regclass,'public.communication_privacy_request_events'::regclass)), 'RLS forced');
SELECT ok(NOT has_table_privilege('authenticated','public.communication_privacy_requests','SELECT'), 'no client table access');
SELECT ok(NOT has_function_privilege('authenticated','public.record_communication_privacy_request(uuid,uuid,uuid,text,text,uuid,text)','EXECUTE'), 'no client RPC access');
SELECT throws_ok($$SELECT public.record_communication_privacy_request(
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000012','a8420000-0000-4000-8000-000000000021','CASE-001','access',NULL,NULL)$$,
 '42501',NULL,'teacher denied');
SELECT throws_ok($$SELECT public.record_communication_privacy_request(
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000013','a8420000-0000-4000-8000-000000000021','CASE-001','access',NULL,NULL)$$,
 '42501',NULL,'foreign actor denied');
CREATE TEMP TABLE privacy_result AS SELECT public.record_communication_privacy_request(
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000021','CASE-001','access',NULL,NULL) AS result;
SELECT is((SELECT result->>'alreadyApplied' FROM privacy_result),'false','created');
SELECT is(public.record_communication_privacy_request(
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000021','CASE-001','access',NULL,NULL)->>'alreadyApplied','true','replay idempotent');
SELECT throws_ok($$SELECT public.record_communication_privacy_request(
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000021','CASE-002','access',NULL,NULL)$$,
 '23505',NULL,'changed replay rejected');
SELECT throws_ok(format('SELECT public.record_communication_privacy_request(%L,%L,%L,NULL,NULL,%L,%L)',
 'a8420000-0000-4000-8000-000000000002','a8420000-0000-4000-8000-000000000013','a8420000-0000-4000-8000-000000000022',
 (SELECT result->>'id' FROM privacy_result),'verified'),'P0002',NULL,'cross tenant request denied');
SELECT throws_ok(format('SELECT public.record_communication_privacy_request(%L,%L,%L,NULL,NULL,%L,%L)',
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000022',
 (SELECT result->>'id' FROM privacy_result),'completed'),'23505',NULL,'cannot skip verification');
SELECT lives_ok(format('SELECT public.record_communication_privacy_request(%L,%L,%L,NULL,NULL,%L,%L)',
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000022',
 (SELECT result->>'id' FROM privacy_result),'verified'),'verify');
SELECT lives_ok(format('SELECT public.record_communication_privacy_request(%L,%L,%L,NULL,NULL,%L,%L)',
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000023',
 (SELECT result->>'id' FROM privacy_result),'in_review'),'review');
SELECT lives_ok(format('SELECT public.record_communication_privacy_request(%L,%L,%L,NULL,NULL,%L,%L)',
 'a8420000-0000-4000-8000-000000000001','a8420000-0000-4000-8000-000000000011','a8420000-0000-4000-8000-000000000024',
 (SELECT result->>'id' FROM privacy_result),'completed'),'complete');
SELECT is((SELECT count(*)::int FROM public.communication_privacy_request_events WHERE tenant_id='a8420000-0000-4000-8000-000000000001'),4,'one event per transition');
SELECT is((SELECT status FROM public.communication_privacy_requests WHERE id=(SELECT (result->>'id')::uuid FROM privacy_result)),'completed','final status saved');
SELECT * FROM finish();
ROLLBACK;
