-- PTSAS security catalog metadata only. Confirm target and run in a read-only
-- transaction with a short statement timeout. No application rows are read.
WITH public_tables AS (
  SELECT c.oid, c.relrowsecurity, c.relforcerowsecurity
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
), without_policy AS (
  SELECT t.oid FROM public_tables t
  WHERE t.relrowsecurity AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = t.oid
  )
), helpers AS (
  SELECT p.oid::regprocedure::text AS signature, p.prosecdef AS security_definer,
    p.proconfig AS settings, md5(p.prosrc) AS source_md5,
    has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname IN (
    'current_app_role', 'current_tenant_id', 'has_module_access',
    'is_tenant_admin', 'erp4_ppdb_update_updated_at_column'
  )
), inspected_indexes AS (
  SELECT c.relname AS name, i.indisvalid AS valid, i.indisunique AS unique_index,
    i.indrelid::regclass::text AS table_name,
    pg_get_indexdef(i.indexrelid, 1, true) AS key_1,
    pg_get_indexdef(i.indexrelid, 2, true) AS key_2,
    pg_get_expr(i.indpred, i.indrelid) AS predicate,
    EXISTS (SELECT 1 FROM pg_catalog.pg_constraint k WHERE k.conindid = i.indexrelid) AS constraint_backed
  FROM pg_catalog.pg_index i
  JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname IN (
    'document_records_tenant_document_number_uq',
    'document_records_tenant_number_normalized_uq'
  )
)
SELECT jsonb_build_object(
  'public_tables', (SELECT count(*) FROM public_tables),
  'rls_enabled', (SELECT count(*) FROM public_tables WHERE relrowsecurity),
  'rls_forced', (SELECT count(*) FROM public_tables WHERE relforcerowsecurity),
  'rls_without_policy', (SELECT count(*) FROM without_policy),
  'without_policy_anon_select', (SELECT count(*) FROM without_policy WHERE has_table_privilege('anon', oid, 'SELECT')),
  'without_policy_authenticated_select', (SELECT count(*) FROM without_policy WHERE has_table_privilege('authenticated', oid, 'SELECT')),
  'anon_schema_create', has_schema_privilege('anon', 'public', 'CREATE'),
  'authenticated_schema_create', has_schema_privilege('authenticated', 'public', 'CREATE'),
  'helpers', (SELECT jsonb_agg(to_jsonb(h) ORDER BY signature) FROM helpers h),
  'indexes', (SELECT jsonb_agg(to_jsonb(i) ORDER BY name) FROM inspected_indexes i)
) AS security_catalog;
