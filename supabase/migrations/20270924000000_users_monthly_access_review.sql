-- Tenant-scoped, metadata-only monthly access review snapshots.
-- A review stores a hash and account counts, never a copy of identity or permissions.
BEGIN;

CREATE TABLE public.user_access_monthly_review_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  reviewer_user_id UUID NOT NULL,
  reviewer_role TEXT NOT NULL CHECK (reviewer_role IN ('admin', 'super_admin')),
  review_month DATE NOT NULL CHECK (EXTRACT(DAY FROM review_month) = 1),
  profile_count INTEGER NOT NULL CHECK (profile_count >= 0),
  active_profile_count INTEGER NOT NULL CHECK (active_profile_count >= 0 AND active_profile_count <= profile_count),
  inactive_profile_count INTEGER NOT NULL CHECK (inactive_profile_count >= 0 AND inactive_profile_count <= profile_count),
  snapshot_sha256 TEXT NOT NULL CHECK (snapshot_sha256 ~ '^[0-9a-f]{64}$'),
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id, review_month, snapshot_sha256),
  FOREIGN KEY (tenant_id, reviewer_user_id)
    REFERENCES public.profiles (tenant_id, user_id) ON DELETE RESTRICT,
  CHECK (active_profile_count + inactive_profile_count = profile_count)
);

CREATE INDEX user_access_monthly_review_recent_idx
  ON public.user_access_monthly_review_events (tenant_id, review_month DESC, reviewed_at DESC);

ALTER TABLE public.user_access_monthly_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_access_monthly_review_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_access_monthly_review_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.user_access_monthly_review_events TO service_role;

CREATE FUNCTION public.reject_user_access_monthly_review_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'Monthly user access review events are append-only' USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER user_access_monthly_review_events_append_only
  BEFORE UPDATE OR DELETE ON public.user_access_monthly_review_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_user_access_monthly_review_mutation();
CREATE TRIGGER user_access_monthly_review_events_immutable_truncate
  BEFORE TRUNCATE ON public.user_access_monthly_review_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_user_access_monthly_review_mutation();

CREATE FUNCTION public.assert_user_access_review_actor(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_tenant_status TEXT;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_expected_role IS NULL THEN
    RAISE EXCEPTION 'User access review actor is invalid' USING ERRCODE = '42501';
  END IF;
  SELECT lower(btrim(profile.role::TEXT)), profile.module_permissions, tenant.status
    INTO v_role, v_permissions, v_tenant_status
  FROM public.profiles profile
  JOIN public.tenants tenant ON tenant.id = profile.tenant_id
  WHERE profile.tenant_id = p_tenant_id AND profile.user_id = p_actor_user_id AND profile.status = 'active';

  IF v_role IS NULL OR v_role <> lower(btrim(p_expected_role)) OR v_role NOT IN ('admin', 'super_admin')
    OR lower(COALESCE(v_tenant_status, '')) <> 'active'
    OR (v_role = 'admin' AND (
      (COALESCE(v_permissions, '{}'::JSONB) ? 'users'
        AND (v_permissions -> 'users') IS DISTINCT FROM 'true'::JSONB)
      OR (COALESCE(v_permissions, '{}'::JSONB) ? 'users.tab.directory'
        AND (v_permissions -> 'users.tab.directory') IS DISTINCT FROM 'true'::JSONB)
      OR (COALESCE(v_permissions, '{}'::JSONB) ? 'users.action.manage-access'
        AND (v_permissions -> 'users.action.manage-access') IS DISTINCT FROM 'true'::JSONB)
      OR (COALESCE(v_permissions, '{}'::JSONB) ? 'users.field.account-role'
        AND (v_permissions -> 'users.field.account-role') IS DISTINCT FROM 'true'::JSONB)
      OR (COALESCE(v_permissions, '{}'::JSONB) ? 'users.field.module-access'
        AND (v_permissions -> 'users.field.module-access') IS DISTINCT FROM 'true'::JSONB)
    )) THEN
    RAISE EXCEPTION 'User access review permission denied' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE FUNCTION public.get_user_access_monthly_review_state(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $$
DECLARE
  v_timezone TEXT;
  v_review_month DATE;
  v_profile_count INTEGER;
  v_active_count INTEGER;
  v_inactive_count INTEGER;
  v_snapshot_sha256 TEXT;
  v_history JSONB;
BEGIN
  PERFORM public.assert_user_access_review_actor(p_tenant_id, p_actor_user_id, p_expected_role);
  SELECT COALESCE(NULLIF(tenant.time_zone, ''), 'Asia/Jakarta') INTO v_timezone
  FROM public.tenants tenant WHERE tenant.id = p_tenant_id AND tenant.status = 'active';
  IF v_timezone IS NULL THEN RAISE EXCEPTION 'Active tenant not found' USING ERRCODE = '42501'; END IF;
  v_review_month := date_trunc('month', clock_timestamp() AT TIME ZONE v_timezone)::DATE;

  SELECT count(*)::INTEGER,
    count(*) FILTER (WHERE profile.status = 'active')::INTEGER,
    count(*) FILTER (WHERE profile.status <> 'active')::INTEGER,
    encode(extensions.digest(convert_to(COALESCE(string_agg(
      jsonb_build_object(
        'userId', profile.user_id,
        'role', profile.role::TEXT,
        'status', profile.status,
        'unitId', profile.unit_id,
        'organizationUnitId', profile.organization_unit_id,
        'permissions', profile.module_permissions
      )::TEXT,
      E'\n' ORDER BY profile.user_id::TEXT
    ), ''), 'UTF8'), 'sha256'), 'hex')
  INTO v_profile_count, v_active_count, v_inactive_count, v_snapshot_sha256
  FROM public.profiles profile WHERE profile.tenant_id = p_tenant_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', review.id,
    'reviewMonth', review.review_month,
    'reviewerUserId', review.reviewer_user_id,
    'reviewerRole', review.reviewer_role,
    'profileCount', review.profile_count,
    'activeProfileCount', review.active_profile_count,
    'inactiveProfileCount', review.inactive_profile_count,
    'snapshotSha256', review.snapshot_sha256,
    'reviewedAt', review.reviewed_at
  ) ORDER BY review.review_month DESC, review.reviewed_at DESC, review.id DESC), '[]'::JSONB)
  INTO v_history
  FROM (
    SELECT * FROM public.user_access_monthly_review_events review
    WHERE review.tenant_id = p_tenant_id
    ORDER BY review.review_month DESC, review.reviewed_at DESC, review.id DESC
    LIMIT 12
  ) review;

  RETURN jsonb_build_object(
    'reviewMonth', v_review_month,
    'profileCount', v_profile_count,
    'activeProfileCount', v_active_count,
    'inactiveProfileCount', v_inactive_count,
    'snapshotSha256', v_snapshot_sha256,
    'history', v_history
  );
END;
$$;

CREATE FUNCTION public.record_user_access_monthly_review(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT, p_expected_snapshot_sha256 TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_state JSONB;
  v_review_month DATE;
  v_snapshot_sha256 TEXT;
  v_review public.user_access_monthly_review_events%ROWTYPE;
  v_inserted BOOLEAN := FALSE;
BEGIN
  IF p_expected_snapshot_sha256 IS NULL OR p_expected_snapshot_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Expected access snapshot is invalid' USING ERRCODE = '22023';
  END IF;
  PERFORM public.assert_user_access_review_actor(p_tenant_id, p_actor_user_id, p_expected_role);

  -- Serialize this attestation against profile updates and additions so the
  -- fingerprint recorded below reflects one stable tenant access snapshot.
  PERFORM tenant.id FROM public.tenants tenant
  WHERE tenant.id = p_tenant_id AND tenant.status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active tenant not found' USING ERRCODE = '42501'; END IF;
  PERFORM profile.user_id FROM public.profiles profile
  WHERE profile.tenant_id = p_tenant_id
  ORDER BY profile.user_id
  FOR SHARE;

  v_state := public.get_user_access_monthly_review_state(p_tenant_id, p_actor_user_id, p_expected_role);
  v_review_month := (v_state ->> 'reviewMonth')::DATE;
  v_snapshot_sha256 := v_state ->> 'snapshotSha256';
  IF v_snapshot_sha256 IS DISTINCT FROM p_expected_snapshot_sha256 THEN
    RAISE EXCEPTION 'Access changed since review preview; refresh before confirming' USING ERRCODE = '40001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    'user-access-review:' || p_tenant_id::TEXT || ':' || v_review_month::TEXT || ':' || v_snapshot_sha256, 0
  ));
  INSERT INTO public.user_access_monthly_review_events (
    tenant_id, reviewer_user_id, reviewer_role, review_month,
    profile_count, active_profile_count, inactive_profile_count, snapshot_sha256
  ) VALUES (
    p_tenant_id, p_actor_user_id, lower(btrim(p_expected_role)), v_review_month,
    (v_state ->> 'profileCount')::INTEGER,
    (v_state ->> 'activeProfileCount')::INTEGER,
    (v_state ->> 'inactiveProfileCount')::INTEGER,
    v_snapshot_sha256
  ) ON CONFLICT (tenant_id, review_month, snapshot_sha256) DO NOTHING
  RETURNING * INTO v_review;
  v_inserted := FOUND;
  IF NOT v_inserted THEN
    SELECT review.* INTO v_review FROM public.user_access_monthly_review_events review
    WHERE review.tenant_id = p_tenant_id AND review.review_month = v_review_month
      AND review.snapshot_sha256 = v_snapshot_sha256;
  END IF;
  RETURN jsonb_build_object(
    'success', TRUE,
    'alreadyApplied', NOT v_inserted,
    'review', jsonb_build_object(
      'id', v_review.id,
      'reviewMonth', v_review.review_month,
      'reviewerUserId', v_review.reviewer_user_id,
      'reviewerRole', v_review.reviewer_role,
      'profileCount', v_review.profile_count,
      'activeProfileCount', v_review.active_profile_count,
      'inactiveProfileCount', v_review.inactive_profile_count,
      'snapshotSha256', v_review.snapshot_sha256,
      'reviewedAt', v_review.reviewed_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reject_user_access_monthly_review_mutation() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.assert_user_access_review_actor(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_user_access_monthly_review_state(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.record_user_access_monthly_review(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_user_access_monthly_review_state(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_user_access_monthly_review(UUID, UUID, TEXT, TEXT) TO service_role;

COMMENT ON TABLE public.user_access_monthly_review_events IS
  'Append-only tenant-scoped monthly access review attestations. Stores a SHA-256 of account role/status/unit/permission state and counts only, without names, emails, or permission payloads.';
COMMENT ON FUNCTION public.get_user_access_monthly_review_state(UUID, UUID, TEXT) IS
  'Returns a tenant-scoped current account-access snapshot fingerprint and the latest twelve monthly review attestations for an authorized Admin/SuperAdmin.';
COMMENT ON FUNCTION public.record_user_access_monthly_review(UUID, UUID, TEXT, TEXT) IS
  'Atomically records an authorized Admin/SuperAdmin attestation only if the tenant access snapshot still matches the reviewed fingerprint.';

COMMIT;

