-- Bind gateway references to the same tenant as the payment intent.
BEGIN;
ALTER TABLE public.finance_gateway_intents
  DROP CONSTRAINT finance_gateway_intents_bill_id_fkey,
  ADD CONSTRAINT finance_gateway_intents_tenant_bill_fkey
    FOREIGN KEY (tenant_id,bill_id) REFERENCES public.finance_bills(tenant_id,id) ON DELETE RESTRICT,
  ADD CONSTRAINT finance_gateway_intents_tenant_actor_fkey
    FOREIGN KEY (tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT;
COMMIT;
