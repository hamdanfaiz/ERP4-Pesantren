BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(2);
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
SELECT * FROM finish();
ROLLBACK;
