-- linked_santri_id remains a text-compatible legacy identifier in some
-- profiles. Compare it explicitly to the student UUID text for cancellation.
BEGIN;

CREATE OR REPLACE FUNCTION public.decide_boarding_counseling_appointment_request(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_request_id UUID,p_action TEXT,
  p_scheduled_start_at TIMESTAMPTZ,p_scheduled_end_at TIMESTAMPTZ,p_assigned_counselor_user_id UUID,
  p_client_request_id UUID,p_payload_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_request public.boarding_counseling_appointment_requests%ROWTYPE;
  v_existing public.boarding_counseling_appointment_events%ROWTYPE; v_to_status TEXT; v_event_type TEXT;
BEGIN
  SELECT lower(pr.role),pr.module_permissions INTO v_role,v_permissions FROM public.profiles pr
    WHERE pr.tenant_id=p_tenant_id AND pr.user_id=p_actor_user_id AND pr.status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,''))
    OR NOT EXISTS(SELECT 1 FROM public.tenants t WHERE t.id=p_tenant_id AND t.status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-appointments','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling appointment decision denied' USING ERRCODE='42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('accept','decline','cancel','reschedule') OR p_client_request_id IS NULL
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid counseling appointment decision' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_request FROM public.boarding_counseling_appointment_requests a
    WHERE a.tenant_id=p_tenant_id AND a.id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Counseling appointment request not found' USING ERRCODE='P0002'; END IF;

  -- Idempotent retries must be checked before mutable status/scope checks: a
  -- successful cancellation clears the counselor and changes the status, so a
  -- network retry would otherwise be rejected even though its event committed.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::TEXT||':'||p_client_request_id::TEXT,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_appointment_events e
    WHERE e.tenant_id=p_tenant_id AND e.client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.appointment_request_id<>p_request_id
      OR v_existing.actor_user_id<>p_actor_user_id
      OR v_existing.payload_fingerprint<>p_payload_fingerprint
      OR (p_action='accept' AND v_existing.event_type<>'accepted')
      OR (p_action='decline' AND v_existing.event_type<>'declined')
      OR (p_action='cancel' AND v_existing.event_type<>'cancelled')
      OR (p_action='reschedule' AND v_existing.event_type<>'rescheduled') THEN
      RAISE EXCEPTION 'Appointment decision ID reused with different payload' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('success',true,'alreadyApplied',true,'requestId',p_request_id);
  END IF;

  IF p_action='cancel' THEN
    IF v_role IN ('santri','wali_santri') AND coalesce(v_permissions->>'boarding.action.request-counseling-appointment','false')<>'true' THEN
      RAISE EXCEPTION 'Counseling appointment cancellation permission denied' USING ERRCODE='42501';
    END IF;
    IF v_role IN ('admin','super_admin','ustadz') AND (
      coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')<>'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')<>'true') THEN
      RAISE EXCEPTION 'Counseling appointment staff scope denied' USING ERRCODE='42501';
    END IF;
    IF NOT (v_request.requester_user_id=p_actor_user_id
      OR (v_role='santri' AND EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.tenant_id=p_tenant_id
        AND pr.user_id=p_actor_user_id AND pr.linked_santri_id=v_request.student_id::TEXT))
      OR (v_role='wali_santri' AND public.guardian_can_access_student(p_tenant_id,p_actor_user_id,v_request.student_id))) THEN
      RAISE EXCEPTION 'Counseling appointment cancellation scope denied' USING ERRCODE='42501';
    END IF;
    IF v_request.status NOT IN ('pending','accepted') THEN RAISE EXCEPTION 'Appointment is no longer cancellable' USING ERRCODE='22023'; END IF;
  ELSE
    IF v_role NOT IN ('admin','super_admin','ustadz')
      OR coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')<>'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')<>'true'
      OR (v_role='ustadz' AND v_request.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id) THEN
      RAISE EXCEPTION 'Counseling appointment staff scope denied' USING ERRCODE='42501';
    END IF;
  END IF;

  IF p_action='cancel' THEN
    v_to_status:='cancelled'; v_event_type:='cancelled';
    UPDATE public.boarding_counseling_appointment_requests SET status='cancelled',assigned_counselor_user_id=NULL,
      scheduled_start_at=NULL,scheduled_end_at=NULL,updated_at=now() WHERE tenant_id=p_tenant_id AND id=p_request_id;
  ELSIF p_action='accept' THEN
    IF v_request.status<>'pending' OR p_assigned_counselor_user_id IS NULL OR p_scheduled_start_at IS NULL
      OR p_scheduled_end_at IS NULL OR p_scheduled_end_at<=p_scheduled_start_at THEN
      RAISE EXCEPTION 'Invalid appointment acceptance schedule' USING ERRCODE='22023';
    END IF;
    IF v_role='ustadz' AND p_assigned_counselor_user_id<>p_actor_user_id THEN
      RAISE EXCEPTION 'Counselor can only accept own appointment' USING ERRCODE='42501';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.tenant_id=p_tenant_id AND p.user_id=p_assigned_counselor_user_id
      AND p.status='active' AND lower(p.role)='ustadz' AND coalesce(p.module_permissions->>'boarding','false')='true'
      AND coalesce(p.module_permissions->>'boarding.tab.counseling','false')='true'
      AND coalesce(p.module_permissions->>'boarding.action.record-counseling','false')='true'
      AND coalesce(p.module_permissions->>'boarding.field.counseling-student-identifiers','false')='true'
      AND coalesce(p.module_permissions->>'boarding.field.counseling-notes','false')='true') THEN
      RAISE EXCEPTION 'Assigned counselor is not eligible' USING ERRCODE='42501';
    END IF;
    v_to_status:='accepted'; v_event_type:='accepted';
    UPDATE public.boarding_counseling_appointment_requests SET status='accepted',assigned_counselor_user_id=p_assigned_counselor_user_id,
      scheduled_start_at=p_scheduled_start_at,scheduled_end_at=p_scheduled_end_at,updated_at=now()
    WHERE tenant_id=p_tenant_id AND id=p_request_id;
  ELSIF p_action='decline' THEN
    IF v_request.status<>'pending' THEN RAISE EXCEPTION 'Only pending appointments can be declined' USING ERRCODE='22023'; END IF;
    v_to_status:='declined'; v_event_type:='declined';
    UPDATE public.boarding_counseling_appointment_requests SET status='declined',updated_at=now()
      WHERE tenant_id=p_tenant_id AND id=p_request_id;
  ELSE
    IF v_request.status<>'accepted' OR p_scheduled_start_at IS NULL OR p_scheduled_end_at IS NULL
      OR p_scheduled_end_at<=p_scheduled_start_at THEN
      RAISE EXCEPTION 'Invalid appointment reschedule' USING ERRCODE='22023';
    END IF;
    v_to_status:='accepted'; v_event_type:='rescheduled';
    UPDATE public.boarding_counseling_appointment_requests SET scheduled_start_at=p_scheduled_start_at,
      scheduled_end_at=p_scheduled_end_at,updated_at=now() WHERE tenant_id=p_tenant_id AND id=p_request_id;
  END IF;

  INSERT INTO public.boarding_counseling_appointment_events(tenant_id,appointment_request_id,actor_user_id,event_type,
    from_status,to_status,event_payload,client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,p_request_id,p_actor_user_id,v_event_type,v_request.status,v_to_status,
    jsonb_strip_nulls(jsonb_build_object('scheduledStartAt',CASE WHEN p_action IN ('accept','reschedule') THEN p_scheduled_start_at END,
      'scheduledEndAt',CASE WHEN p_action IN ('accept','reschedule') THEN p_scheduled_end_at END,
      'assignedCounselorUserId',CASE WHEN p_action='accept' THEN p_assigned_counselor_user_id END)),
    p_client_request_id,p_payload_fingerprint);
  RETURN jsonb_build_object('success',true,'alreadyApplied',false,'requestId',p_request_id);
END;
$$;

REVOKE ALL ON FUNCTION public.decide_boarding_counseling_appointment_request(UUID,UUID,TEXT,UUID,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,UUID,UUID,TEXT)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.decide_boarding_counseling_appointment_request(UUID,UUID,TEXT,UUID,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,UUID,UUID,TEXT)
  TO service_role;

COMMIT;
