-- Compare the last confirmed snapshot while holding the attempt lock.
-- The existing save function remains responsible for validating question options.
BEGIN;
CREATE FUNCTION public.save_cbt_attempt_answers_guarded(
  p_tenant_id uuid, p_actor_user_id uuid, p_attempt_id uuid, p_answers jsonb, p_expected_answers jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE
  student uuid;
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
  IF jsonb_typeof(p_answers) IS DISTINCT FROM 'object' OR jsonb_typeof(p_expected_answers) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Jawaban ujian tidak valid' USING ERRCODE='22023';
  END IF;
  SELECT * INTO attempt FROM public.cbt_attempts
    WHERE tenant_id=p_tenant_id AND id=p_attempt_id AND student_id=student FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pengerjaan ujian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF attempt.submitted_at IS NOT NULL OR now() >= attempt.expires_at THEN
    RAISE EXCEPTION 'Pengerjaan ujian telah ditutup' USING ERRCODE='23514';
  END IF;
  -- A lost successful response can be retried without changing the row.
  IF attempt.answers = p_answers THEN
    RETURN jsonb_build_object('saved',true,'expiresAt',attempt.expires_at);
  END IF;
  IF attempt.answers IS DISTINCT FROM p_expected_answers THEN
    RAISE EXCEPTION 'Jawaban berubah di perangkat lain. Muat jawaban server sebelum melanjutkan.' USING ERRCODE='23505';
  END IF;
  RETURN public.save_cbt_attempt_answers(p_tenant_id,p_actor_user_id,p_attempt_id,p_answers);
END $$;
REVOKE ALL ON FUNCTION public.save_cbt_attempt_answers_guarded(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_cbt_attempt_answers_guarded(uuid,uuid,uuid,jsonb,jsonb) TO service_role;

CREATE FUNCTION public.submit_cbt_attempt_guarded(
  p_tenant_id uuid, p_actor_user_id uuid, p_attempt_id uuid, p_expected_answers jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE
  student uuid;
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
  SELECT * INTO attempt FROM public.cbt_attempts
    WHERE tenant_id=p_tenant_id AND id=p_attempt_id AND student_id=student FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pengerjaan ujian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  IF attempt.submitted_at IS NULL AND attempt.answers IS DISTINCT FROM p_expected_answers THEN
    RAISE EXCEPTION 'Jawaban berubah di perangkat lain. Muat jawaban server sebelum mengumpulkan.' USING ERRCODE='23505';
  END IF;
  RETURN public.submit_cbt_attempt(p_tenant_id,p_actor_user_id,p_attempt_id);
END $$;
REVOKE ALL ON FUNCTION public.submit_cbt_attempt_guarded(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.submit_cbt_attempt_guarded(uuid,uuid,uuid,jsonb) TO service_role;
COMMIT;
