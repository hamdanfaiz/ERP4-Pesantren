-- Read report students in bounded pages while preserving the existing tenant and homeroom authorization.
CREATE OR REPLACE FUNCTION public.get_academic_report_workspace_page(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT, p_after UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_term public.academic_terms%ROWTYPE;
  v_threshold NUMERIC;
  v_classes JSONB := '[]'::JSONB;
  v_teachers JSONB := '[]'::JSONB;
  v_homerooms JSONB;
  v_students JSONB;
  v_last UUID;
BEGIN
  v_role := public.academic_report_authorize(
    p_tenant_id, p_actor_user_id, p_expected_role, ARRAY['admin', 'super_admin', 'ustadz']
  );
  v_threshold := public.academic_kktp_threshold(p_tenant_id);
  SELECT * INTO v_term FROM public.academic_terms WHERE tenant_id = p_tenant_id AND status = 'open';

  IF v_role IN ('admin', 'super_admin') THEN
    IF (SELECT count(*) FROM public.master_data_records WHERE tenant_id = p_tenant_id AND category = 'Kelas'
        AND lower(status) NOT IN ('inactive', 'nonaktif', 'disabled', 'arsip')) > 200
      OR (SELECT count(*) FROM public.profiles WHERE tenant_id = p_tenant_id AND status = 'active'
        AND lower(role::TEXT) = 'ustadz') > 200 THEN
      RAISE EXCEPTION 'Pilihan kelas atau pengajar rapor melebihi batas 200' USING ERRCODE = '22023';
    END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name', name) ORDER BY lower(name), id), '[]'::JSONB)
      INTO v_classes FROM public.master_data_records WHERE tenant_id = p_tenant_id AND category = 'Kelas'
      AND lower(status) NOT IN ('inactive', 'nonaktif', 'disabled', 'arsip');
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', user_id, 'name', display_name) ORDER BY lower(display_name), user_id), '[]'::JSONB)
      INTO v_teachers FROM public.profiles WHERE tenant_id = p_tenant_id AND status = 'active' AND lower(role::TEXT) = 'ustadz';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('classId', a.class_id, 'className', c.name,
    'teacherUserId', a.teacher_user_id, 'teacherName', t.display_name) ORDER BY lower(c.name), a.class_id), '[]'::JSONB)
    INTO v_homerooms
  FROM public.academic_homeroom_assignments a
  JOIN public.master_data_records c ON c.tenant_id = a.tenant_id AND c.category = 'Kelas' AND c.id = a.class_id
  JOIN public.profiles t ON t.tenant_id = a.tenant_id AND t.user_id = a.teacher_user_id
  WHERE a.tenant_id = p_tenant_id AND a.term_id = v_term.id
    AND (v_role IN ('admin', 'super_admin') OR a.teacher_user_id = p_actor_user_id);

  WITH page AS (
    SELECT s.id, s.name, s.nis, s.class_id, c.name AS class_name
    FROM public.students s
    JOIN public.master_data_records c ON c.tenant_id = s.tenant_id AND c.category = 'Kelas' AND c.id = s.class_id
    WHERE s.tenant_id = p_tenant_id AND v_term.id IS NOT NULL AND (p_after IS NULL OR s.id > p_after)
      AND lower(btrim(s.status)) NOT IN ('archived', 'archive', 'arsip', 'inactive', 'nonaktif', 'tidak aktif', 'alumni', 'graduated', 'lulus', 'dikeluarkan')
      AND EXISTS (SELECT 1 FROM public.academic_homeroom_assignments a
        WHERE a.tenant_id = s.tenant_id AND a.term_id = v_term.id AND a.class_id = s.class_id
          AND (v_role IN ('admin', 'super_admin') OR a.teacher_user_id = p_actor_user_id))
    ORDER BY s.id LIMIT 250
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('studentId', s.id, 'studentName', s.name, 'nis', s.nis,
    'classId', s.class_id, 'className', s.class_name, 'status', COALESCE(card.status, 'unstarted'),
    'comment', card.homeroom_comment, 'lines', card.lines, 'publishedAt', card.published_at) ORDER BY s.id), '[]'::JSONB),
    (array_agg(s.id ORDER BY s.id DESC))[1]
    INTO v_students, v_last
  FROM page s LEFT JOIN public.academic_report_cards card
    ON card.tenant_id = p_tenant_id AND card.term_id = v_term.id AND card.student_id = s.id;

  RETURN jsonb_build_object('success', true, 'threshold', v_threshold,
    'term', CASE WHEN v_term.id IS NULL THEN NULL ELSE jsonb_build_object('id', v_term.id, 'name', v_term.name,
      'startsOn', v_term.starts_on, 'endsOn', v_term.ends_on, 'status', v_term.status) END,
    'homerooms', v_homerooms, 'students', v_students, 'classes', v_classes, 'teachers', v_teachers,
    'nextCursor', CASE WHEN jsonb_array_length(v_students) = 250 THEN v_last ELSE NULL END);
END;
$$;

REVOKE ALL ON FUNCTION public.get_academic_report_workspace_page(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_academic_report_workspace_page(UUID, UUID, TEXT, UUID) TO service_role;
