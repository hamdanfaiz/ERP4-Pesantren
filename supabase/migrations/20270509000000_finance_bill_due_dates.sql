-- Preserve historical invoices with unknown due dates. No data backfill.
BEGIN;
ALTER TABLE public.finance_bills ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.finance_bills ADD CONSTRAINT finance_bills_due_date_valid CHECK (due_date IS NULL OR due_date >= bill_date);

CREATE OR REPLACE FUNCTION public.create_tenant_finance_bills(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_items JSONB, p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_role TEXT;
  v_control public.finance_controls%ROWTYPE;
  v_request public.finance_write_requests%ROWTYPE;
  v_item JSONB;
  v_student_id UUID;
  v_student_name TEXT;
  v_grade TEXT;
  v_fee_type TEXT;
  v_period TEXT;
  v_due_date DATE;
  v_payment_type TEXT;
  v_student_unit UUID;
  v_amount NUMERIC(14,2);
  v_bill_id UUID;
  v_created INTEGER := 0;
  v_skipped INTEGER := 0;
  v_result JSONB;
  v_payload JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR p_expected_role IS NULL OR p_expected_role NOT IN ('admin', 'super_admin')
    OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Data tagihan tidak valid' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Jumlah tagihan harus 1 sampai 500' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role::text)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS DISTINCT FROM p_expected_role THEN RAISE EXCEPTION 'Profil Admin tidak aktif pada tenant' USING ERRCODE = '42501'; END IF;
  v_payload := jsonb_build_object('items', p_items);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('finance-request:' || p_tenant_id::text || ':' || p_client_request_id::text, 0));
  SELECT * INTO v_request FROM public.finance_write_requests WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_request.actor_user_id IS DISTINCT FROM p_actor_user_id OR v_request.action IS DISTINCT FROM 'create_bills'
      OR v_request.request_payload IS DISTINCT FROM v_payload THEN RAISE EXCEPTION 'Kunci permintaan telah dipakai untuk data berbeda' USING ERRCODE = '23505'; END IF;
    RETURN v_request.result;
  END IF;
  INSERT INTO public.finance_controls (tenant_id, finance_locked, updated_by_user_id)
  VALUES (p_tenant_id, false, p_actor_user_id) ON CONFLICT (tenant_id) DO NOTHING;
  SELECT * INTO v_control FROM public.finance_controls WHERE tenant_id = p_tenant_id FOR UPDATE;
  IF v_control.finance_locked THEN RAISE EXCEPTION 'Buku keuangan sedang ditutup' USING ERRCODE = '55000'; END IF;

  FOR v_item IN SELECT item.value FROM jsonb_array_elements(p_items) AS item(value) LOOP
    BEGIN v_student_id := (v_item->>'studentId')::UUID; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'ID santri tidak valid' USING ERRCODE = '22023'; END;
    v_fee_type := btrim(COALESCE(v_item->>'feeType', ''));
    v_period := btrim(COALESCE(v_item->>'period', ''));
    v_payment_type := nullif(v_item->>'paymentType','');
    IF v_payment_type IS NOT NULL AND v_payment_type <> 'tuition' THEN RAISE EXCEPTION 'Jenis pencatatan tidak valid' USING ERRCODE='22023'; END IF;
    v_due_date := NULL;
    IF nullif(v_item->>'dueDate','') IS NOT NULL THEN
      IF (v_item->>'dueDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Tanggal jatuh tempo tidak valid' USING ERRCODE='22023'; END IF;
      BEGIN v_due_date := (v_item->>'dueDate')::date; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Tanggal jatuh tempo tidak valid' USING ERRCODE='22023'; END;
      IF v_due_date < CURRENT_DATE THEN RAISE EXCEPTION 'Jatuh tempo tidak boleh sebelum tanggal tagihan' USING ERRCODE='22023'; END IF;
    END IF;
    BEGIN v_amount := (v_item->>'amount')::NUMERIC; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Nominal tagihan tidak valid' USING ERRCODE = '22023'; END;
    IF length(v_fee_type) NOT BETWEEN 1 AND 160 OR length(v_period) NOT BETWEEN 1 AND 80
      OR v_amount <= 0 OR v_amount <> trunc(v_amount) THEN RAISE EXCEPTION 'Jenis, periode, atau nominal tagihan tidak valid' USING ERRCODE = '22023'; END IF;
    SELECT name, COALESCE(grade, ''), organization_unit_id INTO v_student_name, v_grade, v_student_unit FROM public.students
    WHERE tenant_id = p_tenant_id AND id = v_student_id
      AND lower(btrim(status)) NOT IN ('archived', 'archive', 'arsip', 'inactive', 'nonaktif', 'tidak aktif', 'alumni', 'graduated', 'lulus', 'dikeluarkan')
    FOR KEY SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Santri aktif tidak ditemukan pada tenant' USING ERRCODE = 'P0002'; END IF;
    IF v_payment_type = 'tuition' AND v_student_unit IS NULL THEN RAISE EXCEPTION 'Tetapkan unit santri sebelum menerbitkan tagihan SPP' USING ERRCODE='23514'; END IF;
    INSERT INTO public.finance_bills (tenant_id, student_id, student_name, grade, fee_type, period, amount, created_by_user_id, due_date, payment_type)
    VALUES (p_tenant_id, v_student_id, v_student_name, v_grade, v_fee_type, v_period, v_amount, p_actor_user_id, v_due_date, v_payment_type)
    ON CONFLICT (tenant_id, student_id, fee_type, period) DO NOTHING
    RETURNING id INTO v_bill_id;
    IF v_bill_id IS NULL THEN v_skipped := v_skipped + 1; ELSE v_created := v_created + 1; END IF;
    v_bill_id := NULL;
  END LOOP;
  v_result := jsonb_build_object('success', true, 'created', v_created, 'skipped', v_skipped);
  INSERT INTO public.finance_write_requests (tenant_id, client_request_id, actor_user_id, action, request_payload, result)
  VALUES (p_tenant_id, p_client_request_id, p_actor_user_id, 'create_bills', v_payload, v_result);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.accounting_spp_reconciliation(t uuid,a uuid,r text,e uuid,cutoff date,page_offset integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF cutoff IS NULL OR page_offset IS NULL OR page_offset<0 OR NOT EXISTS
    (SELECT 1 FROM public.accounting_entities WHERE tenant_id=t AND id=e) THEN
    RAISE EXCEPTION 'Parameter rekonsiliasi tidak valid' USING ERRCODE='22023'; END IF;
  WITH bills AS (
    SELECT f.id,f.organization_unit_id unit_id,f.fee_type,f.period,f.bill_date,f.due_date,f.amount::numeric amount
    FROM public.finance_bills f JOIN public.accounting_entity_units u ON (u.tenant_id,u.unit_id)=(f.tenant_id,f.organization_unit_id)
    WHERE f.tenant_id=t AND u.entity_id=e AND f.payment_type='tuition' AND f.bill_date<=cutoff
  ), payments AS (
    SELECT g.source_id bill_id,sum(g.amount) amount FROM public.finance_ledger g
    WHERE g.tenant_id=t AND g.source_type='bill' AND g.entry_type='income'
      AND (g.posted_at AT TIME ZONE 'Asia/Jakarta')::date<=cutoff GROUP BY g.source_id
  ), entries AS (
    SELECT l.bill_id,j.id,j.journal_date,CASE rule.event WHEN 'accrual' THEN l.amount WHEN 'settlement' THEN -l.amount ELSE 0 END amount
    FROM public.accounting_source_links l JOIN public.accounting_spp_rules rule
      ON (rule.tenant_id,rule.entity_id,rule.id)=(l.tenant_id,l.entity_id,l.rule_id)
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(l.tenant_id,l.entity_id,l.journal_id)
    WHERE l.tenant_id=t AND l.entity_id=e AND j.status='posted' AND j.journal_date<=cutoff
    UNION ALL
    SELECT ap.bill_id,j.id,j.journal_date,-ap.amount FROM public.accounting_spp_advance_applications ap
    JOIN public.accounting_journals j ON (j.tenant_id,j.entity_id,j.id)=(ap.tenant_id,ap.entity_id,ap.journal_id)
    WHERE ap.tenant_id=t AND ap.entity_id=e AND j.status='posted' AND j.journal_date<=cutoff
  ), linked AS (
    SELECT x.bill_id,sum(x.amount) - coalesce(sum(x.amount) FILTER (WHERE rev.id IS NOT NULL),0) amount,
      count(rev.id) reversed
    FROM entries x LEFT JOIN public.accounting_journals rev ON rev.tenant_id=t AND rev.entity_id=e
      AND rev.reversal_of=x.id AND rev.status='posted' AND rev.journal_date<=cutoff
    GROUP BY x.bill_id
  ), rows AS (
    SELECT b.id,b.unit_id,b.fee_type,b.period,b.bill_date,b.due_date,(cutoff-b.due_date) age_days,
      b.amount-coalesce(p.amount,0) operational_balance,coalesce(l.amount,0) linked_gl_balance,coalesce(l.reversed,0) reversal_review
    FROM bills b LEFT JOIN payments p ON p.bill_id=b.id LEFT JOIN linked l ON l.bill_id=b.id
  )
  SELECT jsonb_build_object('asOf',cutoff,'count',count(*),
    'operational',trunc(coalesce(sum(operational_balance),0))::text,'linkedGl',trunc(coalesce(sum(linked_gl_balance),0))::text,
    'difference',trunc(coalesce(sum(operational_balance-linked_gl_balance),0))::text,
    'reversalReview',coalesce(sum(reversal_review),0),
    'rows',coalesce((SELECT jsonb_agg(to_jsonb(x)||jsonb_build_object(
      'operational_balance',trunc(x.operational_balance)::text,'linked_gl_balance',trunc(x.linked_gl_balance)::text) ORDER BY x.bill_date,x.id)
      FROM (SELECT * FROM rows ORDER BY bill_date,id LIMIT 100 OFFSET page_offset) x),'[]'::jsonb),
    'aging',jsonb_build_object('basis','due_date',
      'operationalCredits',trunc(coalesce(sum(least(operational_balance,0)),0))::text,
      'linkedGlCredits',trunc(coalesce(sum(least(linked_gl_balance,0)),0))::text,
      'buckets',(SELECT jsonb_agg(jsonb_build_object('label',bucket.label,
        'operational',bucket.operational,'linkedGl',bucket.linked_gl) ORDER BY bucket.n) FROM (
          SELECT b.n,b.label,trunc(coalesce(sum(greatest(rw.operational_balance,0)),0))::text operational,
            trunc(coalesce(sum(greatest(rw.linked_gl_balance,0)),0))::text linked_gl
          FROM (VALUES (1,'Belum lewat jatuh tempo',-2147483648,0),(2,'1–30 hari',1,30),(3,'31–60 hari',31,60),(4,'61–90 hari',61,90),(5,'Lebih dari 90 hari',91,2147483647),(6,'Jatuh tempo belum ditetapkan',NULL::integer,NULL::integer)) b(n,label,lo,hi)
          LEFT JOIN rows rw ON (rw.age_days BETWEEN b.lo AND b.hi OR (b.n=6 AND rw.age_days IS NULL)) GROUP BY b.n,b.label
        ) bucket
      ))) INTO result FROM rows;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.accounting_spp_reconciliation(uuid,uuid,text,uuid,date,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.accounting_spp_reconciliation(uuid,uuid,text,uuid,date,integer) TO service_role;
COMMIT;
