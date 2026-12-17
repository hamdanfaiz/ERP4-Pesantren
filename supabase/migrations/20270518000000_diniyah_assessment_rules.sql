-- Versioned Diniyah rules reuse the academic subject and curriculum catalogs.
BEGIN;
CREATE TABLE public.academic_diniyah_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  subject_domain TEXT NOT NULL DEFAULT 'academic_subject' CHECK (subject_domain = 'academic_subject'),
  curriculum_domain TEXT NOT NULL DEFAULT 'academic_curriculum' CHECK (curriculum_domain = 'academic_curriculum'),
  subject_id UUID NOT NULL,
  curriculum_id UUID NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  family TEXT NOT NULL CHECK (family IN ('quran', 'hadis', 'fikih', 'akidah_akhlak', 'bahasa_arab', 'nahwu_sharaf', 'tarikh', 'ushul_fikih', 'lainnya')),
  threshold NUMERIC(5,2) NOT NULL CHECK (threshold BETWEEN 0 AND 100),
  knowledge_weight NUMERIC(5,2) NOT NULL CHECK (knowledge_weight BETWEEN 0 AND 100),
  practice_weight NUMERIC(5,2) NOT NULL CHECK (practice_weight BETWEEN 0 AND 100),
  attitude_weight NUMERIC(5,2) NOT NULL CHECK (attitude_weight BETWEEN 0 AND 100),
  actor_id UUID NOT NULL,
  request_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (knowledge_weight + practice_weight + attitude_weight = 100),
  UNIQUE (tenant_id, subject_id, curriculum_id, version),
  UNIQUE (tenant_id, request_id),
  FOREIGN KEY (tenant_id, subject_domain, subject_id) REFERENCES public.tenant_reference_items(tenant_id, domain, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, curriculum_domain, curriculum_id) REFERENCES public.tenant_reference_items(tenant_id, domain, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, actor_id) REFERENCES public.profiles(tenant_id, user_id) ON DELETE RESTRICT
);
ALTER TABLE public.academic_diniyah_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_diniyah_rules FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.academic_diniyah_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.academic_diniyah_rules TO service_role;

CREATE FUNCTION public.save_academic_diniyah_rule(
  p_tenant_id UUID, p_actor_id UUID, p_request_id UUID, p_subject_id UUID, p_curriculum_id UUID,
  p_family TEXT, p_threshold NUMERIC, p_knowledge NUMERIC, p_practice NUMERIC, p_attitude NUMERIC
) RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  v_existing public.academic_diniyah_rules%ROWTYPE;
  v_subject_unit UUID;
  v_curriculum_unit UUID;
  v_version INTEGER;
  v_id UUID;
BEGIN
  IF p_request_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.tenants t ON t.id = p.tenant_id
    WHERE p.tenant_id = p_tenant_id AND p.user_id = p_actor_id AND p.status = 'active'
      AND p.role IN ('admin', 'super_admin') AND t.status = 'active'
      AND (NOT (p.module_permissions ? 'academic') OR p.module_permissions->>'academic' = 'true')
  ) THEN RAISE EXCEPTION 'Akses aturan penilaian ditolak' USING ERRCODE = '42501'; END IF;
  IF p_family IS NULL OR p_family NOT IN ('quran', 'hadis', 'fikih', 'akidah_akhlak', 'bahasa_arab', 'nahwu_sharaf', 'tarikh', 'ushul_fikih', 'lainnya')
    OR p_threshold IS NULL OR p_threshold NOT BETWEEN 0 AND 100 OR p_threshold <> round(p_threshold, 2)
    OR p_knowledge IS NULL OR p_practice IS NULL OR p_attitude IS NULL
    OR p_knowledge NOT BETWEEN 0 AND 100 OR p_practice NOT BETWEEN 0 AND 100 OR p_attitude NOT BETWEEN 0 AND 100
    OR p_knowledge <> round(p_knowledge, 2) OR p_practice <> round(p_practice, 2) OR p_attitude <> round(p_attitude, 2)
    OR p_knowledge + p_practice + p_attitude <> 100 THEN
    RAISE EXCEPTION 'Bobot dan ambang penilaian tidak valid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('diniyah-request:' || p_tenant_id::text || ':' || p_request_id::text, 0));
  SELECT * INTO v_existing FROM public.academic_diniyah_rules WHERE tenant_id = p_tenant_id AND request_id = p_request_id;
  IF FOUND THEN
    IF (v_existing.actor_id, v_existing.subject_id, v_existing.curriculum_id, v_existing.family, v_existing.threshold,
      v_existing.knowledge_weight, v_existing.practice_weight, v_existing.attitude_weight)
      IS DISTINCT FROM (p_actor_id, p_subject_id, p_curriculum_id, p_family, p_threshold, p_knowledge, p_practice, p_attitude) THEN
      RAISE EXCEPTION 'Kunci permintaan telah digunakan' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('id', v_existing.id, 'version', v_existing.version);
  END IF;
  SELECT organization_unit_id INTO v_subject_unit FROM public.tenant_reference_items
    WHERE tenant_id = p_tenant_id AND domain = 'academic_subject' AND id = p_subject_id AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mata pelajaran tidak ditemukan' USING ERRCODE = '22023'; END IF;
  SELECT organization_unit_id INTO v_curriculum_unit FROM public.tenant_reference_items
    WHERE tenant_id = p_tenant_id AND domain = 'academic_curriculum' AND id = p_curriculum_id AND status = 'active' FOR SHARE;
  IF NOT FOUND OR (v_subject_unit IS NOT NULL AND v_curriculum_unit IS NOT NULL AND v_subject_unit <> v_curriculum_unit) THEN
    RAISE EXCEPTION 'Kurikulum tidak sesuai dengan mata pelajaran' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('diniyah-rule:' || p_tenant_id::text || ':' || p_subject_id::text || ':' || p_curriculum_id::text, 0));
  SELECT coalesce(max(version), 0) + 1 INTO v_version FROM public.academic_diniyah_rules
    WHERE tenant_id = p_tenant_id AND subject_id = p_subject_id AND curriculum_id = p_curriculum_id;
  INSERT INTO public.academic_diniyah_rules (tenant_id, subject_id, curriculum_id, version, family, threshold,
    knowledge_weight, practice_weight, attitude_weight, actor_id, request_id)
  VALUES (p_tenant_id, p_subject_id, p_curriculum_id, v_version, p_family, p_threshold, p_knowledge, p_practice, p_attitude, p_actor_id, p_request_id)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'version', v_version);
END; $$;
REVOKE ALL ON FUNCTION public.save_academic_diniyah_rule(UUID,UUID,UUID,UUID,UUID,TEXT,NUMERIC,NUMERIC,NUMERIC,NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_academic_diniyah_rule(UUID,UUID,UUID,UUID,UUID,TEXT,NUMERIC,NUMERIC,NUMERIC,NUMERIC) TO service_role;
CREATE OR REPLACE FUNCTION public.academic_report_score_snapshot(
  p_tenant_id UUID,
  p_student_id UUID,
  p_starts_on DATE,
  p_ends_on DATE,
  p_threshold NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.academic_records%ROWTYPE;
  v_score NUMERIC;
  v_subject TEXT;
  v_assessment_type TEXT;
  v_category TEXT;
  v_lines JSONB := '[]'::JSONB;
  v_canonical TEXT := trim(to_char(p_threshold, '990.00'));
  v_count INTEGER := 0;
  v_effective_threshold NUMERIC;
BEGIN
  FOR v_row IN
    SELECT a.*
    FROM public.academic_records AS a
    WHERE a.tenant_id = p_tenant_id AND a.kind = 'assessment' AND a.student_id = p_student_id
      AND a.deleted_at IS NULL
      AND (a.created_at AT TIME ZONE 'Asia/Jakarta')::DATE BETWEEN p_starts_on AND p_ends_on
    ORDER BY btrim(a.record_data->>'subject'), btrim(a.record_data->>'assessmentType'), a.created_at, a.id
  LOOP
    v_subject := btrim(COALESCE(v_row.record_data->>'subject', ''));
    v_assessment_type := btrim(COALESCE(v_row.record_data->>'assessmentType', ''));
    v_category := COALESCE(v_row.record_data->>'category', '');
    BEGIN
      v_score := (v_row.record_data->>'score')::NUMERIC;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Ada nilai pada rentang semester yang tidak dapat dimasukkan ke rapor' USING ERRCODE = '22023';
    END;
    IF v_subject = '' OR length(v_subject) > 150 OR v_assessment_type = '' OR length(v_assessment_type) > 100
       OR v_category NOT IN ('Formative', 'Summative')
       OR v_score IS NULL OR v_score < 0 OR v_score > 100 THEN
      RAISE EXCEPTION 'Ada nilai pada rentang semester yang tidak dapat dimasukkan ke rapor' USING ERRCODE = '22023';
    END IF;
    v_effective_threshold := p_threshold;
    IF COALESCE(v_row.record_data->>'diniyahRuleId', '') <> '' THEN
      BEGIN
        SELECT rule.threshold INTO v_effective_threshold FROM public.academic_diniyah_rules rule
        WHERE rule.tenant_id = p_tenant_id AND rule.id = (v_row.record_data->>'diniyahRuleId')::uuid
          AND rule.subject_id::text = v_row.record_data->>'subjectReferenceId';
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Aturan Diniyah tidak valid' USING ERRCODE = '22023';
      END;
      IF v_effective_threshold IS NULL THEN RAISE EXCEPTION 'Aturan Diniyah tidak ditemukan' USING ERRCODE = '22023'; END IF;
      v_canonical := v_canonical || E'\nrule:' || (v_row.record_data->>'diniyahRuleId') || ':' || v_effective_threshold::text;
    END IF;
    v_count := v_count + 1;
    v_canonical := v_canonical || E'\n' || v_row.id::TEXT || '|' || v_subject || '|' || v_assessment_type || '|' || v_category || '|' || trim(to_char(v_score, '990.00'));
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'subject', v_subject,
      'assessmentType', v_assessment_type,
      'category', v_category,
      'score', v_score,
      'remedialStatus', CASE WHEN v_score < v_effective_threshold THEN 'Needed' ELSE 'None' END
    ));
  END LOOP;
  RETURN jsonb_build_object(
    'count', v_count,
    'lines', v_lines,
    'fingerprint', encode(extensions.digest(convert_to(v_canonical, 'UTF8'), 'sha256'), 'hex')
  );
END;
$$;

COMMIT;
