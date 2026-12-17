-- Reuse the normal bill writer and its tenant lock. Reject mismatched existing installments atomically.
BEGIN;
CREATE FUNCTION public.create_tenant_finance_installment_bills(t uuid,a uuid,r text,items jsonb,req uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; item jsonb; bill public.finance_bills%ROWTYPE;
BEGIN
  IF jsonb_typeof(items) IS DISTINCT FROM 'array' OR jsonb_array_length(items) NOT BETWEEN 2 AND 500 THEN
    RAISE EXCEPTION 'Jumlah cicilan tidak valid' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(items) x WHERE nullif(x->>'dueDate','') IS NULL)
    OR (SELECT count(DISTINCT (x->>'studentId',btrim(x->>'feeType'),btrim(x->>'period'))) FROM jsonb_array_elements(items) x) <> jsonb_array_length(items) THEN
    RAISE EXCEPTION 'Jatuh tempo dan identitas cicilan harus valid dan unik' USING ERRCODE='22023'; END IF;
  -- The existing writer locks finance_controls until this transaction ends.
  result:=public.create_tenant_finance_bills(t,a,r,items,req);
  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    SELECT * INTO bill FROM public.finance_bills WHERE tenant_id=t AND student_id=(item->>'studentId')::uuid
      AND fee_type=btrim(item->>'feeType') AND period=btrim(item->>'period');
    IF NOT FOUND OR bill.amount IS DISTINCT FROM (item->>'amount')::numeric
      OR bill.due_date IS DISTINCT FROM nullif(item->>'dueDate','')::date
      OR bill.payment_type IS DISTINCT FROM nullif(item->>'paymentType','') THEN
      RAISE EXCEPTION 'Cicilan yang sudah ada berbeda dari rencana ini' USING ERRCODE='23505'; END IF;
  END LOOP;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.create_tenant_finance_installment_bills(uuid,uuid,text,jsonb,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_tenant_finance_installment_bills(uuid,uuid,text,jsonb,uuid) TO service_role;
COMMIT;
