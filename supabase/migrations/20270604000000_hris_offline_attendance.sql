-- Offline attendance may create a missing day only. The existing RPC owns authorization and replay.
BEGIN;
CREATE FUNCTION public.record_hris_attendance_offline(
  p_tenant_id uuid, p_actor_user_id uuid, p_employee_id uuid, p_work_date date,
  p_attendance_status text, p_check_in_at timestamptz, p_check_out_at timestamptz, p_client_request_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_employee_id IS NULL
    OR p_work_date IS NULL OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Identitas kehadiran tidak valid' USING ERRCODE='22023';
  END IF;
  -- Match the online RPC's request-then-day lock order.
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'hris-attendance-request:' || p_tenant_id::text || ':' || p_client_request_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'hris-attendance-day:' || p_tenant_id::text || ':' || p_employee_id::text || ':' || p_work_date::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.hris_attendance_events
    WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id)
    AND EXISTS (SELECT 1 FROM public.hris_attendance
      WHERE tenant_id=p_tenant_id AND employee_id=p_employee_id AND work_date=p_work_date) THEN
    RAISE EXCEPTION 'Kehadiran sudah tercatat. Tinjau catatan terbaru sebelum mengubahnya.' USING ERRCODE='23505';
  END IF;
  RETURN public.record_hris_attendance(p_tenant_id,p_actor_user_id,p_employee_id,p_work_date,
    p_attendance_status,p_check_in_at,p_check_out_at,p_client_request_id);
END;
$$;
REVOKE ALL ON FUNCTION public.record_hris_attendance_offline(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_hris_attendance_offline(uuid,uuid,uuid,date,text,timestamptz,timestamptz,uuid) TO service_role;
COMMIT;
