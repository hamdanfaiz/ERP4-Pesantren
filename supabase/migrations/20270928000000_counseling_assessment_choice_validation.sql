-- Correct the answer-choice guard shipped with the initial assessment runtime.
-- It must reject when any choice is invalid, rather than compare invalid choices
-- to the total (which rejects every valid form).
BEGIN;

CREATE OR REPLACE FUNCTION public.create_boarding_counseling_assessment_form(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_code TEXT, p_title TEXT, p_assessment_type TEXT, p_description TEXT,
  p_questions JSONB, p_counselor_user_ids UUID[], p_client_request_id UUID,
  p_payload_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_existing public.boarding_counseling_assessment_forms%ROWTYPE;
  v_form_id UUID;
  v_question JSONB;
  v_question_ids TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling assessment form access denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-assessments','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-assessment-forms','false') <> 'true' THEN
    RAISE EXCEPTION 'Counseling assessment form permission denied' USING ERRCODE='42501';
  END IF;
  IF p_client_request_id IS NULL OR p_payload_fingerprint !~ '^[0-9a-f]{64}$'
    OR p_code !~ '^[A-Z0-9_-]{2,40}$' OR length(btrim(p_title)) NOT BETWEEN 3 AND 160
    OR p_assessment_type NOT IN ('akpd','learning_style','interest_talent','sociometry','service_evaluation')
    OR length(coalesce(p_description,'')) > 1200 OR jsonb_typeof(p_questions) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid counseling assessment form' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_questions) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Counseling assessment question count is invalid' USING ERRCODE='22023';
  END IF;
  FOR v_question IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    IF jsonb_typeof(v_question) IS DISTINCT FROM 'object'
      OR coalesce(v_question->>'id','') !~ '^[a-zA-Z0-9_-]{1,48}$'
      OR length(btrim(coalesce(v_question->>'prompt',''))) NOT BETWEEN 3 AND 500
      OR coalesce(v_question->>'domain','') NOT IN ('personal','social','learning','career')
      OR jsonb_typeof(v_question->'options') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Invalid counseling assessment question' USING ERRCODE='22023';
    END IF;
    IF jsonb_array_length(v_question->'options') NOT BETWEEN 2 AND 8 THEN
      RAISE EXCEPTION 'Counseling assessment answer choice count is invalid' USING ERRCODE='22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_question->'options') AS choice(value)
      WHERE jsonb_typeof(choice.value) IS DISTINCT FROM 'object'
        OR coalesce(choice.value->>'id','') !~ '^[a-zA-Z0-9_-]{1,48}$'
        OR length(btrim(coalesce(choice.value->>'label',''))) NOT BETWEEN 1 AND 160
        OR coalesce(choice.value->>'score','') !~ '^-?[0-9]{1,2}$'
        OR (choice.value->>'score')::INTEGER NOT BETWEEN -20 AND 20
        OR (choice.value ? 'outcomeCode' AND (choice.value->>'outcomeCode') !~ '^[a-zA-Z0-9_-]{1,48}$')
    ) THEN
      RAISE EXCEPTION 'Invalid counseling assessment answer choice' USING ERRCODE='22023';
    END IF;
    IF v_question->>'id' = ANY(v_question_ids) THEN
      RAISE EXCEPTION 'Duplicate counseling assessment question ID' USING ERRCODE='22023';
    END IF;
    v_question_ids := array_append(v_question_ids, v_question->>'id');
    IF (SELECT count(*) FROM jsonb_array_elements(v_question->'options') AS choice(value))
       <> (SELECT count(DISTINCT choice.value->>'id') FROM jsonb_array_elements(v_question->'options') AS choice(value)) THEN
      RAISE EXCEPTION 'Duplicate counseling assessment option ID' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF cardinality(coalesce(p_counselor_user_ids,ARRAY[]::UUID[])) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'At least one and no more than 50 counselors are required' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-assessment-form:'||p_tenant_id::TEXT||':'||p_client_request_id::TEXT,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_assessment_forms
  WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.created_by_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Counseling assessment request ID was reused for different data' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('formId',v_existing.id,'alreadyApplied',true);
  END IF;
  INSERT INTO public.boarding_counseling_assessment_forms (
    tenant_id,code,title,assessment_type,description,questions,created_by_user_id,client_request_id,payload_fingerprint
  ) VALUES (
    p_tenant_id,upper(btrim(p_code)),btrim(p_title),p_assessment_type,btrim(coalesce(p_description,'')),
    p_questions,p_actor_user_id,p_client_request_id,p_payload_fingerprint
  ) RETURNING id INTO v_form_id;
  INSERT INTO public.boarding_counseling_assessment_events(tenant_id,form_id,actor_user_id,event_type,client_request_id)
    VALUES(p_tenant_id,v_form_id,p_actor_user_id,'form_created',p_client_request_id);
  FOR v_question IN SELECT to_jsonb(uid) FROM unnest(coalesce(p_counselor_user_ids,ARRAY[]::UUID[])) uid LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles target WHERE target.tenant_id=p_tenant_id
        AND target.user_id=(v_question#>>'{}')::UUID AND target.role='ustadz' AND target.status='active'
        AND coalesce(target.module_permissions->>'boarding','true') <> 'false'
        AND target.module_permissions->>'boarding.tab.counseling-interest'='true'
        AND target.module_permissions->>'boarding.action.read-counseling-assessment-results'='true'
    ) THEN RAISE EXCEPTION 'Selected assessment counselor is not eligible' USING ERRCODE='42501'; END IF;
    INSERT INTO public.boarding_counseling_assessment_counselors
      (tenant_id,form_id,counselor_user_id,assigned_by_user_id)
    VALUES (p_tenant_id,v_form_id,(v_question#>>'{}')::UUID,p_actor_user_id)
    ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN jsonb_build_object('formId',v_form_id,'alreadyApplied',false);
END;
$$;

COMMIT;
