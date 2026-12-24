-- Connect received procurement orders to the existing payable draft workflow.
-- This is an optional source link: it does not post journals, rewrite stock,
-- or change historical accounting transactions.
BEGIN;

ALTER TABLE public.accounting_payables
  ADD COLUMN purchase_order_id uuid;
ALTER TABLE public.accounting_payables
  ADD CONSTRAINT accounting_payables_purchase_order_fk
  FOREIGN KEY (tenant_id, purchase_order_id)
  REFERENCES public.ga_purchase_orders(tenant_id, id);
CREATE INDEX accounting_payables_purchase_order_idx
  ON public.accounting_payables(tenant_id, entity_id, purchase_order_id)
  WHERE purchase_order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.accounting_payable_snapshot(t uuid,a uuid,r text,e uuid,cutoff date,page_offset integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF cutoff IS NULL OR page_offset IS NULL OR page_offset<0 OR page_offset>2147483547
    OR NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum atau tanggal tidak valid' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object(
    'count',(SELECT count(*) FROM public.accounting_payables WHERE tenant_id=t AND entity_id=e),
    'aging',(WITH balances AS (
      SELECT p.id,cutoff-p.due_date days,coalesce(sum(CASE WHEN j.status='posted' AND j.journal_date<=cutoff THEN
        CASE ev.kind WHEN 'invoice' THEN ev.amount WHEN 'payment' THEN -ev.amount
          WHEN 'reverse_invoice' THEN -ev.amount WHEN 'reverse_payment' THEN ev.amount END ELSE 0 END),0) balance
      FROM public.accounting_payables p LEFT JOIN public.accounting_payable_events ev
        ON (ev.tenant_id,ev.entity_id,ev.payable_id)=(p.tenant_id,p.entity_id,p.id)
      LEFT JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
      WHERE p.tenant_id=t AND p.entity_id=e GROUP BY p.id,p.due_date
    ) SELECT jsonb_build_object('current',coalesce(sum(balance) FILTER (WHERE days<=0),0)::text,
      'days1to30',coalesce(sum(balance) FILTER (WHERE days BETWEEN 1 AND 30),0)::text,
      'days31to60',coalesce(sum(balance) FILTER (WHERE days BETWEEN 31 AND 60),0)::text,
      'days61to90',coalesce(sum(balance) FILTER (WHERE days BETWEEN 61 AND 90),0)::text,
      'over90',coalesce(sum(balance) FILTER (WHERE days>90),0)::text) FROM balances),
    'suppliers',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.name) FROM public.accounting_suppliers s
      WHERE tenant_id=t AND entity_id=e),'[]'::jsonb),
    'payables',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.due_date,x.id) FROM (
      SELECT p.id,p.reference,p.invoice_date,p.due_date,p.supplier_id,p.journal_id,p.liability_account_id,
        p.purchase_order_id,po.number purchase_order_number,
        p.amount::text amount,j.status,j.created_by,s.name supplier,
        public.accounting_payable_balance(t,e,p.id,cutoff)::text balance,
        greatest(cutoff-p.due_date,0) overdue_days,
        coalesce((SELECT jsonb_agg(jsonb_build_object('journalId',ev.journal_id,'kind',ev.kind,'amount',ev.amount::text,
          'status',ej.status,'date',ej.journal_date,'createdBy',ej.created_by) ORDER BY ej.journal_date,ej.number)
          FROM public.accounting_payable_events ev JOIN public.accounting_journals ej
            ON (ej.tenant_id,ej.entity_id,ej.id)=(ev.tenant_id,ev.entity_id,ev.journal_id)
          WHERE ev.tenant_id=t AND ev.entity_id=e AND ev.payable_id=p.id),'[]'::jsonb) events
      FROM public.accounting_payables p
        JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(p.tenant_id,p.entity_id,p.journal_id)
        JOIN public.accounting_suppliers s ON (s.tenant_id,s.entity_id,s.id)=(p.tenant_id,p.entity_id,p.supplier_id)
        LEFT JOIN public.ga_purchase_orders po ON (po.tenant_id,po.entity_id,po.id)=(p.tenant_id,p.entity_id,p.purchase_order_id)
      WHERE p.tenant_id=t AND p.entity_id=e ORDER BY p.due_date,p.id LIMIT 100 OFFSET page_offset
    ) x),'[]'::jsonb));
END $$;

-- Return only the purchasing context needed to prepare a payable. Accountants
-- still enter and verify the supplier invoice amount, dates and account mapping.
CREATE FUNCTION public.accounting_payable_procurement_orders(t uuid,a uuid,r text,e uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Badan hukum tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF (SELECT count(*) FROM public.ga_purchase_orders o JOIN public.ga_purchase_requests q
      ON q.tenant_id=o.tenant_id AND q.entity_id=o.entity_id AND q.id=o.request_id
      WHERE o.tenant_id=t AND o.entity_id=e AND q.status IN ('issued','partial','received')) > 500 THEN
    RAISE EXCEPTION 'Daftar pesanan pengadaan melewati batas tampilan' USING ERRCODE='54000';
  END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x.created_at DESC,x.id DESC),'[]'::jsonb) INTO result
  FROM (
    SELECT o.id,o.number,o.supplier_id,s.name supplier,q.status,o.created_at,
      coalesce((SELECT sum(l.unit_price*l.received) FROM public.ga_purchase_lines l
        WHERE l.tenant_id=o.tenant_id AND l.request_id=o.request_id),0)::text received_value,
      coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'description',l.description,
        'quantity',l.quantity,'received',l.received,'unitPrice',l.unit_price::text,
        'receivedValue',(l.unit_price*l.received)::text) ORDER BY l.id)
        FROM public.ga_purchase_lines l WHERE l.tenant_id=o.tenant_id AND l.request_id=o.request_id),'[]'::jsonb) lines
    FROM public.ga_purchase_orders o
      JOIN public.accounting_suppliers s ON (s.tenant_id,s.entity_id,s.id)=(o.tenant_id,o.entity_id,o.supplier_id)
      JOIN public.ga_purchase_requests q ON (q.tenant_id,q.entity_id,q.id)=(o.tenant_id,o.entity_id,o.request_id)
    WHERE o.tenant_id=t AND o.entity_id=e AND q.status IN ('issued','partial','received')
  ) x;
  RETURN jsonb_build_object('orders',result);
END $$;

-- Use the existing idempotent payable workflow, then attach the source PO in
-- the same transaction. The accounting invoice remains a draft for review.
CREATE FUNCTION public.accounting_payable_create_from_purchase(t uuid,a uuid,r text,req uuid,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e uuid:=(payload->>'entityId')::uuid; source_order uuid:=nullif(payload->>'purchaseOrderId','')::uuid; result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(payload) IS DISTINCT FROM 'object' OR payload->>'action'<>'create_invoice'
    OR source_order IS NULL THEN
    RAISE EXCEPTION 'Permintaan tagihan dari pesanan tidak valid' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ga_purchase_orders o JOIN public.ga_purchase_requests q
      ON (q.tenant_id,q.entity_id,q.id)=(o.tenant_id,o.entity_id,o.request_id)
    WHERE o.tenant_id=t AND o.entity_id=e AND o.id=source_order
      AND o.supplier_id=(payload->>'supplierId')::uuid AND q.status IN ('issued','partial','received')) THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan, belum diterbitkan, atau pemasok tidak cocok' USING ERRCODE='55000';
  END IF;
  result:=public.accounting_payable_mutate(t,a,r,req,payload);
  UPDATE public.accounting_payables SET purchase_order_id=source_order
    WHERE tenant_id=t AND entity_id=e AND id=(result->>'id')::uuid
      AND (purchase_order_id IS NULL OR purchase_order_id=source_order);
  IF NOT FOUND THEN RAISE EXCEPTION 'Tagihan sudah terhubung ke pesanan lain' USING ERRCODE='55000'; END IF;
  RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.accounting_payable_procurement_orders(uuid,uuid,text,uuid),
  public.accounting_payable_create_from_purchase(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_payable_procurement_orders(uuid,uuid,text,uuid),
  public.accounting_payable_create_from_purchase(uuid,uuid,text,uuid,jsonb) TO service_role;
COMMIT;
