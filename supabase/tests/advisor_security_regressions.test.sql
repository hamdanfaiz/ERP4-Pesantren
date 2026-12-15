-- Guard the specific advisor findings observed in Production.
-- Run only against the freshly migrated local Supabase database in CI.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(6);

SELECT is(
  (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'private' AND p.proname IN
     ('current_app_role', 'current_tenant_id', 'has_module_access', 'is_tenant_admin')
     AND p.prosecdef),
  4, 'authorization helpers reside in private'
);
SELECT is(
  (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname IN
     ('current_app_role', 'current_tenant_id', 'has_module_access', 'is_tenant_admin')),
  0, 'authorization helpers are not exposed as public RPCs'
);
SELECT is(
  (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'private' AND p.proname IN
     ('current_app_role', 'current_tenant_id', 'has_module_access', 'is_tenant_admin')
     AND (NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
       OR has_function_privilege('anon', p.oid, 'EXECUTE')
       OR (p.proconfig @> ARRAY['search_path=pg_catalog, public']) IS DISTINCT FROM TRUE)),
  0, 'private helpers restrict execution and pin search_path'
);
SELECT ok(
  (SELECT p.proconfig @> ARRAY['search_path=pg_catalog'] FROM pg_proc p
   WHERE p.oid = to_regprocedure('public.erp4_ppdb_update_updated_at_column()')),
  'PPDB timestamp trigger pins search_path'
);
SELECT is(
  (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public'
   AND (tablename, policyname) IN (
     ('user_profiles', 'user_profiles_select_own'),
     ('tenants', 'tenants_select_current_tenant'),
     ('profiles', 'profiles_select_self_or_tenant_admin'),
     ('candidates', 'candidates_select_ppdb_admin'),
     ('candidate_documents', 'candidate_documents_select_ppdb_admin'))
   AND qual ~* 'SELECT'),
  5, 'caller context is evaluated through subqueries in profile and PPDB policies'
);
SELECT ok(
  to_regclass('public.document_records_tenant_document_number_uq') IS NULL
  AND EXISTS (SELECT 1 FROM pg_index
    WHERE indexrelid = to_regclass('public.document_records_tenant_number_normalized_uq')
      AND indisunique AND indisvalid),
  'document numbers retain one valid normalized unique index'
);
SELECT * FROM finish();
ROLLBACK;
