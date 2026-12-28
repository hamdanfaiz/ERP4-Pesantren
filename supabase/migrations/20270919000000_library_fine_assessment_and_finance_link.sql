-- Tenant-configured library late fees. Disabled by default; no existing loan or
-- Finance ledger row is rewritten. Issuance creates a normal Finance bill.
BEGIN;

CREATE TABLE public.library_fine_policies (
  tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE RESTRICT,
  enabled BOOLEAN NOT NULL DEFAULT false,
  fee_type_reference_domain TEXT GENERATED ALWAYS AS ('finance_fee_type') STORED,
  fee_type_reference_id UUID,
  daily_rate NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (daily_rate >= 0 AND daily_rate = trunc(daily_rate) AND daily_rate <= 1000000000),
  grace_days INTEGER NOT NULL DEFAULT 0 CHECK (grace_days BETWEEN 0 AND 90),
  maximum_amount NUMERIC(14,2)
    CHECK (maximum_amount IS NULL OR (maximum_amount > 0 AND maximum_amount = trunc(maximum_amount) AND maximum_amount <= 999999999999)),
  version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_by_user_id UUID NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (NOT enabled OR (fee_type_reference_id IS NOT NULL AND daily_rate > 0)),
  FOREIGN KEY (tenant_id, fee_type_reference_domain, fee_type_reference_id)
    REFERENCES public.tenant_reference_items (tenant_id, domain, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, updated_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE public.library_fine_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  circulation_id UUID NOT NULL,
  student_id UUID NOT NULL,
  fee_type_reference_domain TEXT GENERATED ALWAYS AS ('finance_fee_type') STORED,
  fee_type_reference_id UUID NOT NULL,
  fee_type_name TEXT NOT NULL CHECK (length(btrim(fee_type_name)) BETWEEN 1 AND 160),
  finance_period TEXT NOT NULL CHECK (length(btrim(finance_period)) BETWEEN 1 AND 80),
  policy_version BIGINT NOT NULL CHECK (policy_version > 0),
  due_on DATE NOT NULL,
  returned_on DATE NOT NULL CHECK (returned_on >= due_on),
  days_late INTEGER NOT NULL CHECK (days_late BETWEEN 1 AND 365000),
  grace_days INTEGER NOT NULL CHECK (grace_days BETWEEN 0 AND 90),
  charged_days INTEGER NOT NULL CHECK (charged_days BETWEEN 1 AND 365000),
  daily_rate NUMERIC(14,2) NOT NULL CHECK (daily_rate > 0 AND daily_rate = trunc(daily_rate)),
  maximum_amount NUMERIC(14,2)
    CHECK (maximum_amount IS NULL OR (maximum_amount > 0 AND maximum_amount = trunc(maximum_amount) AND maximum_amount <= 999999999999)),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0 AND amount = trunc(amount)),
  status TEXT NOT NULL DEFAULT 'assessed' CHECK (status IN ('assessed', 'issued', 'waived')),
  finance_bill_id UUID,
  assessed_by_user_id UUID NOT NULL,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by_user_id UUID,
  decided_at TIMESTAMPTZ,
  waiver_reason TEXT CHECK (waiver_reason IS NULL OR length(btrim(waiver_reason)) BETWEEN 10 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, circulation_id),
  FOREIGN KEY (tenant_id, circulation_id)
    REFERENCES public.library_circulations (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, student_id)
    REFERENCES public.students (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, fee_type_reference_domain, fee_type_reference_id)
    REFERENCES public.tenant_reference_items (tenant_id, domain, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, finance_bill_id)
    REFERENCES public.finance_bills (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, assessed_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, decided_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK (
    (status = 'assessed' AND finance_bill_id IS NULL AND decided_by_user_id IS NULL AND decided_at IS NULL AND waiver_reason IS NULL)
    OR (status = 'issued' AND finance_bill_id IS NOT NULL AND decided_by_user_id IS NOT NULL AND decided_at IS NOT NULL AND waiver_reason IS NULL)
    OR (status = 'waived' AND finance_bill_id IS NULL AND decided_by_user_id IS NOT NULL AND decided_at IS NOT NULL AND waiver_reason IS NOT NULL)
  )
);

CREATE INDEX library_fine_assessments_tenant_status_idx
  ON public.library_fine_assessments (tenant_id, status, assessed_at DESC, id DESC);
CREATE INDEX library_fine_assessments_bill_idx
  ON public.library_fine_assessments (tenant_id, finance_bill_id) WHERE finance_bill_id IS NOT NULL;

CREATE TABLE public.library_fine_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  assessment_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('assessed', 'issued', 'waived')),
  actor_user_id UUID NOT NULL,
  finance_bill_id UUID,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0 AND amount = trunc(amount)),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, assessment_id)
    REFERENCES public.library_fine_assessments (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, finance_bill_id)
    REFERENCES public.finance_bills (tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX library_fine_events_tenant_assessment_idx
  ON public.library_fine_events (tenant_id, assessment_id, created_at, id);

CREATE TABLE public.library_fine_write_requests (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  client_request_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('issue', 'waive')),
  request_payload JSONB NOT NULL CHECK (jsonb_typeof(request_payload) = 'object'),
  result JSONB NOT NULL CHECK (jsonb_typeof(result) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, actor_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TRIGGER library_fine_assessments_set_updated_at BEFORE UPDATE ON public.library_fine_assessments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
ALTER TABLE public.library_fine_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_fine_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE public.library_fine_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_fine_assessments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.library_fine_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_fine_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.library_fine_write_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_fine_write_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.library_fine_policies, public.library_fine_assessments,
  public.library_fine_events, public.library_fine_write_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.library_fine_policies TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.library_fine_assessments TO service_role;
GRANT SELECT, INSERT ON TABLE public.library_fine_events, public.library_fine_write_requests TO service_role;

CREATE OR REPLACE FUNCTION public.save_tenant_library_fine_policy(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_enabled BOOLEAN, p_fee_type_reference_id UUID, p_daily_rate NUMERIC,
  p_grace_days INTEGER, p_maximum_amount NUMERIC, p_expected_version BIGINT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_role TEXT;
  v_policy public.library_fine_policies%ROWTYPE;
  v_fee_name TEXT;
  v_version BIGINT;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_expected_version IS NULL
    OR p_expected_version < 0 OR p_enabled IS NULL OR p_daily_rate IS NULL
    OR p_daily_rate < 0 OR p_daily_rate <> trunc(p_daily_rate) OR p_daily_rate > 1000000000
    OR p_grace_days IS NULL OR p_grace_days NOT BETWEEN 0 AND 90
    OR (p_maximum_amount IS NOT NULL AND (p_maximum_amount <= 0 OR p_maximum_amount <> trunc(p_maximum_amount) OR p_maximum_amount > 999999999999))
    OR p_expected_role NOT IN ('admin', 'super_admin')
    OR (p_enabled AND (p_fee_type_reference_id IS NULL OR p_daily_rate <= 0)) THEN
    RAISE EXCEPTION 'Pengaturan denda perpustakaan tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role::text)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS DISTINCT FROM p_expected_role THEN
    RAISE EXCEPTION 'Profil Admin aktif tidak ditemukan pada tenant' USING ERRCODE = '42501';
  END IF;
  IF p_fee_type_reference_id IS NOT NULL THEN
    IF p_enabled THEN
      SELECT name INTO v_fee_name FROM public.tenant_reference_items
      WHERE tenant_id = p_tenant_id AND domain = 'finance_fee_type'
        AND id = p_fee_type_reference_id AND status = 'active'
        AND organization_unit_id IS NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'Pilih jenis tagihan Finance aktif yang berlaku untuk seluruh tenant' USING ERRCODE = '23503'; END IF;
    END IF;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('library-fine-policy:' || p_tenant_id::text, 0));
  SELECT * INTO v_policy FROM public.library_fine_policies WHERE tenant_id = p_tenant_id FOR UPDATE;
  IF FOUND THEN
    IF v_policy.version <> p_expected_version THEN
      RAISE EXCEPTION 'Pengaturan denda berubah. Muat ulang sebelum menyimpan.' USING ERRCODE = 'PT409';
    END IF;
    UPDATE public.library_fine_policies SET enabled = p_enabled,
      fee_type_reference_id = CASE WHEN p_enabled THEN p_fee_type_reference_id ELSE NULL END, daily_rate = p_daily_rate,
      grace_days = p_grace_days, maximum_amount = p_maximum_amount,
      updated_by_user_id = p_actor_user_id, updated_at = now(), version = version + 1
    WHERE tenant_id = p_tenant_id RETURNING * INTO v_policy;
  ELSE
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'Pengaturan denda belum tersedia. Muat ulang sebelum menyimpan.' USING ERRCODE = 'PT409';
    END IF;
    INSERT INTO public.library_fine_policies (tenant_id, enabled, fee_type_reference_id, daily_rate,
      grace_days, maximum_amount, version, updated_by_user_id)
    VALUES (p_tenant_id, p_enabled, CASE WHEN p_enabled THEN p_fee_type_reference_id ELSE NULL END, p_daily_rate,
      p_grace_days, p_maximum_amount, 1, p_actor_user_id) RETURNING * INTO v_policy;
  END IF;
  RETURN jsonb_build_object('success', true, 'policy', jsonb_build_object(
    'enabled', v_policy.enabled, 'feeTypeReferenceId', v_policy.fee_type_reference_id,
    'feeTypeName', v_fee_name, 'dailyRate', v_policy.daily_rate,
    'graceDays', v_policy.grace_days, 'maximumAmount', v_policy.maximum_amount,
    'version', v_policy.version, 'updatedAt', v_policy.updated_at));
END;
$$;

CREATE OR REPLACE FUNCTION public.return_tenant_library_book(
  p_tenant_id UUID, p_circulation_id UUID, p_returned_on DATE,
  p_actor_user_id UUID, p_expected_role TEXT, p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_role TEXT;
  v_circulation public.library_circulations%ROWTYPE;
  v_request public.library_write_requests%ROWTYPE;
  v_policy public.library_fine_policies%ROWTYPE;
  v_fee_name TEXT;
  v_payload JSONB;
  v_days_late INTEGER := 0;
  v_charged_days INTEGER := 0;
  v_fine_amount NUMERIC := 0;
  v_fine_id UUID;
BEGIN
  IF p_tenant_id IS NULL OR p_circulation_id IS NULL OR p_returned_on IS NULL
    OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR p_expected_role IS NULL OR p_expected_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Data pengembalian buku tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role::text)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin', 'ustadz') OR v_role <> p_expected_role THEN
    RAISE EXCEPTION 'Profil aktif tidak berwenang mencatat pengembalian' USING ERRCODE = '42501';
  END IF;
  v_payload := jsonb_build_object('circulationId', p_circulation_id, 'returnedOn', p_returned_on);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'library-request:' || p_tenant_id::text || ':' || p_client_request_id::text, 0
  ));
  SELECT * INTO v_request FROM public.library_write_requests
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_request.actor_user_id IS DISTINCT FROM p_actor_user_id OR v_request.action IS DISTINCT FROM 'return'
      OR v_request.request_payload IS DISTINCT FROM v_payload THEN
      RAISE EXCEPTION 'Kunci permintaan pengembalian telah digunakan untuk payload berbeda' USING ERRCODE = '23505';
    END IF;
    SELECT id, amount INTO v_fine_id, v_fine_amount FROM public.library_fine_assessments
    WHERE tenant_id = p_tenant_id AND circulation_id = p_circulation_id;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true,
      'circulationId', v_request.result_id, 'fineAssessmentId', v_fine_id,
      'fineAmount', COALESCE(v_fine_amount, 0));
  END IF;
  SELECT * INTO v_circulation FROM public.library_circulations
  WHERE tenant_id = p_tenant_id AND id = p_circulation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaksi peminjaman tidak ditemukan pada tenant' USING ERRCODE = 'P0002'; END IF;
  IF v_circulation.status = 'returned' THEN
    RAISE EXCEPTION 'Buku sudah tercatat dikembalikan' USING ERRCODE = '23514';
  END IF;
  IF p_returned_on < v_circulation.borrowed_on THEN
    RAISE EXCEPTION 'Tanggal pengembalian mendahului tanggal peminjaman' USING ERRCODE = '22023';
  END IF;
  UPDATE public.library_circulations SET status = 'returned', returned_on = p_returned_on
  WHERE tenant_id = p_tenant_id AND id = p_circulation_id;
  SELECT * INTO v_policy FROM public.library_fine_policies WHERE tenant_id = p_tenant_id FOR SHARE;
  IF FOUND AND v_policy.enabled THEN
    SELECT name INTO v_fee_name FROM public.tenant_reference_items
    WHERE tenant_id = p_tenant_id AND domain = 'finance_fee_type' AND id = v_policy.fee_type_reference_id;
    v_days_late := greatest(p_returned_on - v_circulation.due_on, 0);
    v_charged_days := greatest(v_days_late - v_policy.grace_days, 0);
    IF v_charged_days > 0 THEN
      v_fine_amount := v_policy.daily_rate * v_charged_days;
      IF v_policy.maximum_amount IS NOT NULL THEN v_fine_amount := least(v_fine_amount, v_policy.maximum_amount); END IF;
      IF v_fine_amount > 0 THEN
        IF v_fine_amount > 999999999999.99 THEN
          RAISE EXCEPTION 'Nominal denda melebihi batas tagihan Finance' USING ERRCODE = '22003';
        END IF;
        INSERT INTO public.library_fine_assessments (
          tenant_id, circulation_id, student_id, fee_type_reference_id, fee_type_name,
          finance_period, policy_version, due_on, returned_on, days_late, grace_days,
          charged_days, daily_rate, maximum_amount, amount, assessed_by_user_id
        ) VALUES (
          p_tenant_id, p_circulation_id, v_circulation.student_id, v_policy.fee_type_reference_id,
          v_fee_name, 'LIBFINE:' || p_circulation_id::text, v_policy.version,
          v_circulation.due_on, p_returned_on, v_days_late, v_policy.grace_days,
          v_charged_days, v_policy.daily_rate, v_policy.maximum_amount, v_fine_amount, p_actor_user_id
        ) RETURNING id INTO v_fine_id;
        INSERT INTO public.library_fine_events (tenant_id, assessment_id, event_type, actor_user_id, amount)
        VALUES (p_tenant_id, v_fine_id, 'assessed', p_actor_user_id, v_fine_amount);
      END IF;
    END IF;
  END IF;
  INSERT INTO public.library_write_requests
    (tenant_id, client_request_id, actor_user_id, action, request_payload, result_id)
  VALUES (p_tenant_id, p_client_request_id, p_actor_user_id, 'return', v_payload, p_circulation_id);
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false,
    'circulationId', p_circulation_id, 'fineAssessmentId', v_fine_id,
    'fineAmount', COALESCE(v_fine_amount, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_tenant_library_fine(
  p_tenant_id UUID, p_assessment_id UUID, p_actor_user_id UUID,
  p_expected_role TEXT, p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_role TEXT;
  v_fine public.library_fine_assessments%ROWTYPE;
  v_bill public.finance_bills%ROWTYPE;
  v_request public.library_fine_write_requests%ROWTYPE;
  v_result JSONB;
  v_fee_type_name TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_assessment_id IS NULL OR p_actor_user_id IS NULL
    OR p_client_request_id IS NULL OR p_expected_role IS NULL
    OR p_expected_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Permintaan penerbitan denda tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role::text)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS DISTINCT FROM p_expected_role THEN RAISE EXCEPTION 'Profil Admin aktif tidak ditemukan pada tenant' USING ERRCODE = '42501'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('library-fine-request:' || p_tenant_id::text || ':' || p_client_request_id::text, 0));
  SELECT * INTO v_request FROM public.library_fine_write_requests
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_request.actor_user_id IS DISTINCT FROM p_actor_user_id OR v_request.action IS DISTINCT FROM 'issue'
      OR v_request.request_payload IS DISTINCT FROM jsonb_build_object('assessmentId', p_assessment_id) THEN
      RAISE EXCEPTION 'Kunci permintaan denda sudah digunakan untuk tindakan berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN v_request.result;
  END IF;
  SELECT * INTO v_fine FROM public.library_fine_assessments
  WHERE tenant_id = p_tenant_id AND id = p_assessment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Penilaian denda tidak ditemukan pada tenant' USING ERRCODE = 'P0002'; END IF;
  IF v_fine.status = 'waived' THEN RAISE EXCEPTION 'Denda sudah dibebaskan' USING ERRCODE = '23514'; END IF;
  IF v_fine.status = 'assessed' THEN
    SELECT name INTO v_fee_type_name FROM public.tenant_reference_items
    WHERE tenant_id = p_tenant_id AND domain = 'finance_fee_type'
      AND id = v_fine.fee_type_reference_id AND status = 'active'
      AND organization_unit_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Jenis tagihan denda tidak lagi aktif. Perbarui referensi Finance sebelum menerbitkan.' USING ERRCODE = '23503'; END IF;
    PERFORM public.create_tenant_finance_bills(
      p_tenant_id, p_actor_user_id, p_expected_role,
      jsonb_build_array(jsonb_build_object('studentId', v_fine.student_id,
        'feeType', v_fee_type_name, 'period', v_fine.finance_period, 'amount', v_fine.amount)),
      p_client_request_id
    );
    SELECT * INTO v_bill FROM public.finance_bills
    WHERE tenant_id = p_tenant_id AND student_id = v_fine.student_id
      AND fee_type_reference_id = v_fine.fee_type_reference_id
      AND fee_type = v_fee_type_name AND period = v_fine.finance_period
    FOR UPDATE;
    IF NOT FOUND OR v_bill.amount IS DISTINCT FROM v_fine.amount THEN
      RAISE EXCEPTION 'Tagihan Finance hasil penerbitan tidak cocok dengan penilaian denda' USING ERRCODE = '23514';
    END IF;
    UPDATE public.library_fine_assessments SET status = 'issued', finance_bill_id = v_bill.id,
      decided_by_user_id = p_actor_user_id, decided_at = now()
    WHERE tenant_id = p_tenant_id AND id = p_assessment_id;
    INSERT INTO public.library_fine_events (tenant_id, assessment_id, event_type, actor_user_id, finance_bill_id, amount)
    VALUES (p_tenant_id, p_assessment_id, 'issued', p_actor_user_id, v_bill.id, v_fine.amount);
  ELSE
    SELECT * INTO v_bill FROM public.finance_bills WHERE tenant_id = p_tenant_id AND id = v_fine.finance_bill_id;
  END IF;
  v_result := jsonb_build_object('success', true, 'alreadyApplied', v_fine.status = 'issued',
    'assessmentId', p_assessment_id, 'financeBillId', v_bill.id, 'amount', v_fine.amount);
  INSERT INTO public.library_fine_write_requests
    (tenant_id, client_request_id, actor_user_id, action, request_payload, result)
  VALUES (p_tenant_id, p_client_request_id, p_actor_user_id, 'issue',
    jsonb_build_object('assessmentId', p_assessment_id), v_result);
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.waive_tenant_library_fine(
  p_tenant_id UUID, p_assessment_id UUID, p_actor_user_id UUID,
  p_expected_role TEXT, p_reason TEXT, p_client_request_id UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_role TEXT;
  v_fine public.library_fine_assessments%ROWTYPE;
  v_request public.library_fine_write_requests%ROWTYPE;
  v_result JSONB;
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
BEGIN
  IF p_tenant_id IS NULL OR p_assessment_id IS NULL OR p_actor_user_id IS NULL
    OR p_client_request_id IS NULL OR p_expected_role IS NULL
    OR p_expected_role NOT IN ('admin', 'super_admin')
    OR length(v_reason) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'Alasan atau permintaan pembebasan denda tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(role::text)) INTO v_role FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS DISTINCT FROM p_expected_role THEN RAISE EXCEPTION 'Profil Admin aktif tidak ditemukan pada tenant' USING ERRCODE = '42501'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('library-fine-request:' || p_tenant_id::text || ':' || p_client_request_id::text, 0));
  SELECT * INTO v_request FROM public.library_fine_write_requests
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF v_request.actor_user_id IS DISTINCT FROM p_actor_user_id OR v_request.action IS DISTINCT FROM 'waive'
      OR v_request.request_payload IS DISTINCT FROM jsonb_build_object('assessmentId', p_assessment_id, 'reason', v_reason) THEN
      RAISE EXCEPTION 'Kunci permintaan denda sudah digunakan untuk tindakan berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN v_request.result;
  END IF;
  SELECT * INTO v_fine FROM public.library_fine_assessments
  WHERE tenant_id = p_tenant_id AND id = p_assessment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Penilaian denda tidak ditemukan pada tenant' USING ERRCODE = 'P0002'; END IF;
  IF v_fine.status = 'issued' THEN RAISE EXCEPTION 'Tagihan denda sudah diterbitkan; gunakan proses pembebasan Finance' USING ERRCODE = '23514'; END IF;
  IF v_fine.status = 'assessed' THEN
    UPDATE public.library_fine_assessments SET status = 'waived', decided_by_user_id = p_actor_user_id,
      decided_at = now(), waiver_reason = v_reason
    WHERE tenant_id = p_tenant_id AND id = p_assessment_id;
    INSERT INTO public.library_fine_events (tenant_id, assessment_id, event_type, actor_user_id, amount, reason)
    VALUES (p_tenant_id, p_assessment_id, 'waived', p_actor_user_id, v_fine.amount, v_reason);
  END IF;
  v_result := jsonb_build_object('success', true, 'alreadyApplied', v_fine.status = 'waived',
    'assessmentId', p_assessment_id, 'status', 'waived');
  INSERT INTO public.library_fine_write_requests
    (tenant_id, client_request_id, actor_user_id, action, request_payload, result)
  VALUES (p_tenant_id, p_client_request_id, p_actor_user_id, 'waive',
    jsonb_build_object('assessmentId', p_assessment_id, 'reason', v_reason), v_result);
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tenant_library_fine_policy(UUID, UUID, TEXT, BOOLEAN, UUID, NUMERIC, INTEGER, NUMERIC, BIGINT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_tenant_library_fine_policy(UUID, UUID, TEXT, BOOLEAN, UUID, NUMERIC, INTEGER, NUMERIC, BIGINT) TO service_role;
REVOKE ALL ON FUNCTION public.issue_tenant_library_fine(UUID, UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_tenant_library_fine(UUID, UUID, UUID, TEXT, UUID) TO service_role;
REVOKE ALL ON FUNCTION public.waive_tenant_library_fine(UUID, UUID, UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waive_tenant_library_fine(UUID, UUID, UUID, TEXT, TEXT, UUID) TO service_role;

COMMENT ON TABLE public.library_fine_policies IS 'Tenant fee settings for future library returns; disabled by default and versioned for optimistic concurrency.';
COMMENT ON TABLE public.library_fine_assessments IS 'Immutable assessment snapshot at book return; issuance is a normal Finance bill and does not post cash to finance_ledger.';
COMMENT ON TABLE public.library_fine_events IS 'Append-only tenant audit trail for fine assessment, issuance, and waiver.';

COMMIT;
