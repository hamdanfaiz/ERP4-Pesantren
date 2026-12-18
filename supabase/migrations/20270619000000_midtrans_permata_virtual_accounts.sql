-- Add Permata VA without changing existing orders or settlement behavior.
BEGIN;
ALTER TABLE public.finance_gateway_intents DROP CONSTRAINT finance_gateway_intents_bank_check;
ALTER TABLE public.finance_gateway_intents ADD CONSTRAINT finance_gateway_intents_bank_check
  CHECK (bank IN ('bca','bni','bri','cimb','permata'));
CREATE OR REPLACE FUNCTION public.reserve_finance_gateway_intent(t uuid, a uuid, r text, b uuid, p_bank text, env text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE bill public.finance_bills%ROWTYPE; intent public.finance_gateway_intents%ROWTYPE; ident uuid;
BEGIN
  IF t IS NULL OR a IS NULL OR b IS NULL OR r NOT IN ('admin','super_admin') OR r IS NULL
    OR p_bank IS NULL OR p_bank NOT IN ('bca','bni','bri','cimb','permata') OR env IS NULL OR env NOT IN ('sandbox','production') THEN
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

REVOKE ALL ON FUNCTION public.reserve_finance_gateway_intent(uuid,uuid,text,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_finance_gateway_intent(uuid,uuid,text,uuid,text,text) TO service_role;
COMMIT;
