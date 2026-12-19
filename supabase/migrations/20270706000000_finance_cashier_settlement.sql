-- Settle full outstanding balances together using the existing bill posting path.
BEGIN;
ALTER TABLE public.finance_write_requests DROP CONSTRAINT finance_write_requests_action_check,
  ADD CONSTRAINT finance_write_requests_action_check CHECK (action IN (
    'create_bills','create_ppdb_bill','create_expense','approve_expense','reject_expense',
    'settle_bill','reject_bill','set_lock','payment_proof','cashier_settlement'));

CREATE FUNCTION public.settle_tenant_finance_cashier(
  p_tenant uuid,p_actor uuid,p_role text,p_bills uuid[],p_tendered numeric,p_expected_total numeric,p_request uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE v_role text; v_request public.finance_write_requests%ROWTYPE; v_bill public.finance_bills%ROWTYPE;
  v_ids uuid[]; v_id uuid; v_subject text; v_current text; v_total numeric:=0; v_payload jsonb;
  v_result jsonb; v_receipts jsonb:='[]'::jsonb; v_child uuid; v_receipt jsonb; v_locked boolean;
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('admin','super_admin') THEN
    RAISE EXCEPTION 'Peran tidak diizinkan' USING ERRCODE='42501'; END IF;
  IF p_tenant IS NULL OR p_actor IS NULL OR p_request IS NULL
    OR p_bills IS NULL OR cardinality(p_bills) NOT BETWEEN 1 AND 25
    OR p_tendered IS NULL OR p_expected_total IS NULL OR p_tendered <> trunc(p_tendered)
    OR p_expected_total <> trunc(p_expected_total) OR p_expected_total <= 0
    OR p_tendered < p_expected_total OR p_tendered > 999999999999
    THEN RAISE EXCEPTION 'Data pembayaran loket tidak valid' USING ERRCODE='22023'; END IF;
  SELECT array_agg(id ORDER BY id) INTO v_ids FROM (SELECT DISTINCT unnest(p_bills) id) s WHERE id IS NOT NULL;
  IF cardinality(v_ids) IS DISTINCT FROM cardinality(p_bills) THEN
    RAISE EXCEPTION 'Tagihan ganda atau kosong' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant AND status='active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE='42501'; END IF;
  SELECT lower(btrim(role::text)) INTO v_role FROM public.profiles
    WHERE tenant_id=p_tenant AND user_id=p_actor AND status='active';
  IF v_role IS DISTINCT FROM p_role THEN RAISE EXCEPTION 'Profil tidak diizinkan' USING ERRCODE='42501'; END IF;
  v_payload:=jsonb_build_object('bills',to_jsonb(v_ids),'tendered',p_tendered,'total',p_expected_total);
  PERFORM pg_advisory_xact_lock(hashtextextended('finance-request:'||p_tenant::text||':'||p_request::text,0));
  SELECT * INTO v_request FROM public.finance_write_requests WHERE tenant_id=p_tenant AND client_request_id=p_request;
  IF FOUND THEN
    IF v_request.actor_user_id IS DISTINCT FROM p_actor OR v_request.action <> 'cashier_settlement'
      OR v_request.request_payload IS DISTINCT FROM v_payload THEN
      RAISE EXCEPTION 'Kunci pembayaran telah digunakan' USING ERRCODE='23505'; END IF;
    RETURN v_request.result;
  END IF;
  INSERT INTO public.finance_controls(tenant_id,finance_locked,updated_by_user_id)
    VALUES(p_tenant,false,p_actor) ON CONFLICT (tenant_id) DO NOTHING;
  SELECT finance_locked INTO v_locked FROM public.finance_controls WHERE tenant_id=p_tenant FOR UPDATE;
  IF v_locked THEN RAISE EXCEPTION 'Buku keuangan sedang ditutup' USING ERRCODE='55000'; END IF;
  FOREACH v_id IN ARRAY v_ids LOOP
    SELECT * INTO v_bill FROM public.finance_bills WHERE tenant_id=p_tenant AND id=v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
    IF v_bill.status NOT IN ('unpaid','partial') OR v_bill.amount<=v_bill.paid_amount THEN
      RAISE EXCEPTION 'Status tagihan tidak dapat dibayar tunai' USING ERRCODE='23514'; END IF;
    v_current:=CASE WHEN v_bill.student_id IS NOT NULL THEN 'student:'||v_bill.student_id::text
      ELSE 'candidate:'||v_bill.candidate_id::text END;
    IF v_subject IS NOT NULL AND v_subject IS DISTINCT FROM v_current THEN
      RAISE EXCEPTION 'Pilih tagihan untuk satu santri atau calon santri' USING ERRCODE='23514'; END IF;
    v_subject:=v_current; v_total:=v_total+v_bill.amount-v_bill.paid_amount;
  END LOOP;
  IF v_total<>p_expected_total THEN RAISE EXCEPTION 'Total tagihan berubah. Muat ulang sebelum membayar' USING ERRCODE='23514'; END IF;
  FOREACH v_id IN ARRAY v_ids LOOP
    -- Stable child keys retain existing receipt allocation and ledger idempotency.
    v_child:=md5('finance-cashier:'||p_request::text||':'||v_id::text)::uuid;
    v_receipt:=public.review_tenant_finance_bill(p_tenant,p_actor,p_role,v_id,'settle','Tunai Kasir',v_child);
    v_receipts:=v_receipts||jsonb_build_array(v_receipt);
  END LOOP;
  v_result:=jsonb_build_object('success',true,'total',v_total,'tendered',p_tendered,
    'change',p_tendered-v_total,'receipts',v_receipts);
  INSERT INTO public.finance_write_requests(tenant_id,client_request_id,actor_user_id,action,request_payload,result)
    VALUES(p_tenant,p_request,p_actor,'cashier_settlement',v_payload,v_result);
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.settle_tenant_finance_cashier(uuid,uuid,text,uuid[],numeric,numeric,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.settle_tenant_finance_cashier(uuid,uuid,text,uuid[],numeric,numeric,uuid) TO service_role;
COMMIT;
