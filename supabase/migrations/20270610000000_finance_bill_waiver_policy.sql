-- Full waivers are non-cash adjustments. Existing bills and ledger entries are preserved.
BEGIN;
ALTER TABLE public.finance_bills ADD COLUMN waived_at timestamptz;
ALTER TABLE public.finance_bills DROP CONSTRAINT finance_bills_status_check,
  DROP CONSTRAINT finance_bills_check1;
ALTER TABLE public.finance_bills ADD CONSTRAINT finance_bills_status_check
  CHECK (status IN ('unpaid','partial','verification','paid','waived')),
  ADD CONSTRAINT finance_bills_payment_state_check CHECK (
    (status='unpaid' AND paid_amount=0 AND waived_at IS NULL)
    OR (status='partial' AND paid_amount>0 AND paid_amount<amount AND waived_at IS NULL)
    OR (status='verification' AND paid_amount<amount AND proof_storage_path IS NOT NULL AND waived_at IS NULL)
    OR (status='paid' AND paid_amount=amount AND paid_at IS NOT NULL AND receipt_no IS NOT NULL AND waived_at IS NULL)
    OR (status='waived' AND paid_amount=0 AND waived_at IS NOT NULL AND proof_storage_path IS NULL
        AND paid_at IS NULL AND receipt_no IS NULL));

CREATE UNIQUE INDEX tenant_reference_items_waiver_tenant_id ON public.tenant_reference_items(tenant_id,id);
CREATE TABLE public.finance_waiver_policies (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), code text NOT NULL,
  name text NOT NULL, fee_type_id uuid NOT NULL, starts_on date NOT NULL, ends_on date NOT NULL,
  active boolean NOT NULL DEFAULT true, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,code),
  FOREIGN KEY(tenant_id,fee_type_id) REFERENCES public.tenant_reference_items(tenant_id,id),
  FOREIGN KEY(tenant_id,created_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK(length(btrim(code)) BETWEEN 1 AND 40 AND length(btrim(name)) BETWEEN 3 AND 160 AND ends_on>=starts_on)
);
CREATE TABLE public.finance_bill_waivers (
  tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), bill_id uuid NOT NULL, policy_id uuid NOT NULL,
  reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000), requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','approved','rejected')),
  reviewed_by uuid, reviewed_at timestamptz, review_reason text,
  PRIMARY KEY(tenant_id,id),
  FOREIGN KEY(tenant_id,bill_id) REFERENCES public.finance_bills(tenant_id,id),
  FOREIGN KEY(tenant_id,policy_id) REFERENCES public.finance_waiver_policies(tenant_id,id),
  FOREIGN KEY(tenant_id,requested_by) REFERENCES public.profiles(tenant_id,user_id),
  FOREIGN KEY(tenant_id,reviewed_by) REFERENCES public.profiles(tenant_id,user_id),
  CHECK((status='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status IN ('approved','rejected') AND reviewed_by IS NOT NULL AND reviewed_by<>requested_by
      AND reviewed_at IS NOT NULL AND review_reason IS NOT NULL AND length(btrim(review_reason)) BETWEEN 3 AND 1000))
);
CREATE UNIQUE INDEX finance_waiver_one_open ON public.finance_bill_waivers(tenant_id,bill_id)
  WHERE status IN ('pending','approved');
CREATE TABLE public.finance_waiver_requests (
  tenant_id uuid NOT NULL, request_id uuid NOT NULL, actor_id uuid NOT NULL, payload jsonb NOT NULL,
  result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(tenant_id,request_id),
  FOREIGN KEY(tenant_id,actor_id) REFERENCES public.profiles(tenant_id,user_id)
);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['finance_waiver_policies','finance_bill_waivers','finance_waiver_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',n);
    EXECUTE format('GRANT SELECT,INSERT ON public.%I TO service_role',n);
  END LOOP;
END $$;
GRANT UPDATE(active) ON public.finance_waiver_policies TO service_role;
GRANT UPDATE(status,reviewed_by,reviewed_at,review_reason) ON public.finance_bill_waivers TO service_role;

CREATE FUNCTION public.finance_waiver_actor(t uuid,a uuid,r text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  IF t IS NULL OR a IS NULL OR r IS NULL OR r NOT IN ('admin','super_admin') OR NOT EXISTS(
    SELECT 1 FROM public.profiles p JOIN public.tenants x ON x.id=p.tenant_id
    WHERE p.tenant_id=t AND p.user_id=a AND p.status='active' AND lower(btrim(p.role::text))=r AND x.status='active'
  ) THEN RAISE EXCEPTION 'Akses pembebasan ditolak' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION public.finance_waiver_snapshot(t uuid,a uuid,r text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.finance_waiver_actor(t,a,r);
  IF (SELECT count(*) FROM public.finance_bill_waivers WHERE tenant_id=t)>5000 OR
    (SELECT count(*) FROM public.finance_waiver_policies WHERE tenant_id=t)>500 THEN
    RAISE EXCEPTION 'Data pembebasan melebihi batas laporan' USING ERRCODE='55000'; END IF;
  RETURN jsonb_build_object(
    'policies',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.code) FROM public.finance_waiver_policies p WHERE tenant_id=t),'[]'::jsonb),
    'requests',coalesce((SELECT jsonb_agg(to_jsonb(w)||jsonb_build_object('studentName',b.student_name,'amount',b.amount::text)
      ORDER BY w.requested_at DESC,w.id) FROM public.finance_bill_waivers w JOIN public.finance_bills b
      ON (b.tenant_id,b.id)=(w.tenant_id,w.bill_id) WHERE w.tenant_id=t),'[]'::jsonb));
END $$;

CREATE FUNCTION public.finance_waiver_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE prior public.finance_waiver_requests%ROWTYPE; policy public.finance_waiver_policies%ROWTYPE;
  w public.finance_bill_waivers%ROWTYPE; b public.finance_bills%ROWTYPE; ref public.tenant_reference_items%ROWTYPE;
  act text:=p->>'action'; ident uuid; result jsonb; why text:=btrim(coalesce(p->>'reason','')); s date; e date;
BEGIN
  PERFORM public.finance_waiver_actor(t,a,r);
  IF req IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR act IS NULL OR
    act NOT IN ('create_policy','disable_policy','request','approve','reject') THEN
    RAISE EXCEPTION 'Permintaan pembebasan tidak valid' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('finance-request:'||t::text||':'||req::text,0));
  SELECT * INTO prior FROM public.finance_waiver_requests WHERE tenant_id=t AND request_id=req;
  IF FOUND THEN
    IF prior.actor_id<>a OR prior.payload IS DISTINCT FROM p THEN
      RAISE EXCEPTION 'Kunci permintaan digunakan untuk data berbeda' USING ERRCODE='23505'; END IF;
    RETURN prior.result;
  END IF;
  IF EXISTS(SELECT 1 FROM public.finance_write_requests WHERE tenant_id=t AND client_request_id=req) THEN
    RAISE EXCEPTION 'Kunci permintaan telah digunakan' USING ERRCODE='23505'; END IF;
  INSERT INTO public.finance_controls(tenant_id,finance_locked,updated_by_user_id) VALUES(t,false,a) ON CONFLICT(tenant_id) DO NOTHING;
  PERFORM 1 FROM public.finance_controls WHERE tenant_id=t AND NOT finance_locked FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Buku keuangan sedang ditutup' USING ERRCODE='55000'; END IF;
  IF act='create_policy' THEN
    s:=(p->>'startsOn')::date; e:=(p->>'endsOn')::date;
    SELECT * INTO ref FROM public.tenant_reference_items WHERE tenant_id=t AND id=(p->>'feeTypeId')::uuid
      AND domain='finance_fee_type' AND status='active';
    IF NOT FOUND OR s IS NULL OR e IS NULL OR e<s OR length(btrim(coalesce(p->>'code',''))) NOT BETWEEN 1 AND 40
      OR length(btrim(coalesce(p->>'name',''))) NOT BETWEEN 3 AND 160 THEN
      RAISE EXCEPTION 'Kebijakan pembebasan tidak valid' USING ERRCODE='22023'; END IF;
    INSERT INTO public.finance_waiver_policies(tenant_id,code,name,fee_type_id,starts_on,ends_on,created_by)
      VALUES(t,btrim(p->>'code'),btrim(p->>'name'),ref.id,s,e,a) RETURNING id INTO ident;
  ELSIF act='disable_policy' THEN
    UPDATE public.finance_waiver_policies SET active=false WHERE tenant_id=t AND id=(p->>'id')::uuid AND active RETURNING id INTO ident;
    IF NOT FOUND THEN RAISE EXCEPTION 'Kebijakan aktif tidak ditemukan' USING ERRCODE='P0002'; END IF;
  ELSE
    IF length(why) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Alasan wajib diisi' USING ERRCODE='22023'; END IF;
    IF act='request' THEN
      SELECT * INTO b FROM public.finance_bills WHERE tenant_id=t AND id=(p->>'billId')::uuid FOR UPDATE;
      SELECT * INTO policy FROM public.finance_waiver_policies WHERE tenant_id=t AND id=(p->>'policyId')::uuid;
    ELSE
      SELECT * INTO w FROM public.finance_bill_waivers WHERE tenant_id=t AND id=(p->>'id')::uuid FOR UPDATE;
      IF NOT FOUND OR w.status<>'pending' OR w.requested_by=a THEN
        RAISE EXCEPTION 'Persetujuan memerlukan pemeriksa lain dan permintaan menunggu' USING ERRCODE='55000'; END IF;
      SELECT * INTO b FROM public.finance_bills WHERE tenant_id=t AND id=w.bill_id FOR UPDATE;
      SELECT * INTO policy FROM public.finance_waiver_policies WHERE tenant_id=t AND id=w.policy_id;
    END IF;
    IF b.id IS NULL THEN RAISE EXCEPTION 'Tagihan tidak ditemukan' USING ERRCODE='P0002'; END IF;
    IF act='reject' THEN
      UPDATE public.finance_bill_waivers SET status='rejected',reviewed_by=a,reviewed_at=now(),review_reason=why
        WHERE tenant_id=t AND id=w.id;
      ident:=w.id;
    ELSE
      SELECT * INTO ref FROM public.tenant_reference_items WHERE tenant_id=t AND id=policy.fee_type_id
        AND domain='finance_fee_type' AND status='active';
      IF policy.id IS NULL OR NOT policy.active OR current_date NOT BETWEEN policy.starts_on AND policy.ends_on
        OR ref.id IS NULL OR ref.name<>b.fee_type OR (ref.organization_unit_id IS NOT NULL AND ref.organization_unit_id IS DISTINCT FROM b.organization_unit_id)
        OR b.status<>'unpaid' OR b.paid_amount<>0 OR b.proof_storage_path IS NOT NULL OR b.receipt_no IS NOT NULL
        OR EXISTS(SELECT 1 FROM public.finance_gateway_intents WHERE tenant_id=t AND bill_id=b.id) THEN
        RAISE EXCEPTION 'Tagihan atau kebijakan tidak memenuhi syarat pembebasan' USING ERRCODE='23514'; END IF;
      IF act='request' THEN
        INSERT INTO public.finance_bill_waivers(tenant_id,bill_id,policy_id,reason,requested_by)
          VALUES(t,b.id,policy.id,why,a) RETURNING id INTO ident;
      ELSE
        UPDATE public.finance_bill_waivers SET status='approved',reviewed_by=a,reviewed_at=now(),review_reason=why
          WHERE tenant_id=t AND id=w.id;
        UPDATE public.finance_bills SET status='waived',waived_at=now() WHERE tenant_id=t AND id=b.id;
        ident:=w.id;
      END IF;
    END IF;
  END IF;
  result:=jsonb_build_object('id',ident,'action',act);
  INSERT INTO public.finance_waiver_requests(tenant_id,request_id,actor_id,payload,result) VALUES(t,req,a,p,result);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.finance_waiver_actor(uuid,uuid,text),public.finance_waiver_snapshot(uuid,uuid,text),
  public.finance_waiver_mutate(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finance_waiver_actor(uuid,uuid,text),public.finance_waiver_snapshot(uuid,uuid,text),
  public.finance_waiver_mutate(uuid,uuid,text,uuid,jsonb) TO service_role;

-- Preserve dashboard aggregates while excluding non-cash waivers from open balances.
CREATE OR REPLACE FUNCTION public.get_tenant_dashboard_snapshot(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_allow_ppdb BOOLEAN,
  p_allow_master_data BOOLEAN,
  p_allow_finance BOOLEAN,
  p_period_start TIMESTAMPTZ,
  p_period_end TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_ppdb JSONB := jsonb_build_object('enabled', false);
  v_master_data JSONB := jsonb_build_object('enabled', false);
  v_finance JSONB := jsonb_build_object('enabled', false);
  v_result JSONB;
  v_monthly_trend JSONB := '[]'::JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL
    OR p_allow_ppdb IS NULL OR p_allow_master_data IS NULL OR p_allow_finance IS NULL
    OR p_period_start IS NULL OR p_period_end IS NULL OR p_period_start > p_period_end
    OR p_period_end > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Dashboard request is invalid' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Dashboard tenant is unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF NOT FOUND OR v_profile.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Dashboard access is restricted to active tenant administrators' USING ERRCODE = '42501';
  END IF;

  IF p_allow_ppdb AND v_profile.role <> 'super_admin'
    AND v_profile.module_permissions ? 'ppdb'
    AND (v_profile.module_permissions->>'ppdb') <> 'true' THEN
    RAISE EXCEPTION 'PPDB dashboard access is not permitted' USING ERRCODE = '42501';
  END IF;
  IF p_allow_master_data AND v_profile.role <> 'super_admin'
    AND v_profile.module_permissions ? 'master-data'
    AND (v_profile.module_permissions->>'master-data') <> 'true' THEN
    RAISE EXCEPTION 'Master Data dashboard access is not permitted' USING ERRCODE = '42501';
  END IF;
  IF p_allow_finance AND v_profile.role <> 'super_admin'
    AND v_profile.module_permissions ? 'finance'
    AND (v_profile.module_permissions->>'finance') <> 'true' THEN
    RAISE EXCEPTION 'Finance dashboard access is not permitted' USING ERRCODE = '42501';
  END IF;

  IF p_allow_ppdb THEN
    SELECT jsonb_build_object(
      'enabled', true,
      'total', count(*),
      'accepted', count(*) FILTER (WHERE stage = 'Accepted'),
      'pending', count(*) FILTER (WHERE stage IS NULL OR stage NOT IN ('Accepted', 'Rejected', 'Withdrawn')),
      'stages', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('stage', grouped.stage, 'count', grouped.total) ORDER BY grouped.stage)
        FROM (
          SELECT COALESCE(stage::TEXT, 'Belum ditentukan') AS stage, count(*) AS total
          FROM public.candidates
          WHERE tenant_id = p_tenant_id
          GROUP BY stage
        ) AS grouped
      ), '[]'::JSONB)
    ) INTO v_ppdb
    FROM public.candidates
    WHERE tenant_id = p_tenant_id;
  END IF;

  IF p_allow_master_data THEN
    SELECT jsonb_build_object(
      'enabled', true,
      'activeStudents', count(*) FILTER (WHERE lower(btrim(status)) IN ('active', 'aktif', 'santri aktif')),
      'maleStudents', count(*) FILTER (WHERE lower(btrim(status)) IN ('active', 'aktif', 'santri aktif') AND gender = 'L'),
      'femaleStudents', count(*) FILTER (WHERE lower(btrim(status)) IN ('active', 'aktif', 'santri aktif') AND gender = 'P')
    ) INTO v_master_data
    FROM public.students
    WHERE tenant_id = p_tenant_id;
  END IF;

  IF p_allow_finance THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'month', to_char(month_start AT TIME ZONE 'UTC', 'YYYY-MM'),
      'income', income,
      'expense', expense,
      'walletDeposits', wallet_deposits,
      'walletRedemptions', wallet_redemptions
    ) ORDER BY month_start), '[]'::JSONB)
    INTO v_monthly_trend
    FROM (
      SELECT months.month_start,
        COALESCE(sum(ledger.amount) FILTER (WHERE ledger.entry_type = 'income'), 0) AS income,
        COALESCE(sum(ledger.amount) FILTER (WHERE ledger.entry_type = 'expense'), 0) AS expense,
        COALESCE(sum(ledger.amount) FILTER (WHERE ledger.entry_type = 'custodial_inflow'), 0) AS wallet_deposits,
        COALESCE(sum(ledger.amount) FILTER (WHERE ledger.entry_type = 'custodial_release'), 0) AS wallet_redemptions
      FROM generate_series(
        date_trunc('month', now()) - interval '11 months',
        date_trunc('month', now()),
        interval '1 month'
      ) AS months(month_start)
      LEFT JOIN public.finance_ledger AS ledger
        ON ledger.tenant_id = p_tenant_id
        AND ledger.posted_at >= months.month_start
        AND ledger.posted_at < months.month_start + interval '1 month'
      GROUP BY months.month_start
    ) AS monthly;

    SELECT jsonb_build_object(
      'enabled', true,
      'openBillCount', COALESCE((SELECT count(*) FROM public.finance_bills WHERE tenant_id = p_tenant_id AND status NOT IN ('paid','waived')), 0),
      'outstandingAmount', COALESCE((SELECT sum(greatest(amount - paid_amount, 0)) FROM public.finance_bills WHERE tenant_id = p_tenant_id AND status NOT IN ('paid','waived')), 0),
      'unpaidCount', COALESCE((SELECT count(*) FROM public.finance_bills WHERE tenant_id = p_tenant_id AND status = 'unpaid'), 0),
      'partialCount', COALESCE((SELECT count(*) FROM public.finance_bills WHERE tenant_id = p_tenant_id AND status = 'partial'), 0),
      'verificationCount', COALESCE((SELECT count(*) FROM public.finance_bills WHERE tenant_id = p_tenant_id AND status = 'verification'), 0),
      'periodIncome', COALESCE((SELECT sum(amount) FROM public.finance_ledger WHERE tenant_id = p_tenant_id AND entry_type = 'income' AND posted_at >= p_period_start AND posted_at <= p_period_end), 0),
      'periodExpense', COALESCE((SELECT sum(amount) FROM public.finance_ledger WHERE tenant_id = p_tenant_id AND entry_type = 'expense' AND posted_at >= p_period_start AND posted_at <= p_period_end), 0),
      'periodWalletDeposits', COALESCE((SELECT sum(amount) FROM public.finance_ledger WHERE tenant_id = p_tenant_id AND entry_type = 'custodial_inflow' AND posted_at >= p_period_start AND posted_at <= p_period_end), 0),
      'periodWalletRedemptions', COALESCE((SELECT sum(amount) FROM public.finance_ledger WHERE tenant_id = p_tenant_id AND entry_type = 'custodial_release' AND posted_at >= p_period_start AND posted_at <= p_period_end), 0),
      'walletLiability', COALESCE((SELECT sum(balance) FROM public.cooperative_wallets WHERE tenant_id = p_tenant_id), 0),
      'monthlyTrend', v_monthly_trend
    ) INTO v_finance;
  END IF;

  v_result := jsonb_build_object(
    'ppdb', v_ppdb,
    'masterData', v_master_data,
    'finance', v_finance,
    'periodStart', p_period_start,
    'periodEnd', p_period_end
  );
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_tenant_dashboard_snapshot(UUID, UUID, BOOLEAN, BOOLEAN, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tenant_dashboard_snapshot(UUID, UUID, BOOLEAN, BOOLEAN, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;

COMMENT ON FUNCTION public.get_tenant_dashboard_snapshot(UUID, UUID, BOOLEAN, BOOLEAN, BOOLEAN, TIMESTAMPTZ, TIMESTAMPTZ)
  IS 'Returns tenant-scoped aggregate dashboard metrics after active admin, tenant, and module permission checks.';


COMMIT;
