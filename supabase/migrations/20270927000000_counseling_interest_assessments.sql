-- Secure, structured digital assessments for counseling and Penelusuran Minat dan Bakat.
-- Responses are encrypted by the trusted application server. There is no free-text answer field.
BEGIN;

CREATE TABLE public.boarding_counseling_assessment_forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  code TEXT NOT NULL CHECK (code ~ '^[A-Z0-9_-]{2,40}$'),
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 160),
  assessment_type TEXT NOT NULL CHECK (assessment_type IN (
    'akpd', 'learning_style', 'interest_talent', 'sociometry', 'service_evaluation'
  )),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1200),
  questions JSONB NOT NULL CHECK (
    CASE WHEN jsonb_typeof(questions) = 'array'
      THEN jsonb_array_length(questions) BETWEEN 1 AND 80
      ELSE false
    END
  ),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed')),
  created_by_user_id UUID NOT NULL,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, created_by_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT,
  CHECK ((status = 'draft' AND published_at IS NULL AND closed_at IS NULL)
    OR (status = 'published' AND published_at IS NOT NULL AND closed_at IS NULL)
    OR (status = 'closed' AND published_at IS NOT NULL AND closed_at IS NOT NULL))
);

CREATE TABLE public.boarding_counseling_assessment_counselors (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  form_id UUID NOT NULL,
  counselor_user_id UUID NOT NULL,
  assigned_by_user_id UUID NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, form_id, counselor_user_id),
  FOREIGN KEY (tenant_id, form_id) REFERENCES public.boarding_counseling_assessment_forms(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, counselor_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, assigned_by_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE public.boarding_counseling_assessment_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  form_id UUID NOT NULL,
  student_id UUID NOT NULL,
  assigned_by_user_id UUID NOT NULL,
  due_on DATE,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'submitted', 'cancelled')),
  student_consent_at TIMESTAMPTZ,
  client_request_id UUID NOT NULL,
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, form_id, student_id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, form_id) REFERENCES public.boarding_counseling_assessment_forms(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, assigned_by_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT,
  CHECK ((status = 'submitted') = (submitted_at IS NOT NULL)),
  CHECK ((status = 'submitted') = (student_consent_at IS NOT NULL))
);

CREATE TABLE public.boarding_counseling_assessment_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  assignment_id UUID NOT NULL,
  submitted_by_user_id UUID NOT NULL,
  answers_ciphertext TEXT NOT NULL CHECK (
    answers_ciphertext ~ '^v1:[0-9a-f]+$' AND length(answers_ciphertext) BETWEEN 61 AND 10059
  ),
  payload_fingerprint TEXT NOT NULL CHECK (payload_fingerprint ~ '^[0-9a-f]{64}$'),
  client_request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, assignment_id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, assignment_id) REFERENCES public.boarding_counseling_assessment_assignments(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, submitted_by_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);

CREATE TABLE public.boarding_counseling_assessment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  form_id UUID,
  assignment_id UUID,
  actor_user_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'form_created', 'form_published', 'form_closed', 'assignment_created', 'response_submitted', 'report_read'
  )),
  client_request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, form_id) REFERENCES public.boarding_counseling_assessment_forms(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, assignment_id) REFERENCES public.boarding_counseling_assessment_assignments(tenant_id, id) ON DELETE RESTRICT,
  CHECK ((event_type IN ('form_created','form_published','form_closed','report_read') AND form_id IS NOT NULL AND assignment_id IS NULL)
    OR (event_type IN ('assignment_created','response_submitted') AND form_id IS NULL AND assignment_id IS NOT NULL)),
  FOREIGN KEY (tenant_id, actor_user_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX boarding_counseling_assessment_assignment_student_idx
  ON public.boarding_counseling_assessment_assignments(tenant_id, student_id, assigned_at DESC);
CREATE INDEX boarding_counseling_assessment_assignment_form_idx
  ON public.boarding_counseling_assessment_assignments(tenant_id, form_id, status, assigned_at DESC);
CREATE INDEX boarding_counseling_assessment_response_form_idx
  ON public.boarding_counseling_assessment_responses(tenant_id, assignment_id, created_at DESC);
CREATE INDEX boarding_counseling_assessment_events_form_idx
  ON public.boarding_counseling_assessment_events(tenant_id, form_id, created_at DESC)
  WHERE form_id IS NOT NULL;

COMMENT ON TABLE public.boarding_counseling_assessment_forms IS
  'Versioned structured counseling forms. Questions and choices are frozen after publishing; responses contain no free text.';
COMMENT ON TABLE public.boarding_counseling_assessment_responses IS
  'Append-only encrypted student assessment answers. Plaintext answers are never stored in PostgreSQL.';
COMMENT ON TABLE public.boarding_counseling_assessment_events IS
  'Append-only metadata audit trail for counseling assessment assignments and reads; never stores answer content.';

ALTER TABLE public.boarding_counseling_assessment_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_forms FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_counselors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_counselors FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boarding_counseling_assessment_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.boarding_counseling_assessment_forms,
  public.boarding_counseling_assessment_counselors,
  public.boarding_counseling_assessment_assignments,
  public.boarding_counseling_assessment_responses,
  public.boarding_counseling_assessment_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.boarding_counseling_assessment_forms TO service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_assessment_counselors TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.boarding_counseling_assessment_assignments TO service_role;
GRANT SELECT, INSERT ON TABLE public.boarding_counseling_assessment_responses,
  public.boarding_counseling_assessment_events TO service_role;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_assessment_counselor_candidates(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (counselor_user_id UUID, counselor_name TEXT)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT;
        v_permissions JSONB;
BEGIN
  SELECT lower(role), module_permissions INTO v_role, v_permissions FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling assessment counselor access denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-assessments','false') <> 'true' THEN
    RAISE EXCEPTION 'Counseling assessment counselor permission denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT p.user_id, p.display_name::TEXT
  FROM public.profiles p
  WHERE p.tenant_id=p_tenant_id AND p.role='ustadz' AND p.status='active'
    AND coalesce(p.module_permissions->>'boarding','true') <> 'false'
    AND p.module_permissions->>'boarding.tab.counseling-interest' = 'true'
    AND p.module_permissions->>'boarding.action.read-counseling-assessment-results' = 'true'
  ORDER BY p.display_name, p.user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_assessment_forms(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS TABLE (
  form_id UUID, form_code TEXT, form_title TEXT, assessment_type TEXT, description TEXT,
  questions JSONB, form_status TEXT, created_at TIMESTAMPTZ, published_at TIMESTAMPTZ,
  assigned_counselor_count BIGINT, assignment_count BIGINT, submitted_count BIGINT
)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling assessment form read access denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-assessment-forms','false') <> 'true'
    OR (v_role='ustadz' AND coalesce(v_permissions->>'boarding.action.read-counseling-assessment-results','false') <> 'true')
    THEN
    RAISE EXCEPTION 'Counseling assessment form permission denied' USING ERRCODE='42501';
  END IF;
  RETURN QUERY SELECT f.id,f.code,f.title,f.assessment_type,f.description,f.questions,f.status,
    f.created_at,f.published_at,
    (SELECT count(*) FROM public.boarding_counseling_assessment_counselors c
      WHERE c.tenant_id=f.tenant_id AND c.form_id=f.id),
    (SELECT count(*) FROM public.boarding_counseling_assessment_assignments a
      WHERE a.tenant_id=f.tenant_id AND a.form_id=f.id AND a.status <> 'cancelled'),
    (SELECT count(*) FROM public.boarding_counseling_assessment_assignments a
      WHERE a.tenant_id=f.tenant_id AND a.form_id=f.id AND a.status='submitted')
  FROM public.boarding_counseling_assessment_forms f
  WHERE f.tenant_id=p_tenant_id AND (v_role IN ('admin','super_admin') OR EXISTS (
    SELECT 1 FROM public.boarding_counseling_assessment_counselors c
    WHERE c.tenant_id=f.tenant_id AND c.form_id=f.id AND c.counselor_user_id=p_actor_user_id
  ))
  ORDER BY f.created_at DESC,f.id DESC;
END;
$$;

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
    AND lower(coalesce(s.status,'')) NOT IN ('archived','alumni','graduated','inactive','nonaktif','disabled','dikeluarkan')
    AND (v_role IN ('admin','super_admin') OR EXISTS (
      SELECT 1 FROM public.boarding_staff_assignments b
      WHERE b.tenant_id=s.tenant_id AND b.user_id=p_actor_user_id
        AND b.room_id=s.room_id AND b.status='active'
    ))
  ORDER BY s.name,s.id;
END;
$$;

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
    IF (SELECT count(*) FROM jsonb_array_elements(v_question->'options') o
        WHERE jsonb_typeof(o) IS DISTINCT FROM 'object'
          OR coalesce(o->>'id','') !~ '^[a-zA-Z0-9_-]{1,48}$'
          OR length(btrim(coalesce(o->>'label',''))) NOT BETWEEN 1 AND 160
          OR coalesce(o->>'score','') !~ '^-?[0-9]{1,2}$'
          OR (o->>'score')::INTEGER NOT BETWEEN -20 AND 20
          OR (o ? 'outcomeCode' AND (o->>'outcomeCode') !~ '^[a-zA-Z0-9_-]{1,48}$')) <> jsonb_array_length(v_question->'options') THEN
      RAISE EXCEPTION 'Invalid counseling assessment answer choice' USING ERRCODE='22023';
    END IF;
    IF v_question->>'id' = ANY(v_question_ids) THEN
      RAISE EXCEPTION 'Duplicate counseling assessment question ID' USING ERRCODE='22023';
    END IF;
    v_question_ids := array_append(v_question_ids, v_question->>'id');
    IF (SELECT count(*) FROM jsonb_array_elements(v_question->'options') o)
       <> (SELECT count(DISTINCT o->>'id') FROM jsonb_array_elements(v_question->'options') o) THEN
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

CREATE OR REPLACE FUNCTION public.publish_boarding_counseling_assessment_form(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_form_id UUID,p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB; v_form public.boarding_counseling_assessment_forms%ROWTYPE;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Counseling assessment form management denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.manage-counseling-assessments','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-assessment-forms','false') <> 'true' THEN
    RAISE EXCEPTION 'Counseling assessment form permission denied' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_form FROM public.boarding_counseling_assessment_forms
  WHERE tenant_id=p_tenant_id AND id=p_form_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Counseling assessment form not found' USING ERRCODE='P0002'; END IF;
  IF p_action='publish' AND v_form.status='published' THEN
    RETURN jsonb_build_object('success',true,'alreadyApplied',true);
  ELSIF p_action='close' AND v_form.status='closed' THEN
    RETURN jsonb_build_object('success',true,'alreadyApplied',true);
  END IF;
  IF p_action='publish' AND v_form.status='draft' THEN
    UPDATE public.boarding_counseling_assessment_forms SET status='published',published_at=now()
      WHERE tenant_id=p_tenant_id AND id=p_form_id;
    INSERT INTO public.boarding_counseling_assessment_events(tenant_id,form_id,actor_user_id,event_type,client_request_id)
      VALUES(p_tenant_id,p_form_id,p_actor_user_id,'form_published',gen_random_uuid());
  ELSIF p_action='close' AND v_form.status='published' THEN
    UPDATE public.boarding_counseling_assessment_forms SET status='closed',closed_at=now()
      WHERE tenant_id=p_tenant_id AND id=p_form_id;
    INSERT INTO public.boarding_counseling_assessment_events(tenant_id,form_id,actor_user_id,event_type,client_request_id)
      VALUES(p_tenant_id,p_form_id,p_actor_user_id,'form_closed',gen_random_uuid());
  ELSE RAISE EXCEPTION 'Counseling assessment status transition is invalid' USING ERRCODE='23514'; END IF;
  RETURN jsonb_build_object('success',true);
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
      AND lower(coalesce(status,'')) NOT IN ('archived','alumni','graduated','inactive','nonaktif','disabled','dikeluarkan')) THEN
    RAISE EXCEPTION 'Student is outside tenant roster' USING ERRCODE='23503';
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
      AND lower(coalesce(s.status,'')) NOT IN ('archived','alumni','graduated','inactive','nonaktif','disabled','dikeluarkan')
    LIMIT 1;
    IF v_student_id IS NULL THEN RAISE EXCEPTION 'Student profile link is required' USING ERRCODE='42501'; END IF;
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

CREATE OR REPLACE FUNCTION public.submit_boarding_counseling_assessment_response(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_assignment_id UUID,p_ciphertext TEXT,
  p_payload_fingerprint TEXT,p_client_request_id UUID,p_student_consent BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_link TEXT; v_permissions JSONB; v_assignment public.boarding_counseling_assessment_assignments%ROWTYPE;
        v_existing public.boarding_counseling_assessment_responses%ROWTYPE;
BEGIN
  SELECT lower(role),linked_santri_id,module_permissions INTO v_role,v_link,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role <> 'santri'
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Only the linked student can submit this assessment' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.complete-counseling-assessment','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-assessment-forms','false') <> 'true' THEN
    RAISE EXCEPTION 'Counseling assessment submission permission denied' USING ERRCODE='42501';
  END IF;
  IF p_student_consent IS DISTINCT FROM TRUE OR p_client_request_id IS NULL
    OR p_payload_fingerprint !~ '^[0-9a-f]{64}$' OR p_ciphertext !~ '^v1:[0-9a-f]+$'
    OR length(p_ciphertext) NOT BETWEEN 61 AND 10059 THEN
    RAISE EXCEPTION 'Assessment consent and encrypted answers are required' USING ERRCODE='22023';
  END IF;
  SELECT a.* INTO v_assignment FROM public.boarding_counseling_assessment_assignments a
  JOIN public.students s ON s.tenant_id=a.tenant_id AND s.id=a.student_id
  WHERE a.tenant_id=p_tenant_id AND a.id=p_assignment_id
    AND (s.id::TEXT=v_link OR s.nis=v_link)
  FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assessment assignment not found' USING ERRCODE='P0002'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('counseling-assessment-response:'||p_tenant_id::TEXT||':'||p_client_request_id::TEXT,0));
  SELECT * INTO v_existing FROM public.boarding_counseling_assessment_responses
    WHERE tenant_id=p_tenant_id AND client_request_id=p_client_request_id;
  IF FOUND THEN
    IF v_existing.assignment_id IS DISTINCT FROM p_assignment_id OR v_existing.submitted_by_user_id IS DISTINCT FROM p_actor_user_id
      OR v_existing.payload_fingerprint IS DISTINCT FROM p_payload_fingerprint THEN
      RAISE EXCEPTION 'Assessment response request was reused for different data' USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('alreadyApplied',true,'responseId',v_existing.id);
  END IF;
  IF v_assignment.status <> 'assigned' OR (v_assignment.due_on IS NOT NULL AND v_assignment.due_on < current_date) THEN
    RAISE EXCEPTION 'Assessment is no longer open' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.boarding_counseling_assessment_forms f
  WHERE f.tenant_id=p_tenant_id AND f.id=v_assignment.form_id AND f.status='published' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assessment is no longer open' USING ERRCODE='42501'; END IF;
  INSERT INTO public.boarding_counseling_assessment_responses (
    tenant_id,assignment_id,submitted_by_user_id,answers_ciphertext,payload_fingerprint,client_request_id
  ) VALUES (p_tenant_id,p_assignment_id,p_actor_user_id,p_ciphertext,p_payload_fingerprint,p_client_request_id)
  RETURNING * INTO v_existing;
  UPDATE public.boarding_counseling_assessment_assignments
  SET status='submitted',student_consent_at=now(),submitted_at=now()
  WHERE tenant_id=p_tenant_id AND id=p_assignment_id;
  INSERT INTO public.boarding_counseling_assessment_events(tenant_id,assignment_id,actor_user_id,event_type,client_request_id)
    VALUES(p_tenant_id,p_assignment_id,p_actor_user_id,'response_submitted',p_client_request_id);
  RETURN jsonb_build_object('alreadyApplied',false,'responseId',v_existing.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_boarding_counseling_assessment_responses(
  p_tenant_id UUID,p_actor_user_id UUID,p_expected_role TEXT,p_form_id UUID
)
RETURNS TABLE (assignment_id UUID,student_grade TEXT,student_class_id TEXT,student_room_id TEXT,answers_ciphertext TEXT,submitted_at TIMESTAMPTZ)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  SELECT lower(role),module_permissions INTO v_role,v_permissions FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active';
  IF v_role IS DISTINCT FROM lower(coalesce(p_expected_role,'')) OR v_role NOT IN ('admin','super_admin','ustadz')
    OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active') THEN
    RAISE EXCEPTION 'Assessment results access denied' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_permissions->>'boarding','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.tab.counseling-interest','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.action.read-counseling-assessment-results','false') <> 'true'
    OR coalesce(v_permissions->>'boarding.field.counseling-assessment-responses','false') <> 'true' THEN
    RAISE EXCEPTION 'Assessment result permission denied' USING ERRCODE='42501';
  END IF;
  IF v_role='ustadz' AND NOT EXISTS (SELECT 1 FROM public.boarding_counseling_assessment_counselors c
    WHERE c.tenant_id=p_tenant_id AND c.form_id=p_form_id AND c.counselor_user_id=p_actor_user_id) THEN
    RAISE EXCEPTION 'Counselor is not assigned to this assessment' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.boarding_counseling_assessment_forms
    WHERE tenant_id=p_tenant_id AND id=p_form_id) THEN
    RAISE EXCEPTION 'Counseling assessment form not found' USING ERRCODE='P0002';
  END IF;
  INSERT INTO public.boarding_counseling_assessment_events(tenant_id,form_id,actor_user_id,event_type,client_request_id)
    VALUES(p_tenant_id,p_form_id,p_actor_user_id,'report_read',gen_random_uuid());
  RETURN QUERY SELECT a.id,s.grade::TEXT,s.class_id::TEXT,s.room_id::TEXT,r.answers_ciphertext,r.created_at
  FROM public.boarding_counseling_assessment_assignments a
  JOIN public.students s ON s.tenant_id=a.tenant_id AND s.id=a.student_id
  JOIN public.boarding_counseling_assessment_responses r ON r.tenant_id=a.tenant_id AND r.assignment_id=a.id
  WHERE a.tenant_id=p_tenant_id AND a.form_id=p_form_id AND a.status='submitted'
  ORDER BY r.created_at,a.id LIMIT 5001;
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_assessment_counselor_candidates(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_assessment_forms(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_assessment_students(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.create_boarding_counseling_assessment_form(UUID,UUID,TEXT,TEXT,TEXT,TEXT,TEXT,JSONB,UUID[],UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.publish_boarding_counseling_assessment_form(UUID,UUID,TEXT,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.assign_boarding_counseling_assessment(UUID,UUID,TEXT,UUID,UUID,DATE,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_assessment_assignments(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.submit_boarding_counseling_assessment_response(UUID,UUID,TEXT,UUID,TEXT,TEXT,UUID,BOOLEAN) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.list_boarding_counseling_assessment_responses(UUID,UUID,TEXT,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_assessment_counselor_candidates(UUID,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_assessment_forms(UUID,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_assessment_students(UUID,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_boarding_counseling_assessment_form(UUID,UUID,TEXT,TEXT,TEXT,TEXT,TEXT,JSONB,UUID[],UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.publish_boarding_counseling_assessment_form(UUID,UUID,TEXT,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.assign_boarding_counseling_assessment(UUID,UUID,TEXT,UUID,UUID,DATE,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_assessment_assignments(UUID,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.submit_boarding_counseling_assessment_response(UUID,UUID,TEXT,UUID,TEXT,TEXT,UUID,BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_assessment_responses(UUID,UUID,TEXT,UUID) TO service_role;

COMMIT;
