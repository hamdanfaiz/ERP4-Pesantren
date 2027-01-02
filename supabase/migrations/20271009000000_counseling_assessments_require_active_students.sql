-- PMB and other student counseling assessments are for currently active students.
-- Alumni outcomes remain in the alumni tracer-study workflow.
BEGIN;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_assessment_students(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE (student_id UUID,student_name TEXT,student_grade TEXT,student_class_id TEXT,student_room_id TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling assessment roster access denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.assign-counseling-assessments','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-assessment-student-identifiers','false') <> 'true' THEN
    RAISE EXCEPTION 'Counseling assessment roster permission denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT s.id,s.name::TEXT,s.grade::TEXT,s.class_id::TEXT,s.room_id::TEXT
  FROM public.students s
  WHERE s.tenant_id=p_tenant_id
    AND lower(btrim(coalesce(s.status,''))) IN ('active','aktif')
    AND (v_role IN ('admin','super_admin') OR EXISTS (
      SELECT 1 FROM public.boarding_staff_assignments b
      WHERE b.tenant_id=s.tenant_id AND b.user_id=p_actor_user_id
        AND b.room_id=s.room_id AND b.status='active'
    ))
  ORDER BY s.name,s.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_boarding_counseling_assessment(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_form_id UUID,p_student_id UUID,
  p_due_on DATE,p_client_request_id UUID,p_payload_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_form_status TEXT; v_existing public.boarding_counseling_assessment_assignments%ROWTYPE; v_assignment_id UUID;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling assessment assignment denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.assign-counseling-assessments','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-assessment-student-identifiers','false') <> 'true' THEN
    RAISE EXCEPTION 'Counseling assessment assignment permission denied' USING ERRCODE='42501';
  END IF;
  SELECT status INTO v_form_status FROM public.boarding_counseling_assessment_forms
    WHERE tenant_id=p_tenant_id AND id=p_form_id FOR SHARE;
  IF v_form_status IS DISTINCT FROM 'published' THEN RAISE EXCEPTION 'Assessment form is not published' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE tenant_id=p_tenant_id AND id=p_student_id
      AND lower(btrim(coalesce(status,''))) IN ('active','aktif')) THEN
    RAISE EXCEPTION 'Student is outside active tenant roster' USING ERRCODE='23503';
  END IF;
  IF v_role='ustadz' AND NOT EXISTS (
      SELECT 1 FROM public.boarding_counseling_assessment_counselors
      WHERE tenant_id=p_tenant_id AND form_id=p_form_id AND counselor_user_id=p_actor_user_id) THEN
    RAISE EXCEPTION 'Counselor is not assigned to this assessment' USING ERRCODE='42501';
  END IF;
  IF p_client_request_id IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$'
    OR (p_due_on IS NOT NULL AND p_due_on < current_date) THEN
    RAISE EXCEPTION 'Invalid counseling assessment assignment' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-assessment-assignment:'||p_tenant_id::TEXT||':'||p_client_request_id::TEXT,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_assessment_assignments
    WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.form_id IS DISTINCT FROM p_form_id OR v_existing.student_id IS DISTINCT FROM p_student_id
      OR v_existing.assigned_by_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Counseling assessment assignment request was reused for different data' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('assignmentId',v_existing.id,'alreadyApplied',true);
  END IF;
  INSERT INTO public.boarding_counseling_assessment_assignments (
    tenant_id,form_id,student_id,assigned_by_user_id,due_on,client_request_id,payload_fingerprint
  ) VALUES (p_tenant_id,p_form_id,p_student_id,p_actor_user_id,p_due_on,p_client_request_id,p_payload_fingerprint)
  RETURNING id INTO v_assignment_id;
  INSERT INTO public.boarding_counseling_assessment_events(tenant_id,assignment_id,actor_user_id,event_type,client_request_id)
    VALUES(p_tenant_id,v_assignment_id,p_actor_user_id,'assignment_created',p_client_request_id);
  RETURN jsonb_build_object('assignmentId',v_assignment_id,'alreadyApplied',false);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_assessment_assignments(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT
)
RETURNS TABLE (
  assignment_id UUID,form_id UUID,form_code TEXT,form_title TEXT,assessment_type TEXT,description TEXT,
  questions JSONB,form_status TEXT,student_id UUID,student_name TEXT,student_grade TEXT,student_class_id TEXT,
  student_room_id TEXT,assignment_status TEXT,due_on DATE,assigned_at TIMESTAMPTZ,submitted_at TIMESTAMPTZ
)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_student_id UUID;
BEGIN
  SELECT lower(role), module_permissions,
    CASE WHEN linked_santri_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      THEN linked_santri_id::UUID END
  INTO v_role,v_permissions,v_student_id FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz','santri')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling assessment read access denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR (v_role='santri' AND (coalesce(v_permissions->>'boarding.action.complete-counseling-assessment','false') <> 'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-assessment-forms','false') <> 'true'))
    OR (v_role IN ('admin','super_admin','ustadz') AND (coalesce(v_permissions->>'boarding.action.read-counseling-assessment-results','false') <> 'true'
      OR coalesce(v_permissions->>'boarding.field.counseling-assessment-forms','false') <> 'true')) THEN
    RAISE EXCEPTION 'Counseling assessment read permission denied' USING ERRCODE='42501';
  END IF;
  IF v_role='santri' THEN
    SELECT s.id INTO v_student_id FROM public.students s
    JOIN public.profiles p ON p.tenant_id=s.tenant_id AND p.user_id=p_actor_user_id
    WHERE s.tenant_id=p_tenant_id AND (s.id::TEXT=p.linked_santri_id OR s.nis=p.linked_santri_id)
      AND lower(btrim(coalesce(s.status,''))) IN ('active','aktif')
    LIMIT 1;
    IF v_student_id IS NULL THEN RAISE EXCEPTION 'Active student profile link is required' USING ERRCODE='42501'; END IF;
  END IF;
  RETURN QUERY SELECT a.id,f.id,f.code,f.title,f.assessment_type,f.description,f.questions,f.status,
    CASE WHEN v_role='santri' OR coalesce(v_permissions->>'boarding.field.counseling-assessment-student-identifiers','false') <> 'true' THEN NULL::UUID ELSE s.id END,
    CASE WHEN v_role='santri' OR coalesce(v_permissions->>'boarding.field.counseling-assessment-student-identifiers','false') <> 'true' THEN NULL::TEXT ELSE s.name::TEXT END,
    CASE WHEN v_role='santri' OR coalesce(v_permissions->>'boarding.field.counseling-assessment-student-identifiers','false') <> 'true' THEN NULL::TEXT ELSE s.grade::TEXT END,
    CASE WHEN v_role='santri' OR coalesce(v_permissions->>'boarding.field.counseling-assessment-student-identifiers','false') <> 'true' THEN NULL::TEXT ELSE s.class_id::TEXT END,
    CASE WHEN v_role='santri' OR coalesce(v_permissions->>'boarding.field.counseling-assessment-student-identifiers','false') <> 'true' THEN NULL::TEXT ELSE s.room_id::TEXT END,
    a.status,a.due_on,a.assigned_at,a.submitted_at
  FROM public.boarding_counseling_assessment_assignments a
  JOIN public.boarding_counseling_assessment_forms f ON f.tenant_id=a.tenant_id AND f.id=a.form_id
  JOIN public.students s ON s.tenant_id=a.tenant_id AND s.id=a.student_id
  WHERE a.tenant_id=p_tenant_id AND (v_role IN ('admin','super_admin')
    OR (v_role='ustadz' AND EXISTS (SELECT 1 FROM public.boarding_counseling_assessment_counselors c
      WHERE c.tenant_id=a.tenant_id AND c.form_id=f.id AND c.counselor_user_id=p_actor_user_id))
    OR (v_role='santri' AND a.student_id=v_student_id))
    AND a.status <> 'cancelled'
  ORDER BY a.assigned_at DESC,a.id DESC;
END;
$$;

COMMIT;
