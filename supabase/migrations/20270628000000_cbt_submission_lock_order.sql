-- Serialize start and submission in the same assignment-then-attempt order.
BEGIN;
CREATE OR REPLACE FUNCTION public.submit_cbt_attempt_guarded(
  p_tenant_id uuid, p_actor_user_id uuid, p_attempt_id uuid, p_expected_answers jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE
  student uuid;
  assignment uuid;
  attempt public.cbt_attempts%ROWTYPE;
BEGIN
  SELECT CASE WHEN linked_santri_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    THEN linked_santri_id::uuid ELSE NULL END INTO student
  FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' AND role='santri'
    AND (NOT (module_permissions ? 'cbt') OR COALESCE(module_permissions->>'cbt','false')='true')
  FOR SHARE;
  IF student IS NULL OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id=p_tenant_id AND status='active')
    OR NOT EXISTS (SELECT 1 FROM public.students WHERE tenant_id=p_tenant_id AND id=student
      AND lower(status) NOT IN ('archived','alumni','graduated','inactive','nonaktif','dikeluarkan')) THEN
    RAISE EXCEPTION 'Operasi CBT ditolak oleh kebijakan tenant' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_expected_answers) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Jawaban ujian tidak valid' USING ERRCODE='22023';
  END IF;
  -- Match start_cbt_attempt: lock the assignment before the attempt.
  SELECT assignment_id INTO assignment FROM public.cbt_attempts
    WHERE tenant_id=p_tenant_id AND id=p_attempt_id AND student_id=student;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pengerjaan ujian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  PERFORM 1 FROM public.cbt_exam_assignments
    WHERE tenant_id=p_tenant_id AND id=assignment FOR UPDATE;
  SELECT * INTO attempt FROM public.cbt_attempts
    WHERE tenant_id=p_tenant_id AND id=p_attempt_id AND student_id=student FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pengerjaan ujian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF attempt.submitted_at IS NULL AND attempt.answers IS DISTINCT FROM p_expected_answers THEN
    RAISE EXCEPTION 'Jawaban berubah di perangkat lain. Muat jawaban server sebelum mengumpulkan.' USING ERRCODE='23505';
  END IF;
  RETURN public.submit_cbt_attempt(p_tenant_id,p_actor_user_id,p_attempt_id);
END $$;
COMMIT;
