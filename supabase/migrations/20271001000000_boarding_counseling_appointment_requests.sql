-- Counseling appointments store scheduling metadata only. They never grant access
-- to a confidential case note; the existing Santri/Wali consent workflow remains
-- mandatory before an individual case session can be recorded.
BEGIN;

CREATE TABLE public.boarding_counseling_appointment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  requester_user_id UUID NOT NULL,
  requester_role TEXT NOT NULL CHECK (requester_role IN ('santri','wali_santri','admin','super_admin','ustadz')),
  service_area TEXT NOT NULL CHECK (service_area IN ('personal','social','learning','career')),
  preferred_start_at TIMESTAMPTZ NOT NULL,
  preferred_end_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  assigned_counselor_user_id UUID,
  scheduled_start_at TIMESTAMPTZ,
  scheduled_end_at TIMESTAMPTZ,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,requester_user_id,client_request_id),
  FOREIGN KEY (tenant_id,student_id) REFERENCES public.students(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,requester_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,assigned_counselor_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT,
  CHECK (preferred_end_at > preferred_start_at),
  CHECK ((status='accepted' AND assigned_counselor_user_id IS NOT NULL AND scheduled_start_at IS NOT NULL
      AND scheduled_end_at IS NOT NULL AND scheduled_end_at > scheduled_start_at)
    OR (status<>'accepted' AND scheduled_start_at IS NULL AND scheduled_end_at IS NULL)),
  CHECK (status='accepted' OR assigned_counselor_user_id IS NULL)
);

CREATE TABLE public.boarding_counseling_appointment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  appointment_request_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('requested','accepted','declined','cancelled','rescheduled')),
  from_status TEXT,
  to_status TEXT NOT NULL CHECK (to_status IN ('pending','accepted','declined','cancelled')),
  event_payload JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(event_payload)='object'),
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id,id),
  UNIQUE (tenant_id,client_request_id),
  FOREIGN KEY (tenant_id,appointment_request_id) REFERENCES public.boarding_counseling_appointment_requests(tenant_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id,actor_user_id) REFERENCES public.profiles(tenant_id,user_id) ON DELETE RESTRICT
);

CREATE INDEX boarding_counseling_appointments_scope_idx
  ON public.boarding_counseling_appointment_requests(tenant_id,status,preferred_start_at,id);
CREATE INDEX boarding_counseling_appointments_student_idx
  ON public.boarding_counseling_appointment_requests(tenant_id,student_id,created_at DESC,id);
CREATE INDEX boarding_counseling_appointments_counselor_idx
  ON public.boarding_counseling_appointment_requests(tenant_id,assigned_counselor_user_id,status,scheduled_start_at);

ALTER TABLE public.boarding_counseling_appointment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_appointment_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_appointment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_appointment_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_appointment_requests,public.boarding_counseling_appointment_events
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.boarding_counseling_appointment_requests,public.boarding_counseling_appointment_events TO service_role;
GRANT INSERT (tenant_id,student_id,requester_user_id,requester_role,service_area,preferred_start_at,preferred_end_at,
  status,client_request_id,payload_fingerprint) ON public.boarding_counseling_appointment_requests TO service_role;
GRANT UPDATE (status,assigned_counselor_user_id,scheduled_start_at,scheduled_end_at,updated_at)
  ON public.boarding_counseling_appointment_requests TO service_role;
GRANT INSERT (tenant_id,appointment_request_id,actor_user_id,event_type,from_status,to_status,event_payload,
  client_request_id,payload_fingerprint) ON public.boarding_counseling_appointment_events TO service_role;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_appointment_students(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(student_id UUID,student_name TEXT,grade TEXT,class_id TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_linked_student_id UUID;
BEGIN
  SELECT lower(role),module_permissions,linked_santri_id INTO v_role,v_permissions,v_linked_student_id
  FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,''))
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-appointments','false')<>'true'
    OR (v_role IN ('santri','wali_santri') AND coalesce(v_permissions->>'boarding.action.request-counseling-appointment','false')<>'true') THEN
    RAISE EXCEPTION 'Counseling appointment student access denied' USING ERRCODE='42501';
  END IF;
  IF v_role IN ('admin','super_admin','ustadz') THEN
    IF coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')<>'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')<>'true' THEN
      RAISE EXCEPTION 'Counseling appointment identifiers denied' USING ERRCODE='42501';
    END IF;
    RETURN QUERY SELECT s.id,s.name::TEXT,coalesce(s.grade,'')::TEXT,coalesce(s.class_id,'')::TEXT
      FROM public.students s WHERE s.tenant_id=p_tenant_id AND lower(s.status)='active' ORDER BY s.name,s.id;
  ELSIF v_role='santri' THEN
    RETURN QUERY SELECT s.id,s.name::TEXT,coalesce(s.grade,'')::TEXT,coalesce(s.class_id,'')::TEXT
      FROM public.students s WHERE s.tenant_id=p_tenant_id AND s.id=v_linked_student_id AND lower(s.status)='active';
  ELSIF v_role='wali_santri' THEN
    RETURN QUERY SELECT s.id,s.name::TEXT,coalesce(s.grade,'')::TEXT,coalesce(s.class_id,'')::TEXT
      FROM public.students s JOIN public.guardian_students gs
        ON gs.tenant_id=s.tenant_id AND gs.student_id=s.id
      JOIN public.guardian_user_accounts gua
        ON gua.tenant_id=gs.tenant_id AND gua.guardian_id=gs.guardian_id AND gua.user_id=p_actor_user_id
      WHERE s.tenant_id=p_tenant_id AND lower(s.status)='active' AND lower(coalesce(gua.status,'active'))='active'
      ORDER BY s.name,s.id;
  ELSE
    RAISE EXCEPTION 'Counseling appointment student role denied' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_appointment_counselors(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(counselor_user_id UUID,counselor_name TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin')
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-appointments','false')<>'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')<>'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling appointment counselor access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT p.user_id,coalesce(nullif(p.display_name,''),p.email)::TEXT
    FROM public.profiles p WHERE p.tenant_id=p_tenant_id AND p.status='active' AND lower(p.role)='ustadz'
      AND coalesce(p.module_permissions->>'boarding','false')='true'
      AND coalesce(p.module_permissions->>'boarding.tab.counseling','false')='true'
      AND coalesce(p.module_permissions->>'boarding.action.record-counseling','false')='true'
      AND coalesce(p.module_permissions->>'boarding.field.counseling-student-identifiers','false')='true'
      AND coalesce(p.module_permissions->>'boarding.field.counseling-notes','false')='true'
    ORDER BY coalesce(nullif(p.display_name,''),p.email),p.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_appointment_requests(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE(request_id UUID,student_id UUID,student_name TEXT,student_grade TEXT,requester_user_id UUID,
  requester_name TEXT,service_area TEXT,preferred_start_at TIMESTAMPTZ,preferred_end_at TIMESTAMPTZ,status TEXT,
  assigned_counselor_user_id UUID,assigned_counselor_name TEXT,scheduled_start_at TIMESTAMPTZ,
  scheduled_end_at TIMESTAMPTZ,created_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_linked_student_id UUID; v_staff_scope BOOLEAN;
BEGIN
  SELECT lower(role),module_permissions,linked_santri_id INTO v_role,v_permissions,v_linked_student_id
  FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,''))
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-appointments','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling appointment access denied' USING ERRCODE='42501';
  END IF;
  v_staff_scope := v_role IN ('admin','super_admin','ustadz')
    AND coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')='true'
    AND coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')='true';
  IF v_role IN ('admin','super_admin','ustadz') AND NOT v_staff_scope THEN
    RAISE EXCEPTION 'Counseling appointment staff scope denied' USING ERRCODE='42501';
  END IF;
  IF v_role IN ('santri','wali_santri') AND coalesce(v_permissions->>'boarding.action.request-counseling-appointment','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling appointment request access denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
  SELECT a.id,a.student_id,s.name::TEXT,coalesce(s.grade,'')::TEXT,a.requester_user_id,
    coalesce(nullif(rp.display_name,''),rp.email)::TEXT,a.service_area,a.preferred_start_at,a.preferred_end_at,a.status,
    a.assigned_counselor_user_id,coalesce(nullif(cp.display_name,''),cp.email)::TEXT,
    a.scheduled_start_at,a.scheduled_end_at,a.created_at
  FROM public.boarding_counseling_appointment_requests a
  JOIN public.students s ON s.tenant_id=a.tenant_id AND s.id=a.student_id
  JOIN public.profiles rp ON rp.tenant_id=a.tenant_id AND rp.user_id=a.requester_user_id
  LEFT JOIN public.profiles cp ON cp.tenant_id=a.tenant_id AND cp.user_id=a.assigned_counselor_user_id
  WHERE a.tenant_id=p_tenant_id AND (
    (v_role IN ('admin','super_admin') AND v_staff_scope)
    OR (v_role='ustadz' AND a.assigned_counselor_user_id=p_actor_user_id)
    OR a.requester_user_id=p_actor_user_id
    OR (v_role='santri' AND a.student_id=v_linked_student_id)
    OR (v_role='wali_santri' AND public.guardian_can_access_student(p_tenant_id,p_actor_user_id,a.student_id))
  )
  ORDER BY CASE WHEN a.status='pending' THEN 0 WHEN a.status='accepted' THEN 1 ELSE 2 END,
    coalesce(a.scheduled_start_at,a.preferred_start_at),a.created_at DESC,a.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_appointment_request(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_student_id UUID,p_service_area TEXT,
  p_preferred_start_at TIMESTAMPTZ,p_preferred_end_at TIMESTAMPTZ,p_client_request_id UUID,p_payload_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_linked_student_id UUID; v_existing public.boarding_counseling_appointment_requests%ROWTYPE; v_id UUID;
BEGIN
  SELECT lower(role),module_permissions,linked_santri_id INTO v_role,v_permissions,v_linked_student_id
  FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,''))
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-appointments','false')<>'true'
    OR (v_role IN ('santri','wali_santri') AND coalesce(v_permissions->>'boarding.action.request-counseling-appointment','false')<>'true')
    OR (v_role IN ('admin','super_admin','ustadz') AND (
      coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')<>'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')<>'true'))
    OR v_role NOT IN ('santri','wali_santri','admin','super_admin','ustadz') THEN
    RAISE EXCEPTION 'Counseling appointment request denied' USING ERRCODE='42501';
  END IF;
  IF p_service_area IS NULL OR p_service_area NOT IN ('personal','social','learning','career')
    OR p_preferred_start_at IS NULL OR p_preferred_end_at IS NULL OR p_preferred_end_at<=p_preferred_start_at
    OR p_preferred_end_at-p_preferred_start_at>interval '12 hours'
    OR p_client_request_id IS NULL OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid counseling appointment request' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.students s WHERE s.tenant_id=p_tenant_id AND s.id=p_student_id AND lower(s.status)='active') THEN
    RAISE EXCEPTION 'Counseling appointment student not found' USING ERRCODE='P0002';
  END IF;
  IF v_role='santri' AND v_linked_student_id IS DISTINCT FROM p_student_id THEN
    RAISE EXCEPTION 'Counseling appointment student scope denied' USING ERRCODE='42501';
  ELSIF v_role='wali_santri' AND NOT public.guardian_can_access_student(p_tenant_id,p_actor_user_id,p_student_id) THEN
    RAISE EXCEPTION 'Counseling appointment guardian scope denied' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::TEXT||':'||p_actor_user_id::TEXT||':'||p_client_request_id::TEXT,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_appointment_requests
    WHERE tenant_id=p_tenant_id AND requester_user_id=p_actor_user_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.payload_fingerprint<>p_payload_fingerprint THEN
      RAISE EXCEPTION 'Appointment request ID reused with different payload' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('requestId',v_existing.id,'alreadyApplied',true);
  END IF;
  INSERT INTO public.boarding_counseling_appointment_requests(tenant_id,student_id,requester_user_id,requester_role,
    service_area,preferred_start_at,preferred_end_at,client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,p_student_id,p_actor_user_id,v_role,p_service_area,p_preferred_start_at,p_preferred_end_at,
    p_client_request_id,p_payload_fingerprint) RETURNING id INTO v_id;
  INSERT INTO public.boarding_counseling_appointment_events(tenant_id,appointment_request_id,actor_user_id,
    event_type,to_status,event_payload,client_request_id,payload_fingerprint)
  VALUES(p_tenant_id,v_id,p_actor_user_id,'requested','pending',jsonb_build_object('serviceArea',p_service_area),
    p_client_request_id,p_payload_fingerprint);
  RETURN jsonb_build_object('requestId',v_id,'alreadyApplied',false);
END;
$$;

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
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,''))
    OR NOT EXISTS(SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR coalesce(v_permissions->>'boarding','false')<>'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-appointments','false')<>'true' THEN
    RAISE EXCEPTION 'Counseling appointment decision denied' USING ERRCODE='42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('accept','decline','cancel','reschedule') OR p_client_request_id IS NULL
    OR p_payload_fingerprint IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid counseling appointment decision' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_request FROM public.boarding_counseling_appointment_requests
    WHERE tenant_id=p_tenant_id AND id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Counseling appointment request not found' USING ERRCODE='P0002'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::TEXT||':'||p_client_request_id::TEXT,0));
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
      OR (v_role='santri' AND EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.tenant_id=p_tenant_id AND pr.user_id=p_actor_user_id AND pr.linked_santri_id=v_request.student_id))
      OR (v_role='wali_santri' AND public.guardian_can_access_student(p_tenant_id,p_actor_user_id,v_request.student_id))) THEN
      RAISE EXCEPTION 'Counseling appointment cancellation scope denied' USING ERRCODE='42501';
    END IF;
  ELSE
    IF v_role NOT IN ('admin','super_admin','ustadz')
      OR coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')<>'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')<>'true'
      OR (v_role='ustadz' AND v_request.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id) THEN
      RAISE EXCEPTION 'Counseling appointment staff scope denied' USING ERRCODE='42501';
    END IF;
  END IF;
  SELECT * INTO v_existing FROM public.boarding_counseling_appointment_events
    WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.appointment_request_id<>p_request_id OR v_existing.payload_fingerprint<>p_payload_fingerprint THEN
      RAISE EXCEPTION 'Appointment decision ID reused with different payload' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('success',true,'alreadyApplied',true,'requestId',p_request_id);
  END IF;

  IF p_action='cancel' THEN
    IF v_role NOT IN ('santri','wali_santri','admin','super_admin','ustadz') OR NOT (
      v_request.requester_user_id=p_actor_user_id
      OR (v_role='santri' AND EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.tenant_id=p_tenant_id AND pr.user_id=p_actor_user_id AND pr.linked_santri_id=v_request.student_id))
      OR (v_role='wali_santri' AND public.guardian_can_access_student(p_tenant_id,p_actor_user_id,v_request.student_id))
    ) THEN RAISE EXCEPTION 'Counseling appointment cancellation scope denied' USING ERRCODE='42501'; END IF;
    IF v_request.status NOT IN ('pending','accepted') THEN RAISE EXCEPTION 'Appointment is no longer cancellable' USING ERRCODE='22023'; END IF;
    v_to_status:='cancelled'; v_event_type:='cancelled';
  ELSE
    IF v_role NOT IN ('admin','super_admin','ustadz')
      OR coalesce(v_permissions->>'boarding.action.manage-counseling-appointments','false')<>'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-appointment-identifiers','false')<>'true'
      OR (v_role='ustadz' AND v_request.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id) THEN
      RAISE EXCEPTION 'Counseling appointment staff scope denied' USING ERRCODE='42501';
    END IF;
    IF p_action='accept' THEN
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
      IF v_role='ustadz' AND v_request.assigned_counselor_user_id IS DISTINCT FROM p_actor_user_id THEN
        RAISE EXCEPTION 'Counselor assignment required' USING ERRCODE='42501';
      END IF;
      IF v_request.status<>'accepted' OR p_scheduled_start_at IS NULL OR p_scheduled_end_at IS NULL
        OR p_scheduled_end_at<=p_scheduled_start_at THEN
        RAISE EXCEPTION 'Invalid appointment reschedule' USING ERRCODE='22023';
      END IF;
      v_to_status:='accepted'; v_event_type:='rescheduled';
      UPDATE public.boarding_counseling_appointment_requests SET scheduled_start_at=p_scheduled_start_at,
        scheduled_end_at=p_scheduled_end_at,updated_at=now() WHERE tenant_id=p_tenant_id AND id=p_request_id;
    END IF;
  END IF;
  IF p_action='cancel' THEN
    UPDATE public.boarding_counseling_appointment_requests SET status='cancelled',assigned_counselor_user_id=NULL,
      scheduled_start_at=NULL,scheduled_end_at=NULL,updated_at=now() WHERE tenant_id=p_tenant_id AND id=p_request_id;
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

REVOKE ALL ON FUNCTION public.list_boarding_counseling_appointment_students(UUID,UUID,TEXT),
  public.list_boarding_counseling_appointment_counselors(UUID,UUID,TEXT),
  public.list_boarding_counseling_appointment_requests(UUID,UUID,TEXT),
  public.create_boarding_counseling_appointment_request(UUID,UUID,TEXT,UUID,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,UUID,TEXT),
  public.decide_boarding_counseling_appointment_request(UUID,UUID,TEXT,UUID,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,UUID,UUID,TEXT)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_appointment_students(UUID,UUID,TEXT),
  public.list_boarding_counseling_appointment_counselors(UUID,UUID,TEXT),
  public.list_boarding_counseling_appointment_requests(UUID,UUID,TEXT),
  public.create_boarding_counseling_appointment_request(UUID,UUID,TEXT,UUID,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,UUID,TEXT),
  public.decide_boarding_counseling_appointment_request(UUID,UUID,TEXT,UUID,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,UUID,UUID,TEXT)
  TO service_role;

COMMIT;
