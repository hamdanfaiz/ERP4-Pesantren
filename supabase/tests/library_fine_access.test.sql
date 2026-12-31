BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(33);

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.library_fine_policies'::regclass),
  'library fine policies enable RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid = 'public.library_fine_policies'::regclass),
  'library fine policies force RLS');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.library_fine_assessments'::regclass),
  'library fine assessments enable RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid = 'public.library_fine_assessments'::regclass),
  'library fine assessments force RLS');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.library_fine_events'::regclass),
  'library fine events enable RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid = 'public.library_fine_events'::regclass),
  'library fine events force RLS');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.library_fine_write_requests'::regclass),
  'library fine write requests enable RLS');
SELECT ok((SELECT relforcerowsecurity FROM pg_class WHERE oid = 'public.library_fine_write_requests'::regclass),
  'library fine write requests force RLS');

SELECT ok(NOT has_table_privilege('anon', 'public.library_fine_policies', 'SELECT'), 'anon cannot read fine policies');
SELECT ok(NOT has_table_privilege('anon', 'public.library_fine_assessments', 'SELECT'), 'anon cannot read fine assessments');
SELECT ok(NOT has_table_privilege('anon', 'public.library_fine_events', 'SELECT'), 'anon cannot read fine events');
SELECT ok(NOT has_table_privilege('anon', 'public.library_fine_write_requests', 'SELECT'), 'anon cannot read fine write requests');
SELECT ok(NOT has_table_privilege('authenticated', 'public.library_fine_policies', 'SELECT'), 'authenticated cannot read fine policies directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.library_fine_assessments', 'SELECT'), 'authenticated cannot read fine assessments directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.library_fine_events', 'SELECT'), 'authenticated cannot read fine events directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.library_fine_write_requests', 'SELECT'), 'authenticated cannot read fine write requests directly');

SELECT ok(has_table_privilege('service_role', 'public.library_fine_policies', 'SELECT'), 'server can read fine policies');
SELECT ok(has_table_privilege('service_role', 'public.library_fine_assessments', 'SELECT'), 'server can read fine assessments');
SELECT ok(has_table_privilege('service_role', 'public.library_fine_events', 'SELECT'), 'server can read fine events');
SELECT ok(has_table_privilege('service_role', 'public.library_fine_write_requests', 'SELECT'), 'server can read fine idempotency requests');
SELECT ok(NOT has_table_privilege('service_role', 'public.library_fine_events', 'UPDATE'), 'fine events are append-only for the application role');
SELECT ok(NOT has_table_privilege('service_role', 'public.library_fine_events', 'DELETE'), 'fine events cannot be deleted by the application role');
SELECT ok(NOT has_table_privilege('service_role', 'public.library_fine_write_requests', 'UPDATE'), 'fine idempotency requests cannot be rewritten by the application role');
SELECT ok(NOT has_table_privilege('service_role', 'public.library_fine_write_requests', 'DELETE'), 'fine idempotency requests cannot be deleted by the application role');

SELECT ok(NOT has_function_privilege('anon', 'public.save_tenant_library_fine_policy(uuid,uuid,text,boolean,uuid,numeric,integer,numeric,bigint)', 'EXECUTE'),
  'anonymous callers cannot change fine policy');
SELECT ok(NOT has_function_privilege('authenticated', 'public.save_tenant_library_fine_policy(uuid,uuid,text,boolean,uuid,numeric,integer,numeric,bigint)', 'EXECUTE'),
  'authenticated callers cannot change fine policy directly');
SELECT ok(has_function_privilege('service_role', 'public.save_tenant_library_fine_policy(uuid,uuid,text,boolean,uuid,numeric,integer,numeric,bigint)', 'EXECUTE'),
  'server can change fine policy through the checked RPC');
SELECT ok(NOT has_function_privilege('anon', 'public.issue_tenant_library_fine(uuid,uuid,uuid,text,uuid)', 'EXECUTE'),
  'anonymous callers cannot issue library fines');
SELECT ok(NOT has_function_privilege('authenticated', 'public.issue_tenant_library_fine(uuid,uuid,uuid,text,uuid)', 'EXECUTE'),
  'authenticated callers cannot issue library fines directly');
SELECT ok(has_function_privilege('service_role', 'public.issue_tenant_library_fine(uuid,uuid,uuid,text,uuid)', 'EXECUTE'),
  'server can issue fines through the checked Finance RPC');
SELECT ok(NOT has_function_privilege('anon', 'public.waive_tenant_library_fine(uuid,uuid,uuid,text,text,uuid)', 'EXECUTE'),
  'anonymous callers cannot waive library fines');
SELECT ok(NOT has_function_privilege('authenticated', 'public.waive_tenant_library_fine(uuid,uuid,uuid,text,text,uuid)', 'EXECUTE'),
  'authenticated callers cannot waive library fines directly');
SELECT ok(has_function_privilege('service_role', 'public.waive_tenant_library_fine(uuid,uuid,uuid,text,text,uuid)', 'EXECUTE'),
  'server can waive fines through the checked RPC');

SELECT * FROM finish();
ROLLBACK;
