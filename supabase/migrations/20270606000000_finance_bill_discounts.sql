-- Optional, explicit discounts on newly issued bills. Historical bills and postings are unchanged.
BEGIN;
CREATE TABLE public.finance_bill_discount_requests (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id), request_id uuid NOT NULL,
  actor_id uuid NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(tenant_id,request_id),
  FOREIGN KEY(tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
CREATE TABLE public.finance_bill_discounts (
  tenant_id uuid NOT NULL, bill_id uuid NOT NULL, request_id uuid NOT NULL,
  gross_amount numeric(14,0) NOT NULL CHECK(gross_amount>0),
  discount_amount numeric(14,0) NOT NULL CHECK(discount_amount>0 AND discount_amount<gross_amount),
  reason text NOT NULL CHECK(reason IN ('scholarship','discount')),
  PRIMARY KEY(tenant_id,bill_id),
  FOREIGN KEY(tenant_id,bill_id) REFERENCES public.finance_bills(tenant_id,id),
  FOREIGN KEY(tenant_id,request_id) REFERENCES public.finance_bill_discount_requests(tenant_id,request_id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE public.finance_bill_discount_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_bill_discount_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.finance_bill_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_bill_discounts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_bill_discount_requests, public.finance_bill_discounts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.finance_bill_discount_requests, public.finance_bill_discounts TO service_role;

CREATE FUNCTION public.create_tenant_discounted_bills(t uuid,a uuid,r text,items jsonb,req uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE prior public.finance_bill_discount_requests%ROWTYPE; item jsonb; net_items jsonb:='[]';
  gross numeric; discount numeric; reason text; old_ids uuid[]; bill uuid; result jsonb;
BEGIN
  IF t IS NULL OR a IS NULL OR req IS NULL OR r NOT IN ('admin','super_admin') OR
     jsonb_typeof(items) IS DISTINCT FROM 'array' OR jsonb_array_length(items) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Permintaan potongan tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles p JOIN public.tenants x ON x.id=p.tenant_id
    WHERE p.tenant_id=t AND p.user_id=a AND p.status='active' AND lower(btrim(p.role::text))=r AND x.status='active') THEN
    RAISE EXCEPTION 'Profil Admin tidak aktif pada tenant' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('finance-request:'||t::text||':'||req::text,0));
  SELECT * INTO prior FROM public.finance_bill_discount_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload IS DISTINCT FROM items THEN
      RAISE EXCEPTION 'Kunci permintaan potongan digunakan untuk data berbeda' USING ERRCODE='23505'; END IF;
    RETURN prior.result;
  END IF;
  IF EXISTS(SELECT 1 FROM public.finance_write_requests WHERE tenant_id=t AND client_request_id=req) THEN
    RAISE EXCEPTION 'Kunci permintaan telah digunakan' USING ERRCODE='23505'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    BEGIN gross:=(item->>'grossAmount')::numeric; discount:=(item->>'discountAmount')::numeric;
    EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Nominal potongan tidak valid' USING ERRCODE='22023'; END;
    reason:=item->>'discountReason';
    IF gross IS NULL OR discount IS NULL OR gross<>trunc(gross) OR discount<>trunc(discount)
      OR gross>999999999999 OR discount<=0 OR discount>=gross OR reason IS NULL OR reason NOT IN ('scholarship','discount') THEN
      RAISE EXCEPTION 'Nominal atau jenis potongan tidak valid' USING ERRCODE='22023'; END IF;
    net_items:=net_items||jsonb_build_array((item-'grossAmount'-'discountAmount'-'discountReason')||jsonb_build_object('amount',gross-discount));
  END LOOP;
  -- The existing bill writer takes this same lock. It protects the before/after set from concurrent issuance.
  INSERT INTO public.finance_controls(tenant_id,finance_locked,updated_by_user_id) VALUES(t,false,a) ON CONFLICT(tenant_id) DO NOTHING;
  PERFORM 1 FROM public.finance_controls WHERE tenant_id=t FOR UPDATE;
  SELECT coalesce(array_agg(b.id),ARRAY[]::uuid[]) INTO old_ids FROM public.finance_bills b
    WHERE b.tenant_id=t AND EXISTS(SELECT 1 FROM jsonb_array_elements(net_items) x WHERE
      b.student_id=(x->>'studentId')::uuid AND b.fee_type=btrim(x->>'feeType') AND b.period=btrim(x->>'period'));
  result:=public.create_tenant_finance_bills(t,a,r,net_items,req);
  INSERT INTO public.finance_bill_discount_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,items,result);
  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    SELECT id INTO bill FROM public.finance_bills WHERE tenant_id=t AND student_id=(item->>'studentId')::uuid
      AND fee_type=btrim(item->>'feeType') AND period=btrim(item->>'period') AND NOT(id=ANY(old_ids));
    IF FOUND THEN
      INSERT INTO public.finance_bill_discounts(tenant_id,bill_id,request_id,gross_amount,discount_amount,reason)
      VALUES(t,bill,req,(item->>'grossAmount')::numeric,(item->>'discountAmount')::numeric,item->>'discountReason')
      ON CONFLICT(tenant_id,bill_id) DO NOTHING;
    END IF;
  END LOOP;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.create_tenant_discounted_bills(uuid,uuid,text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_tenant_discounted_bills(uuid,uuid,text,jsonb,uuid) TO service_role;
COMMIT;
