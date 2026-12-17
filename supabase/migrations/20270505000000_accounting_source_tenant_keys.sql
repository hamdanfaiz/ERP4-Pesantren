-- Keep operational source references inside their tenant and accounting entity.
-- Validate existing links before removing the older single-column constraints.
BEGIN;
CREATE UNIQUE INDEX accounting_finance_ledger_tenant_id_idx ON public.finance_ledger(tenant_id,id);
CREATE UNIQUE INDEX accounting_finance_expenses_tenant_id_idx ON public.finance_expenses(tenant_id,id);
CREATE UNIQUE INDEX accounting_expense_rules_scope_id_idx ON public.accounting_expense_rules(tenant_id,entity_id,id);
CREATE UNIQUE INDEX accounting_cooperative_rules_scope_id_idx ON public.accounting_cooperative_rules(tenant_id,entity_id,id);

ALTER TABLE public.accounting_expense_links
  ADD CONSTRAINT accounting_expense_links_ledger_scope_fk FOREIGN KEY (tenant_id,ledger_id)
    REFERENCES public.finance_ledger(tenant_id,id) NOT VALID,
  ADD CONSTRAINT accounting_expense_links_expense_scope_fk FOREIGN KEY (tenant_id,expense_id)
    REFERENCES public.finance_expenses(tenant_id,id) NOT VALID,
  ADD CONSTRAINT accounting_expense_links_rule_scope_fk FOREIGN KEY (tenant_id,entity_id,rule_id)
    REFERENCES public.accounting_expense_rules(tenant_id,entity_id,id) NOT VALID;
ALTER TABLE public.accounting_cooperative_links
  ADD CONSTRAINT accounting_cooperative_links_ledger_scope_fk FOREIGN KEY (tenant_id,ledger_id)
    REFERENCES public.finance_ledger(tenant_id,id) NOT VALID,
  ADD CONSTRAINT accounting_cooperative_links_rule_scope_fk FOREIGN KEY (tenant_id,entity_id,rule_id)
    REFERENCES public.accounting_cooperative_rules(tenant_id,entity_id,id) NOT VALID;
ALTER TABLE public.accounting_expense_links
  VALIDATE CONSTRAINT accounting_expense_links_ledger_scope_fk,
  VALIDATE CONSTRAINT accounting_expense_links_expense_scope_fk,
  VALIDATE CONSTRAINT accounting_expense_links_rule_scope_fk;
ALTER TABLE public.accounting_cooperative_links
  VALIDATE CONSTRAINT accounting_cooperative_links_ledger_scope_fk,
  VALIDATE CONSTRAINT accounting_cooperative_links_rule_scope_fk;
ALTER TABLE public.accounting_expense_links
  DROP CONSTRAINT accounting_expense_links_ledger_id_fkey,
  DROP CONSTRAINT accounting_expense_links_expense_id_fkey,
  DROP CONSTRAINT accounting_expense_links_rule_id_fkey;
ALTER TABLE public.accounting_cooperative_links
  DROP CONSTRAINT accounting_cooperative_links_ledger_id_fkey,
  DROP CONSTRAINT accounting_cooperative_links_rule_id_fkey;
COMMIT;
