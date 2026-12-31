-- Add audited, per-case print/export opt-ins. Every existing/new case stays off.
BEGIN;

ALTER TABLE public.boarding_counseling_sessions
  ADD COLUMN print_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN export_enabled BOOLEAN NOT NULL DEFAULT FALSE;
COMMENT ON COLUMN public.boarding_counseling_sessions.print_enabled IS
  'Explicit per-case opt-in for one-case print output; does not grant note access and defaults off.';
COMMENT ON COLUMN public.boarding_counseling_sessions.export_enabled IS
  'Explicit per-case opt-in for one-case export; does not grant note access and defaults off.';

ALTER TABLE public.boarding_counseling_events
  ADD COLUMN event_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  ADD CONSTRAINT boarding_counseling_events_metadata_object_check
    CHECK (jsonb_typeof(event_metadata) = 'object');
ALTER TABLE public.boarding_counseling_events
  DROP CONSTRAINT boarding_counseling_events_event_type_check;
ALTER TABLE public.boarding_counseling_events
  ADD CONSTRAINT boarding_counseling_events_event_type_check
    CHECK (event_type IN (
      'session_recorded', 'session_read', 'counselor_assigned', 'counselor_revoked',
      'case_output_policy_changed', 'session_print_requested', 'session_export_requested'
    ));
COMMENT ON COLUMN public.boarding_counseling_events.event_metadata IS
  'Non-content audit metadata only. Must never contain a counseling note, attachment bytes, token, or note fingerprint.';
GRANT UPDATE (print_enabled, export_enabled)
  ON TABLE public.boarding_counseling_sessions TO service_role;

CREATE FUNCTION public.list_boarding_counseling_case_output_policy(
  p_tenant_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT
)
RETURNS TABLE (session_id UUID, print_enabled BOOLEAN, export_enabled BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Permintaan pilihan keluaran konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(profile.role)), profile.module_permissions
  INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat membaca pilihan keluaran konseling' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT session.id, session.print_enabled, session.export_enabled
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id
    AND (
      v_role IN ('admin', 'super_admin')
      OR (
        v_role = 'ustadz'
        AND (
          session.counselor_user_id = p_actor_user_id
          OR EXISTS (
            SELECT 1
            FROM public.boarding_counseling_case_counselors assignment
            JOIN public.profiles recipient
              ON recipient.tenant_id = assignment.tenant_id AND recipient.user_id = assignment.counselor_user_id
            WHERE assignment.tenant_id = session.tenant_id
              AND assignment.session_id = session.id
              AND assignment.counselor_user_id = p_actor_user_id
              AND assignment.status = 'active'
              AND recipient.status = 'active' AND recipient.role = 'ustadz'
              AND COALESCE(recipient.module_permissions ->> 'boarding', 'false') = 'true'
              AND COALESCE(recipient.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
              AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
              AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
          )
        )
      )
    )
  ORDER BY session.session_on DESC, session.created_at DESC, session.id DESC;
END;
$$;

CREATE FUNCTION public.set_boarding_counseling_case_output_policy(
  p_tenant_id UUID,
  p_session_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_print_enabled BOOLEAN,
  p_export_enabled BOOLEAN,
  p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_author_user_id UUID;
  v_current JSONB;
  v_requested JSONB;
  v_existing public.boarding_counseling_events%ROWTYPE;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL
    OR p_client_request_id IS NULL OR p_print_enabled IS NULL OR p_export_enabled IS NULL
    OR lower(COALESCE(p_expected_role, '')) <> 'ustadz' THEN
    RAISE EXCEPTION 'Pilihan keluaran konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(profile.role)), profile.module_permissions
  INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role <> 'ustadz' THEN
    RAISE EXCEPTION 'Hanya konselor yang ditugaskan dapat mengubah pilihan keluaran kasus' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.action.manage-counseling-output', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin mengelola keluaran kasus konseling tidak aktif' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'boarding-counseling-output-policy:' || p_tenant_id::TEXT || ':' || p_session_id::TEXT, 0
  ));
  SELECT session.counselor_user_id, jsonb_build_object(
    'print', session.print_enabled, 'export', session.export_enabled
  )
  INTO v_author_user_id, v_current
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id AND session.id = p_session_id
  FOR UPDATE;
  IF NOT FOUND OR NOT (
    v_author_user_id = p_actor_user_id
    OR EXISTS (
      SELECT 1
      FROM public.boarding_counseling_case_counselors assignment
      JOIN public.profiles recipient
        ON recipient.tenant_id = assignment.tenant_id AND recipient.user_id = assignment.counselor_user_id
      WHERE assignment.tenant_id = p_tenant_id AND assignment.session_id = p_session_id
        AND assignment.counselor_user_id = p_actor_user_id AND assignment.status = 'active'
        AND recipient.status = 'active' AND recipient.role = 'ustadz'
        AND COALESCE(recipient.module_permissions ->> 'boarding', 'false') = 'true'
        AND COALESCE(recipient.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
        AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
        AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
    )
  ) THEN
    RAISE EXCEPTION 'Kasus tidak ditemukan untuk konselor yang ditugaskan' USING ERRCODE = '42501';
  END IF;
  v_requested := jsonb_build_object('print', p_print_enabled, 'export', p_export_enabled);
  SELECT event.* INTO v_existing
  FROM public.boarding_counseling_events event
  WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id
    AND event.event_type = 'case_output_policy_changed';
  IF FOUND THEN
    IF v_existing.session_id <> p_session_id OR v_existing.actor_user_id <> p_actor_user_id
      OR v_existing.event_metadata -> 'next' IS DISTINCT FROM v_requested THEN
      RAISE EXCEPTION 'Kunci permintaan pilihan keluaran telah digunakan untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true);
  END IF;
  IF v_current = v_requested THEN
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true);
  END IF;
  UPDATE public.boarding_counseling_sessions
  SET print_enabled = p_print_enabled, export_enabled = p_export_enabled
  WHERE tenant_id = p_tenant_id AND id = p_session_id;
  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata
  ) VALUES (
    p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, 'case_output_policy_changed',
    jsonb_build_object('previous', v_current, 'next', v_requested)
  );
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false);
END;
$$;

CREATE FUNCTION public.audit_boarding_counseling_output_request(
  p_tenant_id UUID,
  p_session_id UUID,
  p_actor_user_id UUID,
  p_expected_role TEXT,
  p_output_type TEXT,
  p_client_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_event_type TEXT;
  v_action_permission TEXT;
  v_allowed BOOLEAN;
  v_author_user_id UUID;
  v_existing public.boarding_counseling_events%ROWTYPE;
BEGIN
  IF p_tenant_id IS NULL OR p_session_id IS NULL OR p_actor_user_id IS NULL OR p_client_request_id IS NULL
    OR lower(COALESCE(p_expected_role, '')) NOT IN ('admin', 'super_admin', 'ustadz')
    OR p_output_type NOT IN ('print', 'export') THEN
    RAISE EXCEPTION 'Permintaan keluaran konseling tidak valid' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(profile.role)), profile.module_permissions
  INTO v_role, v_permissions
  FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';
  IF v_role IS NULL OR v_role <> lower(p_expected_role)
    OR v_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Akun tidak dapat meminta keluaran konseling' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(v_permissions ->> 'boarding', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.tab.counseling', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') <> 'true'
    OR COALESCE(v_permissions ->> 'boarding.field.counseling-notes', 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin rinci konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  v_event_type := CASE p_output_type WHEN 'print' THEN 'session_print_requested' ELSE 'session_export_requested' END;
  v_action_permission := CASE p_output_type
    WHEN 'print' THEN 'boarding.action.print-counseling'
    ELSE 'boarding.action.export-counseling'
  END;
  IF COALESCE(v_permissions ->> v_action_permission, 'false') <> 'true' THEN
    RAISE EXCEPTION 'Izin keluaran konseling tidak aktif untuk akun ini' USING ERRCODE = '42501';
  END IF;
  SELECT session.counselor_user_id,
    CASE WHEN p_output_type = 'print' THEN session.print_enabled ELSE session.export_enabled END
  INTO v_author_user_id, v_allowed
  FROM public.boarding_counseling_sessions session
  WHERE session.tenant_id = p_tenant_id AND session.id = p_session_id
    AND (
      v_role IN ('admin', 'super_admin')
      OR (
        v_role = 'ustadz'
        AND (
          session.counselor_user_id = p_actor_user_id
          OR EXISTS (
            SELECT 1
            FROM public.boarding_counseling_case_counselors assignment
            JOIN public.profiles recipient
              ON recipient.tenant_id = assignment.tenant_id AND recipient.user_id = assignment.counselor_user_id
            WHERE assignment.tenant_id = session.tenant_id
              AND assignment.session_id = session.id
              AND assignment.counselor_user_id = p_actor_user_id
              AND assignment.status = 'active'
              AND recipient.status = 'active' AND recipient.role = 'ustadz'
              AND COALESCE(recipient.module_permissions ->> 'boarding', 'false') = 'true'
              AND COALESCE(recipient.module_permissions ->> 'boarding.tab.counseling', 'false') = 'true'
              AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-student-identifiers', 'false') = 'true'
              AND COALESCE(recipient.module_permissions ->> 'boarding.field.counseling-notes', 'false') = 'true'
          )
        )
      )
    )
  FOR UPDATE OF session;
  IF NOT FOUND OR NOT v_allowed THEN
    RAISE EXCEPTION 'Keluaran ini tidak diaktifkan untuk kasus atau akses Anda telah dicabut' USING ERRCODE = '42501';
  END IF;
  SELECT event.* INTO v_existing
  FROM public.boarding_counseling_events event
  WHERE event.tenant_id = p_tenant_id AND event.client_request_id = p_client_request_id
    AND event.event_type IN ('session_print_requested', 'session_export_requested');
  IF FOUND THEN
    IF v_existing.session_id <> p_session_id OR v_existing.actor_user_id <> p_actor_user_id
      OR v_existing.event_type <> v_event_type THEN
      RAISE EXCEPTION 'Kunci permintaan keluaran telah digunakan untuk data berbeda' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyApplied', true);
  END IF;
  INSERT INTO public.boarding_counseling_events (
    tenant_id, session_id, actor_user_id, client_request_id, event_type, event_metadata
  ) VALUES (
    p_tenant_id, p_session_id, p_actor_user_id, p_client_request_id, v_event_type,
    jsonb_build_object('outputType', p_output_type)
  );
  RETURN jsonb_build_object('success', true, 'alreadyApplied', false);
END;
$$;

REVOKE ALL ON FUNCTION public.list_boarding_counseling_case_output_policy(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_boarding_counseling_case_output_policy(UUID, UUID, UUID, TEXT, BOOLEAN, BOOLEAN, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.audit_boarding_counseling_output_request(UUID, UUID, UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_boarding_counseling_case_output_policy(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_boarding_counseling_case_output_policy(UUID, UUID, UUID, TEXT, BOOLEAN, BOOLEAN, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.audit_boarding_counseling_output_request(UUID, UUID, UUID, TEXT, TEXT, UUID) TO service_role;

COMMIT;
