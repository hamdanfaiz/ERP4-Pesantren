-- Add Xendit BSI VA while preserving the existing Midtrans RPC and ledger flow.
BEGIN;

ALTER TABLE public.finance_gateway_intents DROP CONSTRAINT finance_gateway_intents_provider_check;
ALTER TABLE public.finance_gateway_intents ADD CONSTRAINT finance_gateway_intents_provider_check
  CHECK (provider IN ('midtrans','xendit'));
ALTER TABLE public.finance_gateway_intents DROP CONSTRAINT finance_gateway_intents_bank_check;
ALTER TABLE public.finance_gateway_intents ADD CONSTRAINT finance_gateway_intents_bank_check
  CHECK (bank IN ('bca','bni','bri','cimb','permata','bsi'));

CREATE FUNCTION public.reserve_finance_xendit_bsi_intent(t uuid, a uuid, r text, b uuid, env text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE bill public.finance_bills%ROWTYPE; intent public.finance_gateway_intents%ROWTYPE; ident uuid;
BEGIN
  IF t IS NULL OR a IS NULL OR b IS NULL OR r NOT IN ('admin','super_admin') OR r IS NULL
    OR env IS NULL OR env NOT IN ('sandbox','production') THEN
    RAISE EXCEPTION 'Permintaan gateway tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.tenants x ON x.id=p.tenant_id
    WHERE p.tenant_id=t AND p.user_id=a AND p.status='active' AND lower(btrim(p.role::text))=r AND x.status='active') THEN
    RAISE EXCEPTION 'Profil Admin tidak aktif pada tenant' USING ERRCODE='42501'; END IF;
  INSERT INTO public.finance_controls(tenant_id,finance_locked,updated_by_user_id) VALUES(t,false,a) ON CONFLICT(tenant_id) DO NOTHING;
  PERFORM 1 FROM public.finance_controls WHERE tenant_id=t AND NOT finance_locked FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Buku keuangan sedang ditutup' USING ERRCODE='55000'; END IF;
  SELECT * INTO bill FROM public.finance_bills WHERE tenant_id=t AND id=b FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF bill.status <> 'unpaid' OR bill.paid_amount <> 0 OR bill.amount <> trunc(bill.amount) OR bill.amount <= 0 THEN
    RAISE EXCEPTION 'Hanya tagihan belum dibayar yang dapat diproses' USING ERRCODE='23514'; END IF;
  SELECT * INTO intent FROM public.finance_gateway_intents WHERE tenant_id=t AND bill_id=b AND environment=env
    AND state IN ('creating','pending','review') ORDER BY (state='review') DESC,created_at DESC LIMIT 1;
  IF FOUND THEN
    IF intent.provider <> 'xendit' OR intent.bank <> 'bsi' OR intent.state='review' THEN
      RAISE EXCEPTION 'Pembayaran aktif memakai gateway lain atau perlu peninjauan' USING ERRCODE='23514'; END IF;
    RETURN to_jsonb(intent);
  END IF;
  ident:=gen_random_uuid();
  INSERT INTO public.finance_gateway_intents(id,tenant_id,bill_id,created_by,actor_role,order_id,provider,environment,bank,amount)
    VALUES(ident,t,b,a,r,'ERP4-'||replace(ident::text,'-',''),'xendit',env,'bsi',bill.amount) RETURNING * INTO intent;
  RETURN to_jsonb(intent);
END $$;

-- Only one server worker may create the provider payment for an intent at a time.
CREATE FUNCTION public.claim_finance_xendit_creation(p_order text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE lease_id uuid;
BEGIN
  UPDATE public.finance_gateway_intents SET check_lease=gen_random_uuid(),
    check_lease_until=clock_timestamp()+interval '90 seconds'
    WHERE order_id=p_order AND provider='xendit' AND bank='bsi' AND state='creating' AND transaction_id IS NULL
      AND (check_lease_until IS NULL OR check_lease_until<=clock_timestamp())
    RETURNING check_lease INTO lease_id;
  RETURN lease_id;
END $$;

CREATE FUNCTION public.release_finance_xendit_creation(p_order text, p_lease uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE i public.finance_gateway_intents%ROWTYPE; failures integer;
BEGIN
  IF p_lease IS NULL THEN RETURN false; END IF;
  SELECT * INTO i FROM public.finance_gateway_intents WHERE order_id=p_order AND provider='xendit' FOR UPDATE;
  IF NOT FOUND OR i.check_lease IS DISTINCT FROM p_lease OR i.check_lease_until IS NULL
    OR i.check_lease_until<=clock_timestamp() THEN RETURN false; END IF;
  failures:=least(i.check_failures+1,10);
  UPDATE public.finance_gateway_intents SET check_lease=NULL,check_lease_until=NULL,check_failures=failures,
    last_checked_at=clock_timestamp(),next_check_at=clock_timestamp()+make_interval(secs=>least(3600,60*power(2,failures-1)::integer))
    WHERE id=i.id;
  RETURN true;
END $$;

-- Reconcile pending Xendit requests when a provider callback is delayed or lost.
CREATE FUNCTION public.claim_finance_xendit_checks(t uuid, env text)
RETURNS TABLE(order_id text, amount numeric, transaction_id text, lease uuid)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF t IS NULL OR env IS NULL OR env NOT IN ('sandbox','production') THEN
    RAISE EXCEPTION 'Lingkungan pemeriksaan tidak valid' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH due AS (
    SELECT i.id FROM public.finance_gateway_intents i
    WHERE i.tenant_id=t AND i.environment=env AND i.provider='xendit' AND i.bank='bsi'
      AND i.state='pending' AND i.transaction_id IS NOT NULL
      AND i.next_check_at<=clock_timestamp() AND (i.check_lease_until IS NULL OR i.check_lease_until<=clock_timestamp())
    ORDER BY i.next_check_at,i.id FOR UPDATE SKIP LOCKED LIMIT 4
  ) UPDATE public.finance_gateway_intents i SET check_lease=gen_random_uuid(),
      check_lease_until=clock_timestamp()+interval '90 seconds'
    FROM due WHERE i.id=due.id RETURNING i.order_id,i.amount,i.transaction_id,i.check_lease;
END $$;

CREATE FUNCTION public.finish_finance_xendit_check(p_order text, p_lease uuid, p_state text,
  p_amount numeric, p_env text, p_va text, p_transaction text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE i public.finance_gateway_intents%ROWTYPE; failures integer;
BEGIN
  IF p_lease IS NULL THEN RETURN false; END IF;
  SELECT * INTO i FROM public.finance_gateway_intents WHERE order_id=p_order;
  IF NOT FOUND OR i.provider<>'xendit' OR i.bank<>'bsi' THEN RETURN false; END IF;
  PERFORM 1 FROM public.finance_controls WHERE tenant_id=i.tenant_id FOR UPDATE;
  PERFORM 1 FROM public.finance_bills WHERE tenant_id=i.tenant_id AND id=i.bill_id FOR UPDATE;
  SELECT * INTO i FROM public.finance_gateway_intents WHERE order_id=p_order FOR UPDATE;
  IF i.provider<>'xendit' OR i.bank<>'bsi' OR i.check_lease IS DISTINCT FROM p_lease
    OR i.check_lease_until IS NULL OR i.check_lease_until<=clock_timestamp() THEN RETURN false; END IF;
  IF i.environment IS DISTINCT FROM p_env OR i.amount IS DISTINCT FROM p_amount THEN
    RAISE EXCEPTION 'Identitas pemeriksaan tidak sesuai' USING ERRCODE='23514';
  END IF;
  IF p_state IS NULL THEN
    failures:=least(i.check_failures+1,10);
  ELSE
    PERFORM public.apply_finance_gateway_status(p_order,p_amount,'bsi',p_env,p_state,p_va,p_transaction);
    failures:=0;
  END IF;
  UPDATE public.finance_gateway_intents SET check_lease=NULL,check_lease_until=NULL,
    check_failures=failures,last_checked_at=clock_timestamp(),
    next_check_at=clock_timestamp()+CASE WHEN failures=0 THEN interval '5 minutes'
      ELSE make_interval(secs=>least(3600,60*power(2,failures-1)::integer)) END
    WHERE id=i.id;
  RETURN true;
END $$;

-- Keep Midtrans reconciliation from claiming Xendit intents.
CREATE OR REPLACE FUNCTION public.claim_finance_gateway_checks(t uuid, env text)
RETURNS TABLE(order_id text, amount numeric, bank text, lease uuid)
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF t IS NULL OR env IS NULL OR env NOT IN ('sandbox','production') THEN
    RAISE EXCEPTION 'Lingkungan pemeriksaan tidak valid' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH due AS (
    SELECT i.id FROM public.finance_gateway_intents i
    WHERE i.tenant_id=t AND i.environment=env AND i.provider='midtrans' AND i.state IN ('creating','pending')
      AND i.next_check_at<=clock_timestamp() AND (i.check_lease_until IS NULL OR i.check_lease_until<=clock_timestamp())
    ORDER BY i.next_check_at,i.id FOR UPDATE SKIP LOCKED LIMIT 4
  ) UPDATE public.finance_gateway_intents i SET check_lease=gen_random_uuid(),
      check_lease_until=clock_timestamp()+interval '90 seconds'
    FROM due WHERE i.id=due.id RETURNING i.order_id,i.amount,i.bank,i.check_lease;
END $$;

-- The existing settlement RPC remains the single posting path for both providers.
CREATE OR REPLACE FUNCTION public.apply_finance_gateway_status(p_order text, p_amount numeric, p_bank text, p_env text,
  p_state text, p_va text, p_transaction text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE intent public.finance_gateway_intents%ROWTYPE; bill public.finance_bills%ROWTYPE; payment_label text;
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('pending','settled','expired','failed','review')
    OR (p_va IS NOT NULL AND p_va !~ '^[0-9]{5,32}$') OR length(coalesce(p_transaction,''))>200 THEN
    RAISE EXCEPTION 'Status gateway tidak valid' USING ERRCODE='22023'; END IF;
  SELECT * INTO intent FROM public.finance_gateway_intents WHERE order_id=p_order;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pembayaran tidak ditemukan' USING ERRCODE='P0002'; END IF;
  PERFORM 1 FROM public.finance_controls WHERE tenant_id=intent.tenant_id FOR UPDATE;
  SELECT * INTO bill FROM public.finance_bills WHERE tenant_id=intent.tenant_id AND id=intent.bill_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
  SELECT * INTO intent FROM public.finance_gateway_intents WHERE order_id=p_order FOR UPDATE;
  IF intent.amount IS DISTINCT FROM p_amount OR intent.bank IS DISTINCT FROM p_bank OR intent.environment IS DISTINCT FROM p_env THEN
    RAISE EXCEPTION 'Identitas pembayaran tidak sesuai' USING ERRCODE='23514'; END IF;
  IF intent.state IN ('settled','expired','failed','review') THEN
    IF intent.state <> p_state AND p_state='settled' AND intent.state IN ('expired','failed') THEN
      UPDATE public.finance_gateway_intents SET state='review',updated_at=now() WHERE id=intent.id RETURNING * INTO intent;
    END IF;
    RETURN to_jsonb(intent);
  END IF;
  IF p_state='settled' AND intent.environment='production' THEN
    IF bill.status <> 'unpaid' OR bill.paid_amount <> 0 OR bill.amount <> intent.amount THEN
      p_state:='review';
    ELSE
      payment_label:=CASE WHEN intent.provider='xendit' THEN 'Xendit BSI VA' ELSE 'Midtrans VA' END;
      BEGIN
        PERFORM public.review_tenant_finance_bill(intent.tenant_id,intent.created_by,intent.actor_role,
          intent.bill_id,'settle',payment_label,intent.id);
      EXCEPTION WHEN SQLSTATE '42501' OR SQLSTATE '55000' OR SQLSTATE '23514' THEN
        p_state:='review';
      END;
    END IF;
  END IF;
  UPDATE public.finance_gateway_intents SET state=p_state,virtual_account=coalesce(p_va,virtual_account),
    transaction_id=coalesce(p_transaction,transaction_id),check_lease=NULL,check_lease_until=NULL,updated_at=now()
    WHERE id=intent.id RETURNING * INTO intent;
  RETURN to_jsonb(intent);
END $$;

REVOKE ALL ON FUNCTION public.reserve_finance_xendit_bsi_intent(uuid,uuid,text,uuid,text),
  public.claim_finance_xendit_creation(text), public.release_finance_xendit_creation(text,uuid),
  public.claim_finance_xendit_checks(uuid,text),
  public.finish_finance_xendit_check(text,uuid,text,numeric,text,text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_finance_xendit_bsi_intent(uuid,uuid,text,uuid,text),
  public.claim_finance_xendit_creation(text), public.release_finance_xendit_creation(text,uuid),
  public.claim_finance_xendit_checks(uuid,text),
  public.finish_finance_xendit_check(text,uuid,text,numeric,text,text,text)
  TO service_role;
COMMIT;
