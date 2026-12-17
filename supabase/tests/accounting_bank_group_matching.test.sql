BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path=public,extensions;
SELECT plan(5);
SELECT ok((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
  WHERE oid='public.accounting_bank_match_lines'::regclass), 'Bank match links require RLS');
SELECT ok(NOT has_table_privilege('authenticated','public.accounting_bank_match_lines','SELECT')
  AND NOT has_table_privilege('anon','public.accounting_bank_match_lines','SELECT'), 'Bank links are private');
SELECT ok(NOT has_function_privilege('authenticated','public.accounting_bank_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE')
  AND has_function_privilege('service_role','public.accounting_bank_mutate(uuid,uuid,text,uuid,jsonb)','EXECUTE'),
  'Only service role can execute bank mutation');
SELECT ok(NOT has_function_privilege('service_role','public.accounting_bank_mutate_single(uuid,uuid,text,uuid,jsonb)','EXECUTE'),
  'Legacy mutation cannot bypass the wrapper');
SELECT is((SELECT count(*)::int FROM pg_constraint WHERE conrelid='public.accounting_bank_match_lines'::regclass
  AND contype='f' AND convalidated),2,'Bank and journal links have validated foreign keys');
SELECT * FROM finish();
ROLLBACK;
