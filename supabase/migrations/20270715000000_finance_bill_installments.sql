-- Each installment keeps the bill as the cashbook source for existing consumers.
BEGIN;
ALTER TABLE public.finance_bills ADD COLUMN last_payment_amount numeric(14,2)
  CHECK (last_payment_amount IS NULL OR (last_payment_amount>0 AND last_payment_amount=trunc(last_payment_amount) AND last_payment_amount<=amount));
CREATE FUNCTION public.track_finance_last_payment_amount() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.paid_amount IS DISTINCT FROM OLD.paid_amount THEN
    NEW.last_payment_amount:=CASE WHEN NEW.paid_amount>OLD.paid_amount THEN NEW.paid_amount-OLD.paid_amount ELSE NULL END;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER finance_track_last_payment_amount BEFORE UPDATE OF paid_amount ON public.finance_bills
  FOR EACH ROW EXECUTE FUNCTION public.track_finance_last_payment_amount();
REVOKE ALL ON FUNCTION public.track_finance_last_payment_amount() FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.finance_bill_installments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  bill_id uuid NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount>0 AND amount=trunc(amount)),
  receipt_no text NOT NULL,
  actor_user_id uuid NOT NULL,
  business_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id,id,bill_id,amount),
  UNIQUE(tenant_id,receipt_no),
  FOREIGN KEY(tenant_id,bill_id) REFERENCES public.finance_bills(tenant_id,id),
  FOREIGN KEY(tenant_id,actor_user_id) REFERENCES public.profiles(tenant_id,user_id)
);
ALTER TABLE public.finance_bill_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_bill_installments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_bill_installments FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public.finance_ledger ADD COLUMN installment_id uuid,
  ADD CONSTRAINT finance_ledger_installment_source_check
    CHECK (installment_id IS NULL OR (source_type='bill' AND entry_type='income')),
  ADD CONSTRAINT finance_ledger_installment_fk
    FOREIGN KEY(tenant_id,installment_id,source_id,amount)
    REFERENCES public.finance_bill_installments(tenant_id,id,bill_id,amount),
  DROP CONSTRAINT finance_ledger_tenant_id_source_type_source_id_key;
-- Preserve the original uniqueness for all legacy entries.
CREATE UNIQUE INDEX finance_ledger_legacy_source_uq
  ON public.finance_ledger(tenant_id,source_type,source_id) WHERE installment_id IS NULL;
CREATE UNIQUE INDEX finance_ledger_installment_uq
  ON public.finance_ledger(tenant_id,installment_id) WHERE installment_id IS NOT NULL;
CREATE INDEX finance_ledger_bill_history_idx
  ON public.finance_ledger(tenant_id,source_id,posted_at) WHERE source_type='bill';
ALTER TABLE public.finance_write_requests DROP CONSTRAINT finance_write_requests_action_check,
  ADD CONSTRAINT finance_write_requests_action_check CHECK (action IN (
    'create_bills','create_ppdb_bill','create_expense','approve_expense','reject_expense',
    'settle_bill','reject_bill','set_lock','payment_proof','cashier_settlement','bill_installment'));

CREATE FUNCTION public.record_finance_bill_installment(t uuid,a uuid,r text,b uuid,amount_paid numeric,req uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE bill public.finance_bills%ROWTYPE; previous public.finance_write_requests%ROWTYPE;
  payload jsonb; result jsonb; receipt text; business_day date; paid numeric; locked boolean; payment_id uuid:=gen_random_uuid(); zone text;
BEGIN
  IF t IS NULL OR a IS NULL OR b IS NULL OR req IS NULL OR r IS NULL OR r NOT IN ('admin','super_admin')
    OR amount_paid IS NULL OR amount_paid<=0 OR amount_paid<>trunc(amount_paid) OR amount_paid>999999999999 THEN
    RAISE EXCEPTION 'Pembayaran tidak valid' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p JOIN public.tenants x ON x.id=p.tenant_id
    WHERE p.tenant_id=t AND p.user_id=a AND p.status='active' AND lower(btrim(p.role::text))=r AND x.status='active') THEN
    RAISE EXCEPTION 'Profil tidak diizinkan' USING ERRCODE='42501'; END IF;
  payload:=jsonb_build_object('billId',b,'amount',amount_paid);
  PERFORM pg_advisory_xact_lock(hashtextextended('finance-request:'||t::text||':'||req::text,0));
  SELECT * INTO previous FROM public.finance_write_requests WHERE tenant_id=t AND client_request_id=req;
  IF FOUND THEN
    IF previous.actor_user_id IS DISTINCT FROM a OR previous.action<>'bill_installment'
      OR previous.request_payload IS DISTINCT FROM payload THEN
      RAISE EXCEPTION 'Kunci pembayaran telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN previous.result;
  END IF;
  INSERT INTO public.finance_controls(tenant_id,finance_locked,updated_by_user_id)
    VALUES(t,false,a) ON CONFLICT(tenant_id) DO NOTHING;
  SELECT finance_locked INTO locked FROM public.finance_controls WHERE tenant_id=t FOR UPDATE;
  IF locked THEN RAISE EXCEPTION 'Buku keuangan sedang ditutup' USING ERRCODE='55000'; END IF;
  SELECT * INTO bill FROM public.finance_bills WHERE tenant_id=t AND id=b FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF bill.status NOT IN ('unpaid','partial') OR amount_paid>bill.amount-bill.paid_amount THEN
    RAISE EXCEPTION 'Nominal atau status tagihan tidak sesuai' USING ERRCODE='23514'; END IF;
  IF EXISTS(SELECT 1 FROM public.finance_gateway_intents WHERE tenant_id=t AND bill_id=b
    AND state IN ('creating','pending','review')) THEN
    RAISE EXCEPTION 'Pembayaran gateway perlu diselesaikan dahulu' USING ERRCODE='55000'; END IF;
  SELECT coalesce(sum(amount),0) INTO paid FROM public.finance_ledger
    WHERE tenant_id=t AND source_type='bill' AND source_id=b AND entry_type='income';
  IF paid<>bill.paid_amount THEN
    RAISE EXCEPTION 'Riwayat pembayaran belum cocok dengan saldo tagihan' USING ERRCODE='55000'; END IF;
  SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=x.time_zone)
    THEN x.time_zone ELSE 'Asia/Jakarta' END INTO zone FROM public.tenants x WHERE x.id=t;
  business_day:=timezone(zone,now())::date;
  receipt:=public.allocate_tenant_extended_naming_series(t,'finance_receipt',business_day,req);
  INSERT INTO public.finance_bill_installments(id,tenant_id,bill_id,amount,receipt_no,actor_user_id,business_date)
    VALUES(payment_id,t,b,amount_paid,receipt,a,business_day);
  INSERT INTO public.finance_ledger(tenant_id,entry_type,source_type,source_id,description,amount,payment_method,receipt_no,actor_user_id,installment_id,unit_id)
    VALUES(t,'income','bill',b,'Pembayaran tagihan '||bill.fee_type||' - '||bill.period,
      amount_paid,'Tunai Kasir',receipt,a,payment_id,bill.organization_unit_id);
  UPDATE public.finance_bills SET paid_amount=bill.paid_amount+amount_paid,
    status=CASE WHEN bill.paid_amount+amount_paid=bill.amount THEN 'paid' ELSE 'partial' END,
    receipt_no=CASE WHEN bill.paid_amount+amount_paid=bill.amount THEN receipt ELSE NULL END,
    paid_at=CASE WHEN bill.paid_amount+amount_paid=bill.amount THEN business_day ELSE NULL END,
    payment_method=CASE WHEN bill.paid_amount+amount_paid=bill.amount THEN 'Tunai Kasir' ELSE NULL END
    WHERE tenant_id=t AND id=b;
  result:=jsonb_build_object('success',true,'billId',b,'receiptNo',receipt,'amount',amount_paid,
    'remaining',bill.amount-bill.paid_amount-amount_paid,
    'status',CASE WHEN bill.paid_amount+amount_paid=bill.amount THEN 'paid' ELSE 'partial' END);
  INSERT INTO public.finance_write_requests(tenant_id,client_request_id,actor_user_id,action,request_payload,result)
    VALUES(t,req,a,'bill_installment',payload,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.record_finance_bill_installment(uuid,uuid,text,uuid,numeric,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_finance_bill_installment(uuid,uuid,text,uuid,numeric,uuid) TO service_role;
CREATE FUNCTION public.finance_bill_payment_history(t uuid,a uuid,r text,b uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  IF t IS NULL OR a IS NULL OR b IS NULL OR r IS NULL OR r NOT IN ('admin','super_admin')
    OR NOT EXISTS (SELECT 1 FROM public.profiles p JOIN public.tenants x ON x.id=p.tenant_id
      WHERE p.tenant_id=t AND p.user_id=a AND p.status='active' AND lower(btrim(p.role::text))=r AND x.status='active') THEN
    RAISE EXCEPTION 'Profil tidak diizinkan' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.finance_bills WHERE tenant_id=t AND id=b) THEN
    RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF (SELECT count(*) FROM public.finance_ledger WHERE tenant_id=t AND source_type='bill' AND source_id=b)>1000 THEN
    RAISE EXCEPTION 'Riwayat pembayaran melampaui batas tampilan' USING ERRCODE='55000'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('receiptNo',receipt_no,'amount',amount,
    'method',payment_method,'date',posted_at) ORDER BY posted_at,id),'[]'::jsonb) INTO result
    FROM public.finance_ledger WHERE tenant_id=t AND source_type='bill' AND source_id=b AND entry_type='income';
  RETURN jsonb_build_object('rows',result);
END $$;
REVOKE ALL ON FUNCTION public.finance_bill_payment_history(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finance_bill_payment_history(uuid,uuid,text,uuid) TO service_role;
COMMIT;
