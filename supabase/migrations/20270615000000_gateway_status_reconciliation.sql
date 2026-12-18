-- Durable, bounded reconciliation of missed provider notifications. Server role only.
BEGIN;
ALTER TABLE public.finance_gateway_intents
  ADD COLUMN next_check_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN check_lease uuid,
  ADD COLUMN check_lease_until timestamptz,
  ADD COLUMN check_failures integer NOT NULL DEFAULT 0 CHECK (check_failures >= 0),
  ADD COLUMN last_checked_at timestamptz;
CREATE INDEX finance_gateway_due_checks ON public.finance_gateway_intents(tenant_id,environment,next_check_at,id)
  WHERE state IN ('creating','pending');

CREATE FUNCTION public.claim_finance_gateway_checks(t uuid, env text)
RETURNS TABLE(order_id text, amount numeric, bank text, lease uuid)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF t IS NULL OR env IS NULL OR env NOT IN ('sandbox','production') THEN
    RAISE EXCEPTION 'Lingkungan pemeriksaan tidak valid' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH due AS (
    SELECT i.id FROM public.finance_gateway_intents i
    WHERE i.tenant_id=t AND i.environment=env AND i.state IN ('creating','pending')
      AND i.next_check_at<=clock_timestamp() AND (i.check_lease_until IS NULL OR i.check_lease_until<=clock_timestamp())
    ORDER BY i.next_check_at,i.id FOR UPDATE SKIP LOCKED LIMIT 4
  ) UPDATE public.finance_gateway_intents i SET check_lease=gen_random_uuid(),
      check_lease_until=clock_timestamp()+interval '90 seconds'
    FROM due WHERE i.id=due.id RETURNING i.order_id,i.amount,i.bank,i.check_lease;
END $$;

CREATE FUNCTION public.finish_finance_gateway_check(p_order text, p_lease uuid, p_state text,
  p_amount numeric, p_bank text, p_env text, p_va text, p_transaction text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE i public.finance_gateway_intents%ROWTYPE; failures integer;
BEGIN
  IF p_lease IS NULL THEN RETURN false; END IF;
  SELECT * INTO i FROM public.finance_gateway_intents WHERE order_id=p_order;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Match the lock order used by apply_finance_gateway_status.
  PERFORM 1 FROM public.finance_controls WHERE tenant_id=i.tenant_id FOR UPDATE;
  PERFORM 1 FROM public.finance_bills WHERE tenant_id=i.tenant_id AND id=i.bill_id FOR UPDATE;
  SELECT * INTO i FROM public.finance_gateway_intents WHERE order_id=p_order FOR UPDATE;
  IF i.check_lease IS DISTINCT FROM p_lease OR i.check_lease_until IS NULL OR i.check_lease_until<=clock_timestamp() THEN RETURN false; END IF;
  IF i.environment IS DISTINCT FROM p_env OR i.amount IS DISTINCT FROM p_amount OR i.bank IS DISTINCT FROM p_bank THEN
    RAISE EXCEPTION 'Identitas pemeriksaan tidak sesuai' USING ERRCODE='23514';
  END IF;
  IF i.state IN ('creating','pending') AND p_state IS NOT NULL THEN
    PERFORM public.apply_finance_gateway_status(p_order,p_amount,p_bank,p_env,p_state,p_va,p_transaction);
  END IF;
  failures:=CASE WHEN p_state IS NULL THEN least(i.check_failures+1, 10) ELSE 0 END;
  UPDATE public.finance_gateway_intents SET check_lease=NULL,check_lease_until=NULL,
    check_failures=failures,last_checked_at=clock_timestamp(),
    next_check_at=clock_timestamp()+CASE WHEN failures=0 THEN interval '5 minutes'
      ELSE make_interval(secs=>least(3600,60*power(2,failures-1)::integer)) END
    WHERE order_id=p_order;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.claim_finance_gateway_checks(uuid,text),
  public.finish_finance_gateway_check(text,uuid,text,numeric,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_finance_gateway_checks(uuid,text),
  public.finish_finance_gateway_check(text,uuid,text,numeric,text,text,text,text) TO service_role;
COMMIT;
