-- Offline submissions may create a first response, but never replace a newer response.
BEGIN;
CREATE FUNCTION public.submit_lms_offline_assignment(
  p_tenant_id uuid, p_actor_user_id uuid, p_request_id uuid, p_assignment_id uuid, p_text text, p_url text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE student uuid;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_request_id IS NULL OR p_assignment_id IS NULL THEN
    RAISE EXCEPTION 'Permintaan tugas luring tidak valid' USING ERRCODE='22023';
  END IF;
  SELECT CASE WHEN linked_santri_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    THEN linked_santri_id::uuid ELSE NULL END INTO student
    FROM public.profiles WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND role='santri' AND status='active' FOR SHARE;
  IF student IS NULL THEN RAISE EXCEPTION 'Akun santri tidak aktif' USING ERRCODE='42501'; END IF;
  -- Match the lock order and keys of submit_lms_assignment, including online requests.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'lms-submission-request:' || p_tenant_id::text || ':' || p_request_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.lms_submission_requests WHERE tenant_id=p_tenant_id AND request_id=p_request_id) THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'lms-submission:' || p_tenant_id::text || ':' || p_assignment_id::text || ':' || student::text, 0));
    IF EXISTS (SELECT 1 FROM public.lms_submissions WHERE tenant_id=p_tenant_id AND assignment_id=p_assignment_id AND student_id=student) THEN
      RAISE EXCEPTION 'Pengumpulan telah tersedia. Tinjau jawaban di LMS sebelum mengubahnya.' USING ERRCODE='23505';
    END IF;
  END IF;
  -- The existing function checks enrollment, permissions, deadline and payload-bound retries.
  RETURN public.submit_lms_assignment(p_tenant_id,p_actor_user_id,p_request_id,p_assignment_id,p_text,p_url);
END $$;
REVOKE ALL ON FUNCTION public.submit_lms_offline_assignment(uuid,uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.submit_lms_offline_assignment(uuid,uuid,uuid,uuid,text,text) TO service_role;
COMMIT;
