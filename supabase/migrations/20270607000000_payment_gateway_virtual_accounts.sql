-- Payment gateway intents are isolated from manual payments until a verified settlement.
BEGIN;
CREATE TABLE public.finance_gateway_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  bill_id uuid NOT NULL REFERENCES public.finance_bills(id),
  created_by uuid NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('admin','super_admin')),
  order_id text NOT NULL UNIQUE,
  provider text NOT NULL DEFAULT 'midtrans' CHECK (provider = 'midtrans'),
  environment text NOT NULL CHECK (environment IN ('sandbox','production')),
  bank text NOT NULL CHECK (bank IN ('bca','bni','bri','cimb')),
  amount numeric NOT NULL CHECK (amount > 0 AND amount = trunc(amount) AND amount <= 999999999999),
  state text NOT NULL DEFAULT 'creating' CHECK (state IN ('creating','pending','settled','expired','failed','review')),
  virtual_account text,
  transaction_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX finance_gateway_active_bill ON public.finance_gateway_intents(tenant_id,bill_id,environment)
  WHERE state IN ('creating','pending');
ALTER TABLE public.finance_gateway_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_gateway_intents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_gateway_intents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.finance_gateway_intents TO service_role;

CREATE FUNCTION public.reserve_finance_gateway_intent(t uuid, a uuid, r text, b uuid, p_bank text, env text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE bill public.finance_bills%ROWTYPE; intent public.finance_gateway_intents%ROWTYPE; ident uuid;
BEGIN
  IF t IS NULL OR a IS NULL OR b IS NULL OR r NOT IN ('admin','super_admin') OR r IS NULL
    OR p_bank IS NULL OR p_bank NOT IN ('bca','bni','bri','cimb') OR env IS NULL OR env NOT IN ('sandbox','production') THEN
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
    IF intent.bank <> p_bank OR intent.state='review' THEN RAISE EXCEPTION 'Pembayaran memerlukan peninjauan' USING ERRCODE='23514'; END IF;
    RETURN to_jsonb(intent);
  END IF;
  ident:=gen_random_uuid();
  INSERT INTO public.finance_gateway_intents(id,tenant_id,bill_id,created_by,actor_role,order_id,environment,bank,amount)
    VALUES(ident,t,b,a,r,'ERP4-'||replace(ident::text,'-',''),env,p_bank,bill.amount) RETURNING * INTO intent;
  RETURN to_jsonb(intent);
END $$;

CREATE FUNCTION public.apply_finance_gateway_status(p_order text, p_amount numeric, p_bank text, p_env text,
  p_state text, p_va text, p_transaction text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE intent public.finance_gateway_intents%ROWTYPE; bill public.finance_bills%ROWTYPE;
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
    -- A manual payment, changed amount, or closed book requires human review.
    IF bill.status <> 'unpaid' OR bill.paid_amount <> 0 OR bill.amount <> intent.amount THEN
      p_state:='review';
    ELSE
      BEGIN
        PERFORM public.review_tenant_finance_bill(intent.tenant_id,intent.created_by,intent.actor_role,
          intent.bill_id,'settle','Midtrans VA',intent.id);
      EXCEPTION WHEN SQLSTATE '42501' OR SQLSTATE '55000' OR SQLSTATE '23514' THEN
        p_state:='review';
      END;
    END IF;
  END IF;
  UPDATE public.finance_gateway_intents SET state=p_state,virtual_account=coalesce(p_va,virtual_account),
    transaction_id=coalesce(p_transaction,transaction_id),updated_at=now() WHERE id=intent.id RETURNING * INTO intent;
  RETURN to_jsonb(intent);
END $$;
REVOKE ALL ON FUNCTION public.reserve_finance_gateway_intent(uuid,uuid,text,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.apply_finance_gateway_status(text,numeric,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_finance_gateway_intent(uuid,uuid,text,uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_finance_gateway_status(text,numeric,text,text,text,text,text) TO service_role;
COMMIT;
