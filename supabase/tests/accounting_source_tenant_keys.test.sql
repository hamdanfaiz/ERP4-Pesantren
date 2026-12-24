BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(5);
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
   WHERE conname IN ('accounting_expense_links_ledger_scope_fk',
     'accounting_expense_links_expense_scope_fk','accounting_expense_links_rule_scope_fk',
     'accounting_cooperative_links_ledger_scope_fk','accounting_cooperative_links_rule_scope_fk')
     AND contype='f' AND convalidated AND cardinality(conkey)=cardinality(confkey)
     AND cardinality(conkey)>=2),
  5, 'Operational source links have validated composite tenant keys'
);
SELECT is(
  (SELECT count(*)::int FROM pg_constraint
   WHERE conname IN ('accounting_expense_links_rule_scope_fk','accounting_cooperative_links_rule_scope_fk')
     AND cardinality(conkey)=3 AND cardinality(confkey)=3),
  2, 'Rule links also bind the accounting entity'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_class idx
    JOIN pg_namespace ns ON ns.oid = idx.relnamespace
    WHERE ns.nspname = 'public'
      AND idx.relname = 'accounting_finance_expenses_tenant_id_idx'
  ), 'Redundant finance_expenses tenant index is removed'
);
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.finance_expenses'::regclass
      AND c.conname = 'finance_expenses_tenant_id_id_key'
      AND c.contype = 'u'
      AND c.convalidated
  ), 'Canonical finance_expenses tenant key constraint remains'
);
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_constraint fk
    JOIN pg_constraint uq ON uq.conrelid = 'public.finance_expenses'::regclass
      AND uq.conname = 'finance_expenses_tenant_id_id_key'
      AND uq.contype = 'u'
    WHERE fk.conrelid = 'public.accounting_expense_links'::regclass
      AND fk.conname = 'accounting_expense_links_expense_scope_fk'
      AND fk.confrelid = 'public.finance_expenses'::regclass
      AND fk.contype = 'f'
      AND fk.convalidated
      AND fk.confkey = uq.conkey
  ), 'Expense link still references the canonical tenant-scoped key'
);
SELECT * FROM finish();
ROLLBACK;
