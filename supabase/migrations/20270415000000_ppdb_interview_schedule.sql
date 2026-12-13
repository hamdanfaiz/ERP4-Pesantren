-- Tenant-scoped PPDB interview scheduling linked to the existing HRIS employee directory.
-- No legacy free-text interviewer/slot fields are removed; the new schedule is the canonical runtime path.
BEGIN;

CREATE TABLE public.ppdb_interview_appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  candidate_id UUID NOT NULL,
  interviewer_employee_id UUID NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  created_by_user_id UUID NOT NULL,
  updated_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, candidate_id)
    REFERENCES public.candidates (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, interviewer_employee_id)
    REFERENCES public.hris_employees (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, updated_by_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK (starts_at < ends_at)
);

CREATE UNIQUE INDEX ppdb_interview_one_scheduled_per_candidate_uq
  ON public.ppdb_interview_appointments (tenant_id, candidate_id)
  WHERE status = 'scheduled';
CREATE INDEX ppdb_interview_candidate_latest_idx
  ON public.ppdb_interview_appointments (tenant_id, candidate_id, updated_at DESC, id DESC);
CREATE INDEX ppdb_interview_scheduled_window_idx
  ON public.ppdb_interview_appointments (tenant_id, starts_at, id)
  WHERE status = 'scheduled';
CREATE INDEX ppdb_interview_employee_window_idx
  ON public.ppdb_interview_appointments (tenant_id, interviewer_employee_id, starts_at, ends_at)
  WHERE status = 'scheduled';

CREATE TABLE public.ppdb_interview_appointment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  appointment_id UUID NOT NULL,
  candidate_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('scheduled', 'rescheduled', 'completed', 'cancelled')),
  previous_interviewer_employee_id UUID,
  next_interviewer_employee_id UUID,
  previous_starts_at TIMESTAMPTZ,
  previous_ends_at TIMESTAMPTZ,
  next_starts_at TIMESTAMPTZ,
  next_ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, appointment_id)
    REFERENCES public.ppdb_interview_appointments (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, candidate_id)
    REFERENCES public.candidates (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, previous_interviewer_employee_id)
    REFERENCES public.hris_employees (tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, next_interviewer_employee_id)
    REFERENCES public.hris_employees (tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX ppdb_interview_events_candidate_idx
  ON public.ppdb_interview_appointment_events (tenant_id, candidate_id, created_at DESC);

ALTER TABLE public.ppdb_interview_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ppdb_interview_appointments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ppdb_interview_appointment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ppdb_interview_appointment_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ppdb_interview_appointments, public.ppdb_interview_appointment_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ppdb_interview_appointments, public.ppdb_interview_appointment_events FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.ppdb_interview_appointments TO service_role;
GRANT SELECT, INSERT ON TABLE public.ppdb_interview_appointment_events TO service_role;

CREATE OR REPLACE FUNCTION public.manage_admin_ppdb_interview_appointment(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_action TEXT,
  p_candidate_id UUID DEFAULT NULL,
  p_interviewer_employee_id UUID DEFAULT NULL,
  p_starts_at TIMESTAMPTZ DEFAULT NULL,
  p_ends_at TIMESTAMPTZ DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_appointment_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_candidate_stage TEXT;
  v_appointment public.ppdb_interview_appointments%ROWTYPE;
  v_previous_status TEXT;
  v_event_type TEXT;
  v_notes TEXT;
  v_previous_interviewer_employee_id UUID;
  v_previous_starts_at TIMESTAMPTZ;
  v_previous_ends_at TIMESTAMPTZ;
  v_target_status TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_action IS NULL
    OR p_action NOT IN ('schedule', 'cancel', 'complete') THEN
    RAISE EXCEPTION 'Parameter jadwal wawancara tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active')
    OR NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id
        AND status = 'active' AND role IN ('admin', 'super_admin')
        AND (NOT (module_permissions ? 'ppdb') OR (module_permissions->>'ppdb')::BOOLEAN)
    ) THEN
    RAISE EXCEPTION 'Admin PPDB aktif pada tenant diperlukan' USING ERRCODE = '42501';
  END IF;

  IF p_action = 'schedule' THEN
    IF p_candidate_id IS NULL OR p_interviewer_employee_id IS NULL
      OR p_starts_at IS NULL OR p_ends_at IS NULL OR p_starts_at >= p_ends_at
      OR p_starts_at <= now() OR p_starts_at > now() + INTERVAL '365 days'
      OR p_ends_at - p_starts_at > INTERVAL '8 hours'
      OR (p_notes IS NOT NULL AND length(p_notes) > 1000) THEN
      RAISE EXCEPTION 'Waktu, calon santri, pewawancara, atau catatan jadwal tidak valid' USING ERRCODE = '22023';
    END IF;

    SELECT stage::TEXT INTO v_candidate_stage
    FROM public.candidates
    WHERE tenant_id = p_tenant_id AND id = p_candidate_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Calon santri tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002'; END IF;
    IF v_candidate_stage <> 'Interview' THEN
      RAISE EXCEPTION 'Jadwal hanya dapat dibuat untuk calon pada tahap wawancara' USING ERRCODE = '23514';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(
      p_tenant_id::TEXT || ':ppdb-interviewer:' || p_interviewer_employee_id::TEXT, 0
    ));
    PERFORM 1 FROM public.hris_employees
    WHERE tenant_id = p_tenant_id AND id = p_interviewer_employee_id AND employment_status = 'active'
    FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pewawancara aktif tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002'; END IF;

    SELECT * INTO v_appointment
    FROM public.ppdb_interview_appointments
    WHERE tenant_id = p_tenant_id AND candidate_id = p_candidate_id AND status = 'scheduled'
    FOR UPDATE;

    IF EXISTS (
      SELECT 1 FROM public.ppdb_interview_appointments other
      WHERE other.tenant_id = p_tenant_id
        AND other.interviewer_employee_id = p_interviewer_employee_id
        AND other.status = 'scheduled'
        AND (v_appointment.id IS NULL OR other.id <> v_appointment.id)
        AND other.starts_at < p_ends_at AND p_starts_at < other.ends_at
    ) THEN
      RAISE EXCEPTION 'Jadwal pewawancara bertabrakan dengan jadwal lain' USING ERRCODE = '23505';
    END IF;

    -- NULL means the caller lacks access to the notes field; preserve an existing value.
    -- An explicitly supplied empty string clears notes for an authorized editor.
    v_notes := CASE WHEN p_notes IS NULL THEN COALESCE(v_appointment.notes, '') ELSE btrim(p_notes) END;
    IF v_appointment.id IS NOT NULL
      AND v_appointment.interviewer_employee_id = p_interviewer_employee_id
      AND v_appointment.starts_at = p_starts_at
      AND v_appointment.ends_at = p_ends_at
      AND v_appointment.notes = v_notes THEN
      RETURN jsonb_build_object('appointmentId', v_appointment.id, 'alreadyApplied', true, 'status', v_appointment.status);
    END IF;

    IF v_appointment.id IS NULL THEN
      INSERT INTO public.ppdb_interview_appointments (
        tenant_id, candidate_id, interviewer_employee_id, starts_at, ends_at, notes,
        created_by_user_id, updated_by_user_id
      ) VALUES (
        p_tenant_id, p_candidate_id, p_interviewer_employee_id, p_starts_at, p_ends_at, v_notes,
        p_actor_user_id, p_actor_user_id
      ) RETURNING * INTO v_appointment;
      v_event_type := 'scheduled';
    ELSE
      v_previous_interviewer_employee_id := v_appointment.interviewer_employee_id;
      v_previous_starts_at := v_appointment.starts_at;
      v_previous_ends_at := v_appointment.ends_at;
      UPDATE public.ppdb_interview_appointments
      SET interviewer_employee_id = p_interviewer_employee_id,
          starts_at = p_starts_at, ends_at = p_ends_at, notes = v_notes,
          updated_by_user_id = p_actor_user_id, updated_at = now()
      WHERE tenant_id = p_tenant_id AND id = v_appointment.id
      RETURNING * INTO v_appointment;
      v_event_type := 'rescheduled';
    END IF;

    INSERT INTO public.ppdb_interview_appointment_events (
      tenant_id, appointment_id, candidate_id, actor_user_id, event_type,
      previous_interviewer_employee_id, next_interviewer_employee_id,
      previous_starts_at, previous_ends_at, next_starts_at, next_ends_at
    ) VALUES (
      p_tenant_id, v_appointment.id, p_candidate_id, p_actor_user_id, v_event_type,
      v_previous_interviewer_employee_id,
      p_interviewer_employee_id,
      v_previous_starts_at,
      v_previous_ends_at,
      p_starts_at, p_ends_at
    );
    RETURN jsonb_build_object('appointmentId', v_appointment.id, 'alreadyApplied', false, 'status', v_appointment.status);
  END IF;

  IF p_appointment_id IS NULL THEN
    RAISE EXCEPTION 'Jadwal wawancara tidak ditemukan' USING ERRCODE = 'P0002';
  END IF;
  SELECT candidate_id INTO v_appointment.candidate_id
  FROM public.ppdb_interview_appointments
  WHERE tenant_id = p_tenant_id AND id = p_appointment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Jadwal wawancara tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM public.candidates
  WHERE tenant_id = p_tenant_id AND id = v_appointment.candidate_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Calon santri tidak ditemukan pada tenant ini' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO v_appointment
  FROM public.ppdb_interview_appointments
  WHERE tenant_id = p_tenant_id AND id = p_appointment_id
  FOR UPDATE;
  v_previous_status := v_appointment.status;
  v_target_status := CASE WHEN p_action = 'complete' THEN 'completed' ELSE 'cancelled' END;
  IF v_previous_status = v_target_status THEN
    RETURN jsonb_build_object('appointmentId', v_appointment.id, 'alreadyApplied', true, 'status', v_appointment.status);
  END IF;
  IF v_previous_status <> 'scheduled' THEN
    RAISE EXCEPTION 'Jadwal tidak dapat diubah dari status ini' USING ERRCODE = '23514';
  END IF;
  IF p_action = 'complete' AND v_appointment.starts_at > now() THEN
    RAISE EXCEPTION 'Jadwal yang belum dimulai belum dapat ditandai selesai' USING ERRCODE = '23514';
  END IF;

  UPDATE public.ppdb_interview_appointments
  SET status = v_target_status, updated_by_user_id = p_actor_user_id, updated_at = now()
  WHERE tenant_id = p_tenant_id AND id = v_appointment.id
  RETURNING * INTO v_appointment;
  v_event_type := CASE WHEN p_action = 'complete' THEN 'completed' ELSE 'cancelled' END;
  INSERT INTO public.ppdb_interview_appointment_events (
    tenant_id, appointment_id, candidate_id, actor_user_id, event_type,
    previous_interviewer_employee_id, previous_starts_at, previous_ends_at
  ) VALUES (
    p_tenant_id, v_appointment.id, v_appointment.candidate_id, p_actor_user_id, v_event_type,
    v_appointment.interviewer_employee_id, v_appointment.starts_at, v_appointment.ends_at
  );
  RETURN jsonb_build_object('appointmentId', v_appointment.id, 'alreadyApplied', false, 'status', v_appointment.status);
END;
$$;

REVOKE ALL ON FUNCTION public.manage_admin_ppdb_interview_appointment(UUID, UUID, TEXT, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_admin_ppdb_interview_appointment(UUID, UUID, TEXT, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID)
  TO service_role;

COMMENT ON TABLE public.ppdb_interview_appointments IS
  'Tenant-scoped PPDB interview appointments linked to active HRIS employees; service-role API only.';
COMMENT ON TABLE public.ppdb_interview_appointment_events IS
  'Audit history for PPDB interview scheduling; records identifiers and timestamps, not candidate contact or score data.';
COMMENT ON FUNCTION public.manage_admin_ppdb_interview_appointment(UUID, UUID, TEXT, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID) IS
  'Schedules, reschedules, completes, or cancels an interview with tenant validation, employee conflict locks, and audit events.';

COMMIT;
