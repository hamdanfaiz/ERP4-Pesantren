-- Qualify profile columns whose names overlap the table function's output
-- columns, preserving the role and relationship scopes used by the appointment list.
BEGIN;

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
  SELECT pr.role::TEXT,pr.module_permissions,pr.linked_santri_id INTO v_role,v_permissions,v_linked_student_id
  FROM public.profiles pr WHERE pr.tenant_id=p_tenant_id AND pr.user_id=p_actor_user_id AND pr.status='active';
  v_role:=lower(v_role);
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,''))
    OR NOT EXISTS(SELECT 1 FROM public.tenants t WHERE t.id=p_tenant_id AND t.status='active')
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

REVOKE ALL ON FUNCTION public.list_boarding_counseling_appointment_requests(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_appointment_requests(UUID,UUID,TEXT) TO service_role;

COMMIT;
