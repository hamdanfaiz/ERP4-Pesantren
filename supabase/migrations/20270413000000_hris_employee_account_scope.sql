-- Link Pegawai accounts to their HRIS record and limit self-service attendance.
-- Existing tenant administrators retain tenant-wide HRIS permissions.
BEGIN;

CREATE TABLE public.hris_employee_account_link_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  employee_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  previous_linked_user_id UUID,
  linked_user_id UUID,
  action TEXT NOT NULL CHECK (action IN ('linked', 'unlinked', 'reassigned', 'unchanged')),
  client_request_id UUID NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, employee_id) REFERENCES public.hris_employees(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX hris_employee_account_link_events_tenant_employee_idx
  ON public.hris_employee_account_link_events (tenant_id, employee_id, occurred_at DESC, id DESC);

ALTER TABLE public.hris_employee_account_link_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hris_employee_account_link_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hris_employee_account_link_events FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.link_hris_employee_account(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_employee_id UUID,
  p_linked_user_id UUID,
  p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_role TEXT;
  v_actor_permissions JSONB;
  v_existing public.hris_employee_account_link_events%ROWTYPE;
  v_employee public.hris_employees%ROWTYPE;
  v_previous_linked_user_id UUID;
  v_action TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_employee_id IS NULL OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Tenant, actor, employee, and request are required' USING ERRCODE = '22023';
  END IF;

  PERFORM public.hris_assert_admin(p_tenant_id, p_actor_user_id);
  SELECT role::TEXT, module_permissions INTO v_actor_role, v_actor_permissions
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active'
  FOR SHARE;
  IF v_actor_role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Only tenant administrators can link HRIS accounts' USING ERRCODE = '42501';
  END IF;
  IF (
    v_actor_permissions ? 'hris.tab.employees'
    AND (jsonb_typeof(v_actor_permissions -> 'hris.tab.employees') <> 'boolean'
      OR v_actor_permissions ->> 'hris.tab.employees' <> 'true')
  ) OR (
    v_actor_permissions ? 'hris.action.manage-employees'
    AND (jsonb_typeof(v_actor_permissions -> 'hris.action.manage-employees') <> 'boolean'
      OR v_actor_permissions ->> 'hris.action.manage-employees' <> 'true')
  ) OR (
    v_actor_permissions ? 'hris.field.employee-directory'
    AND (jsonb_typeof(v_actor_permissions -> 'hris.field.employee-directory') <> 'boolean'
      OR v_actor_permissions ->> 'hris.field.employee-directory' <> 'true')
  ) OR (
    v_actor_permissions ? 'hris.field.employee-account-link'
    AND (jsonb_typeof(v_actor_permissions -> 'hris.field.employee-account-link') <> 'boolean'
      OR v_actor_permissions ->> 'hris.field.employee-account-link' <> 'true')
  ) THEN
    RAISE EXCEPTION 'HRIS employee account linking is not permitted' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'hris-account-link-request:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0
  ));
  SELECT * INTO v_existing
  FROM public.hris_employee_account_link_events
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.actor_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.employee_id IS DISTINCT FROM p_employee_id
      OR v_existing.linked_user_id IS DISTINCT FROM p_linked_user_id THEN
      RAISE EXCEPTION 'Request identifier was already used for another account link' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object(
      'employeeId', v_existing.employee_id,
      'linkedUserId', v_existing.linked_user_id,
      'action', v_existing.action,
      'replayed', true
    );
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'hris-employee-account-link:' || p_tenant_id::TEXT || ':' || p_employee_id::TEXT, 0
  ));
  SELECT * INTO v_employee
  FROM public.hris_employees
  WHERE tenant_id = p_tenant_id AND id = p_employee_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found' USING ERRCODE = 'P0002'; END IF;
  v_previous_linked_user_id := v_employee.linked_user_id;

  IF p_linked_user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE tenant_id = p_tenant_id
      AND user_id = p_linked_user_id
      AND role = 'pegawai'
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active Pegawai account in this tenant is required' USING ERRCODE = '42501';
  END IF;

  v_action := CASE
    WHEN v_employee.linked_user_id IS NOT DISTINCT FROM p_linked_user_id THEN 'unchanged'
    WHEN v_employee.linked_user_id IS NULL THEN 'linked'
    WHEN p_linked_user_id IS NULL THEN 'unlinked'
    ELSE 'reassigned'
  END;

  IF v_action <> 'unchanged' THEN
    UPDATE public.hris_employees
    SET linked_user_id = p_linked_user_id,
        updated_by_user_id = p_actor_user_id,
        updated_at = now()
    WHERE tenant_id = p_tenant_id AND id = p_employee_id
    RETURNING * INTO v_employee;
  END IF;

  INSERT INTO public.hris_employee_account_link_events (
    tenant_id, employee_id, actor_user_id, previous_linked_user_id,
    linked_user_id, action, client_request_id
  ) VALUES (
    p_tenant_id, p_employee_id, p_actor_user_id, v_previous_linked_user_id,
    p_linked_user_id, v_action, p_client_request_id
  );

  RETURN jsonb_build_object(
    'employeeId', p_employee_id,
    'linkedUserId', p_linked_user_id,
    'action', v_action,
    'replayed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.link_hris_employee_account(UUID, UUID, UUID, UUID, UUID)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.link_hris_employee_account(UUID, UUID, UUID, UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.record_hris_attendance(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_employee_id UUID,
  p_work_date DATE,
  p_attendance_status TEXT,
  p_check_in_at TIMESTAMPTZ,
  p_check_out_at TIMESTAMPTZ,
  p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_prior public.hris_attendance_events%ROWTYPE;
  v_attendance public.hris_attendance%ROWTYPE;
  v_actor_role TEXT;
  v_actor_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Tenant and actor are required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT role::TEXT, COALESCE(module_permissions, '{}'::JSONB)
  INTO v_actor_role, v_actor_permissions
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active'
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun tidak aktif pada tenant ini' USING ERRCODE = '42501';
  END IF;

  IF v_actor_role IN ('admin', 'super_admin') THEN
    PERFORM public.hris_assert_admin(p_tenant_id, p_actor_user_id);
  ELSIF v_actor_role = 'pegawai' THEN
    IF jsonb_typeof(v_actor_permissions -> 'hris') IS DISTINCT FROM 'boolean'
      OR (v_actor_permissions ->> 'hris') IS DISTINCT FROM 'true'
      OR jsonb_typeof(v_actor_permissions -> 'hris.tab.employees') IS DISTINCT FROM 'boolean'
      OR (v_actor_permissions ->> 'hris.tab.employees') IS DISTINCT FROM 'true'
      OR jsonb_typeof(v_actor_permissions -> 'hris.tab.attendance') IS DISTINCT FROM 'boolean'
      OR (v_actor_permissions ->> 'hris.tab.attendance') IS DISTINCT FROM 'true'
      OR jsonb_typeof(v_actor_permissions -> 'hris.action.record-attendance') IS DISTINCT FROM 'boolean'
      OR (v_actor_permissions ->> 'hris.action.record-attendance') IS DISTINCT FROM 'true'
      OR jsonb_typeof(v_actor_permissions -> 'hris.field.employee-directory') IS DISTINCT FROM 'boolean'
      OR (v_actor_permissions ->> 'hris.field.employee-directory') IS DISTINCT FROM 'true'
      OR jsonb_typeof(v_actor_permissions -> 'hris.field.attendance-records') IS DISTINCT FROM 'boolean'
      OR (v_actor_permissions ->> 'hris.field.attendance-records') IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'HRIS attendance is not permitted' USING ERRCODE = '42501';
    END IF;
    IF p_employee_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.hris_employees
      WHERE tenant_id = p_tenant_id AND id = p_employee_id
        AND linked_user_id = p_actor_user_id AND employment_status = 'active'
    ) THEN
      RAISE EXCEPTION 'Pegawai may only record attendance for their linked employee record' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'HRIS attendance is not permitted for this role' USING ERRCODE = '42501';
  END IF;

  IF p_employee_id IS NULL OR p_work_date IS NULL OR p_client_request_id IS NULL
    OR p_attendance_status IS NULL OR p_attendance_status NOT IN ('present', 'late', 'absent', 'leave', 'remote')
    OR (p_attendance_status IN ('present', 'late', 'remote') AND p_check_in_at IS NULL)
    OR (p_attendance_status IN ('absent', 'leave') AND (p_check_in_at IS NOT NULL OR p_check_out_at IS NOT NULL))
    OR (p_check_out_at IS NOT NULL AND (p_check_in_at IS NULL OR p_check_out_at <= p_check_in_at)) THEN
    RAISE EXCEPTION 'Data kehadiran tidak valid' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('hris-attendance-request:' || p_tenant_id::TEXT || ':' || p_client_request_id::TEXT, 0));
  SELECT * INTO v_prior FROM public.hris_attendance_events
  WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id FOR UPDATE;
  IF FOUND THEN
    IF v_prior.actor_user_id <> p_actor_user_id OR v_prior.employee_id <> p_employee_id
      OR v_prior.work_date <> p_work_date OR v_prior.attendance_status <> p_attendance_status
      OR v_prior.check_in_at IS DISTINCT FROM p_check_in_at
      OR v_prior.check_out_at IS DISTINCT FROM p_check_out_at THEN
      RAISE EXCEPTION 'ID permintaan kehadiran telah digunakan untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    SELECT * INTO v_attendance FROM public.hris_attendance
    WHERE tenant_id = p_tenant_id AND id = v_prior.attendance_id;
    RETURN jsonb_build_object('id', v_attendance.id, 'workDate', v_attendance.work_date,
      'status', v_attendance.attendance_status, 'replayed', true);
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('hris-attendance-day:' || p_tenant_id::TEXT || ':' || p_employee_id::TEXT || ':' || p_work_date::TEXT, 0));
  IF NOT EXISTS (
    SELECT 1 FROM public.hris_employees
    WHERE tenant_id = p_tenant_id AND id = p_employee_id AND employment_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Pegawai aktif tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.hris_attendance (
    tenant_id, employee_id, work_date, attendance_status, check_in_at, check_out_at, recorded_by_user_id
  ) VALUES (
    p_tenant_id, p_employee_id, p_work_date, p_attendance_status, p_check_in_at, p_check_out_at, p_actor_user_id
  )
  ON CONFLICT (tenant_id, employee_id, work_date) DO UPDATE SET
    attendance_status = EXCLUDED.attendance_status,
    check_in_at = EXCLUDED.check_in_at,
    check_out_at = EXCLUDED.check_out_at,
    recorded_by_user_id = p_actor_user_id,
    updated_at = now()
  RETURNING * INTO v_attendance;
  INSERT INTO public.hris_attendance_events (
    tenant_id, attendance_id, employee_id, actor_user_id, client_request_id,
    work_date, attendance_status, check_in_at, check_out_at
  ) VALUES (
    p_tenant_id, v_attendance.id, p_employee_id, p_actor_user_id, p_client_request_id,
    p_work_date, p_attendance_status, p_check_in_at, p_check_out_at
  );
  RETURN jsonb_build_object('id', v_attendance.id, 'workDate', v_attendance.work_date,
    'status', v_attendance.attendance_status, 'replayed', false);
END;
$$;

REVOKE ALL ON FUNCTION public.record_hris_attendance(UUID, UUID, UUID, DATE, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_hris_attendance(UUID, UUID, UUID, DATE, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.enforce_hris_pegawai_attendance_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_actor_role TEXT;
BEGIN
  SELECT role::TEXT INTO v_actor_role
  FROM public.profiles
  WHERE tenant_id = NEW.tenant_id AND user_id = NEW.recorded_by_user_id AND status = 'active';

  IF v_actor_role = 'pegawai' AND NOT EXISTS (
    SELECT 1 FROM public.hris_employees
    WHERE tenant_id = NEW.tenant_id
      AND id = NEW.employee_id
      AND linked_user_id = NEW.recorded_by_user_id
  ) THEN
    RAISE EXCEPTION 'Pegawai may only record attendance for their linked employee record' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_hris_pegawai_attendance_scope()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER hris_attendance_pegawai_scope_guard
  BEFORE INSERT OR UPDATE OF tenant_id, employee_id, recorded_by_user_id
  ON public.hris_attendance
  FOR EACH ROW EXECUTE FUNCTION public.enforce_hris_pegawai_attendance_scope();

COMMENT ON TABLE public.hris_employee_account_link_events IS
  'Append-only account-to-employee mapping audit; contains identifiers only, retains historical account UUIDs without profile foreign keys, and is inaccessible to browser roles.';

COMMIT;
