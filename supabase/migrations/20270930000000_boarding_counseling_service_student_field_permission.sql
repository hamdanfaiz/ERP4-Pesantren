-- Align service attendance RPCs with their dedicated fine-grained roster field.
-- Private individual counseling permissions remain separate.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_service_students(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(student_id UUID,student_name TEXT,grade TEXT,class_id TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.record-counseling-service-attendance','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-service-student-identifiers','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling service student access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.id,s.name::TEXT,coalesce(s.grade,''),s.class_id
    FROM public.students s
    WHERE s.tenant_id=p_tenant_id AND lower(coalesce(s.status,'')) NOT IN ('archived','inactive','graduated')
      AND (v_role<>'ustadz' OR public.boarding_user_can_access_student(p_tenant_id,p_actor_user_id,s.id))
    ORDER BY s.name,s.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_boarding_counseling_service_attendance(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_session_id UUID,p_student_id UUID,p_status TEXT,p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_session public.boarding_counseling_service_sessions%ROWTYPE;
        v_current public.boarding_counseling_service_attendance%ROWTYPE; v_event public.boarding_counseling_service_events%ROWTYPE; v_id UUID;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-programs','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.record-counseling-service-attendance','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-service-student-identifiers','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling attendance access denied' USING ERRCODE='42501';
  END IF;
  IF p_session_id IS NULL OR p_student_id IS NULL OR p_status IS NULL
    OR p_status NOT IN ('present','absent','excused','late') OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Counseling attendance values invalid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_session FROM public.boarding_counseling_service_sessions
    WHERE tenant_id=p_tenant_id AND id=p_session_id AND status<>'cancelled' FOR SHARE;
  IF NOT FOUND OR (v_role='ustadz' AND v_session.facilitator_user_id<>p_actor_user_id)
    OR NOT EXISTS(SELECT 1 FROM public.students s WHERE s.tenant_id=p_tenant_id AND s.id=p_student_id AND lower(coalesce(s.status,''))<>'archived')
    OR (v_role='ustadz' AND NOT public.boarding_user_can_access_student(p_tenant_id,p_actor_user_id,p_student_id)) THEN
    RAISE EXCEPTION 'Counseling attendance subject is unavailable' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-attendance:'||p_tenant_id::text||':'||p_client_request_id::text,0));
  SELECT * INTO v_event FROM public.boarding_counseling_service_events
    WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_event.service_session_id IS DISTINCT FROM p_session_id OR v_event.student_id IS DISTINCT FROM p_student_id
      OR v_event.to_status IS DISTINCT FROM p_status OR v_event.actor_user_id IS DISTINCT FROM p_actor_user_id THEN
      RAISE EXCEPTION 'Counseling attendance request ID reused for another payload' USING ERRCODE='23505';
    END IF;
    SELECT id INTO v_id FROM public.boarding_counseling_service_attendance
      WHERE tenant_id=p_tenant_id AND service_session_id=p_session_id AND student_id=p_student_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Counseling attendance retry has no matching row' USING ERRCODE='P0002'; END IF;
    RETURN jsonb_build_object('attendanceId',v_id,'alreadyApplied',true);
  END IF;
  SELECT * INTO v_current FROM public.boarding_counseling_service_attendance
    WHERE tenant_id=p_tenant_id AND service_session_id=p_session_id AND student_id=p_student_id FOR UPDATE;
  INSERT INTO public.boarding_counseling_service_attendance(tenant_id,service_session_id,student_id,status,recorded_by_user_id)
  VALUES(p_tenant_id,p_session_id,p_student_id,p_status,p_actor_user_id)
  ON CONFLICT(tenant_id,service_session_id,student_id)
    DO UPDATE SET status=excluded.status,recorded_by_user_id=excluded.recorded_by_user_id,recorded_at=now()
  RETURNING id INTO v_id;
  INSERT INTO public.boarding_counseling_service_events(tenant_id,program_id,service_session_id,student_id,actor_user_id,event_type,from_status,to_status,client_request_id)
  VALUES(p_tenant_id,v_session.program_id,p_session_id,p_student_id,p_actor_user_id,
    CASE WHEN v_current.id IS NULL THEN 'attendance_recorded' ELSE 'attendance_changed' END,v_current.status,p_status,p_client_request_id);
  RETURN jsonb_build_object('attendanceId',v_id,'alreadyApplied',false);
END;
$$;

COMMIT;
