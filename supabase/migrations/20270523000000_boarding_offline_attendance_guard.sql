-- Offline writes must not overwrite a status changed since the device's snapshot.
BEGIN;

CREATE OR REPLACE FUNCTION public.set_boarding_attendance_offline_status(
  p_tenant_id UUID, p_student_id UUID, p_attendance_date DATE, p_status TEXT,
  p_actor_user_id UUID, p_expected_role TEXT, p_client_request_id UUID,
  p_expected_status TEXT, p_expected_marked_at TIMESTAMPTZ
) RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_record public.boarding_attendance_records%ROWTYPE;
BEGIN
  IF (p_expected_status IS NULL) <> (p_expected_marked_at IS NULL)
    OR (p_expected_status IS NOT NULL AND p_expected_status NOT IN ('Hadir', 'Ghaib')) THEN
    RAISE EXCEPTION 'Snapshot kehadiran tidak valid' USING ERRCODE = '22023';
  END IF;
  -- The online writer uses the same lock. The original function validates the
  -- actor, assignment, payload and idempotency key inside this transaction.
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-attendance:' || p_tenant_id::text || ':' || p_attendance_date::text || ':nightly_curfew', 0));
  IF EXISTS (SELECT 1 FROM public.boarding_attendance_events
    WHERE tenant_id = p_tenant_id AND client_request_id = p_client_request_id) THEN
    RETURN public.set_boarding_attendance_status(p_tenant_id, p_student_id, p_attendance_date,
      p_status, p_actor_user_id, p_expected_role, p_client_request_id);
  END IF;
  SELECT r.* INTO v_record FROM public.boarding_attendance_records r
    JOIN public.boarding_attendance_sessions s ON s.tenant_id = r.tenant_id AND s.id = r.session_id
    WHERE r.tenant_id = p_tenant_id AND r.student_id = p_student_id
      AND s.attendance_date = p_attendance_date AND s.session_type = 'nightly_curfew'
    FOR UPDATE OF r;
  IF v_record.status IS DISTINCT FROM p_expected_status
    OR v_record.marked_at IS DISTINCT FROM p_expected_marked_at THEN
    RAISE EXCEPTION 'Kehadiran berubah sejak disimpan di perangkat. Muat ulang dan tinjau.' USING ERRCODE = '23505';
  END IF;
  RETURN public.set_boarding_attendance_status(p_tenant_id, p_student_id, p_attendance_date,
    p_status, p_actor_user_id, p_expected_role, p_client_request_id);
END;
$$;

REVOKE ALL ON FUNCTION public.set_boarding_attendance_offline_status(UUID, UUID, DATE, TEXT, UUID, TEXT, UUID, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_boarding_attendance_offline_status(UUID, UUID, DATE, TEXT, UUID, TEXT, UUID, TEXT, TIMESTAMPTZ)
  TO service_role;
COMMIT;
