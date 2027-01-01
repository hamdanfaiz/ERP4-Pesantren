-- Append-only school health assessments for growth and oral health.
-- Measurements are observations only; this migration does not provide diagnoses.
BEGIN;

CREATE TABLE public.healthcare_growth_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  measured_on DATE NOT NULL,
  height_cm NUMERIC(5,2) NOT NULL CHECK (height_cm BETWEEN 20 AND 250),
  weight_kg NUMERIC(5,2) NOT NULL CHECK (weight_kg BETWEEN 1 AND 400),
  bmi NUMERIC(5,2) GENERATED ALWAYS AS (
    round(weight_kg / ((height_cm / 100) * (height_cm / 100)), 2)
  ) STORED,
  observation TEXT NOT NULL DEFAULT '' CHECK (length(observation) <= 1500),
  client_request_id UUID NOT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX healthcare_growth_student_date_idx
  ON public.healthcare_growth_assessments(tenant_id, student_id, measured_on DESC, created_at DESC);

CREATE TABLE public.healthcare_dental_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL,
  examined_on DATE NOT NULL,
  oral_status TEXT NOT NULL CHECK (oral_status IN ('routine', 'monitor', 'referral_recommended')),
  brushing_status TEXT NOT NULL CHECK (brushing_status IN ('regular', 'inconsistent', 'needs_guidance', 'not_assessed')),
  findings TEXT NOT NULL DEFAULT '' CHECK (length(findings) <= 1500),
  care_plan TEXT NOT NULL DEFAULT '' CHECK (length(care_plan) <= 1500),
  client_request_id UUID NOT NULL,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_request_id),
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, created_by) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX healthcare_dental_student_date_idx
  ON public.healthcare_dental_assessments(tenant_id, student_id, examined_on DESC, created_at DESC);

COMMENT ON TABLE public.healthcare_growth_assessments IS
  'Append-only tenant-scoped school growth measurements; BMI is descriptive and not a diagnosis.';
COMMENT ON TABLE public.healthcare_dental_assessments IS
  'Append-only tenant-scoped oral-health observations; not a medical diagnosis.';

ALTER TABLE public.healthcare_growth_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.healthcare_growth_assessments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.healthcare_dental_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.healthcare_dental_assessments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.healthcare_growth_assessments, public.healthcare_dental_assessments
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.healthcare_growth_assessments, public.healthcare_dental_assessments TO service_role;

CREATE OR REPLACE FUNCTION public.create_healthcare_growth_assessment(
  p_tenant_id UUID, p_actor_user_id UUID, p_item JSONB
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_student_id UUID;
  v_request_id UUID;
  v_id UUID;
  v_existing public.healthcare_growth_assessments%ROWTYPE;
  v_measured_on DATE;
  v_height NUMERIC(5,2);
  v_weight NUMERIC(5,2);
  v_observation TEXT;
BEGIN
  SELECT role INTO v_role
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active'
    AND role IN ('admin', 'super_admin')
    AND (NOT (module_permissions ? 'healthcare') OR COALESCE(module_permissions->>'healthcare', 'false') = 'true')
  FOR SHARE;
  IF v_role IS NULL OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Healthcare access denied' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_item) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid growth assessment' USING ERRCODE = '22023';
  END IF;
  v_student_id := NULLIF(p_item->>'studentId', '')::UUID;
  v_request_id := NULLIF(p_item->>'clientRequestId', '')::UUID;
  v_measured_on := NULLIF(p_item->>'measuredOn', '')::DATE;
  v_height := NULLIF(p_item->>'heightCm', '')::NUMERIC;
  v_weight := NULLIF(p_item->>'weightKg', '')::NUMERIC;
  v_observation := btrim(COALESCE(p_item->>'observation', ''));
  IF v_student_id IS NULL OR v_request_id IS NULL OR v_measured_on IS NULL
    OR v_height IS NULL OR v_weight IS NULL OR v_height NOT BETWEEN 20 AND 250
    OR v_weight NOT BETWEEN 1 AND 400 OR length(v_observation) > 1500 THEN
    RAISE EXCEPTION 'Invalid growth assessment values' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE tenant_id = p_tenant_id AND id = v_student_id) THEN
    RAISE EXCEPTION 'Student is outside tenant roster' USING ERRCODE = '23503';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('health-growth:' || p_tenant_id::TEXT || ':' || v_request_id::TEXT, 0));
  SELECT * INTO v_existing FROM public.healthcare_growth_assessments
    WHERE tenant_id = p_tenant_id AND client_request_id = v_request_id;
  IF FOUND THEN
    IF v_existing.created_by IS DISTINCT FROM p_actor_user_id
      OR v_existing.student_id IS DISTINCT FROM v_student_id
      OR v_existing.measured_on IS DISTINCT FROM v_measured_on
      OR v_existing.height_cm IS DISTINCT FROM v_height
      OR v_existing.weight_kg IS DISTINCT FROM v_weight
      OR v_existing.observation IS DISTINCT FROM v_observation THEN
      RAISE EXCEPTION 'Healthcare growth assessment request ID was already used for a different mutation' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('id', v_existing.id, 'alreadyApplied', true);
  END IF;
  INSERT INTO public.healthcare_growth_assessments
    (tenant_id, student_id, measured_on, height_cm, weight_kg, observation, client_request_id, created_by)
  VALUES (p_tenant_id, v_student_id, v_measured_on, v_height, v_weight, v_observation, v_request_id, p_actor_user_id)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'alreadyApplied', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_healthcare_dental_assessment(
  p_tenant_id UUID, p_actor_user_id UUID, p_item JSONB
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_student_id UUID;
  v_request_id UUID;
  v_id UUID;
  v_existing public.healthcare_dental_assessments%ROWTYPE;
  v_examined_on DATE;
  v_oral_status TEXT;
  v_brushing_status TEXT;
  v_findings TEXT;
  v_care_plan TEXT;
BEGIN
  SELECT role INTO v_role
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active'
    AND role IN ('admin', 'super_admin')
    AND (NOT (module_permissions ? 'healthcare') OR COALESCE(module_permissions->>'healthcare', 'false') = 'true')
  FOR SHARE;
  IF v_role IS NULL OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Healthcare access denied' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_item) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid dental assessment' USING ERRCODE = '22023';
  END IF;
  v_student_id := NULLIF(p_item->>'studentId', '')::UUID;
  v_request_id := NULLIF(p_item->>'clientRequestId', '')::UUID;
  v_examined_on := NULLIF(p_item->>'examinedOn', '')::DATE;
  v_oral_status := COALESCE(p_item->>'oralStatus', '');
  v_brushing_status := COALESCE(p_item->>'brushingStatus', '');
  v_findings := btrim(COALESCE(p_item->>'findings', ''));
  v_care_plan := btrim(COALESCE(p_item->>'carePlan', ''));
  IF v_student_id IS NULL OR v_request_id IS NULL OR v_examined_on IS NULL
    OR v_oral_status NOT IN ('routine', 'monitor', 'referral_recommended')
    OR v_brushing_status NOT IN ('regular', 'inconsistent', 'needs_guidance', 'not_assessed')
    OR length(v_findings) > 1500 OR length(v_care_plan) > 1500 THEN
    RAISE EXCEPTION 'Invalid dental assessment values' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.students WHERE tenant_id = p_tenant_id AND id = v_student_id) THEN
    RAISE EXCEPTION 'Student is outside tenant roster' USING ERRCODE = '23503';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('health-dental:' || p_tenant_id::TEXT || ':' || v_request_id::TEXT, 0));
  SELECT * INTO v_existing FROM public.healthcare_dental_assessments
    WHERE tenant_id = p_tenant_id AND client_request_id = v_request_id;
  IF FOUND THEN
    IF v_existing.created_by IS DISTINCT FROM p_actor_user_id
      OR v_existing.student_id IS DISTINCT FROM v_student_id
      OR v_existing.examined_on IS DISTINCT FROM v_examined_on
      OR v_existing.oral_status IS DISTINCT FROM v_oral_status
      OR v_existing.brushing_status IS DISTINCT FROM v_brushing_status
      OR v_existing.findings IS DISTINCT FROM v_findings
      OR v_existing.care_plan IS DISTINCT FROM v_care_plan THEN
      RAISE EXCEPTION 'Healthcare dental assessment request ID was already used for a different mutation' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('id', v_existing.id, 'alreadyApplied', true);
  END IF;
  INSERT INTO public.healthcare_dental_assessments
    (tenant_id, student_id, examined_on, oral_status, brushing_status, findings, care_plan, client_request_id, created_by)
  VALUES (p_tenant_id, v_student_id, v_examined_on, v_oral_status, v_brushing_status, v_findings, v_care_plan, v_request_id, p_actor_user_id)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'alreadyApplied', false);
END;
$$;

REVOKE ALL ON FUNCTION public.create_healthcare_growth_assessment(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_healthcare_growth_assessment(UUID, UUID, JSONB) TO service_role;
REVOKE ALL ON FUNCTION public.create_healthcare_dental_assessment(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_healthcare_dental_assessment(UUID, UUID, JSONB) TO service_role;

COMMIT;
