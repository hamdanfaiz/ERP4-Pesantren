-- Add a default-deny operational staff role with per-account module grants.
-- Detailed tab/action/field permissions remain enforced by the authenticated API.
BEGIN;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_role_check;
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_role_check
  CHECK (role IN ('SuperAdmin', 'Admin', 'Ustadz', 'Pegawai', 'Santri', 'Walisantri'));

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('super_admin', 'admin', 'ustadz', 'pegawai', 'santri', 'wali_santri'));

CREATE OR REPLACE FUNCTION public.sync_user_profile_to_tenant_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_tenant_id UUID;
  v_role TEXT;
  v_status TEXT;
BEGIN
  SELECT id INTO v_tenant_id
  FROM public.tenants
  WHERE legacy_tenant_key = NEW.tenant_id OR id::TEXT = NEW.tenant_id
  ORDER BY CASE WHEN legacy_tenant_key = NEW.tenant_id THEN 0 ELSE 1 END
  LIMIT 1;
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Tenant key is not provisioned in public.tenants' USING ERRCODE = '23503';
  END IF;

  v_role := CASE NEW.role
    WHEN 'SuperAdmin' THEN 'super_admin'
    WHEN 'Admin' THEN 'admin'
    WHEN 'Ustadz' THEN 'ustadz'
    WHEN 'Pegawai' THEN 'pegawai'
    WHEN 'Santri' THEN 'santri'
    WHEN 'Walisantri' THEN 'wali_santri'
    ELSE NULL
  END;
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Profile role is not supported' USING ERRCODE = '23514';
  END IF;
  v_status := CASE WHEN NEW.status = 'active' THEN 'active' ELSE 'suspended' END;

  IF TG_OP = 'UPDATE' AND OLD.tenant_id IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'A profile cannot be moved between tenants by updating user_profiles' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.profiles (
    user_id, tenant_id, email, display_name, username, role, status,
    must_change_password, unit_id, module_permissions,
    linked_santri_id, linked_santri_name, linked_santri_nis,
    linked_santri_class, linked_santri_room,
    created_by_uid, updated_by_uid, created_at, updated_at
  ) VALUES (
    NEW.id, v_tenant_id, lower(NEW.email), NEW.name, NEW.username, v_role, v_status,
    NEW.must_change_password, NEW.unit_id, NEW.module_permissions,
    NEW.linked_santri_id, NEW.linked_santri_name, NEW.linked_santri_nis,
    NEW.linked_santri_class, NEW.linked_santri_room,
    NEW.created_by_uid, NEW.updated_by_uid, NEW.created_at, NEW.updated_at
  )
  ON CONFLICT (user_id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = EXCLUDED.display_name,
    username = EXCLUDED.username,
    role = EXCLUDED.role,
    status = EXCLUDED.status,
    must_change_password = EXCLUDED.must_change_password,
    unit_id = EXCLUDED.unit_id,
    module_permissions = EXCLUDED.module_permissions,
    linked_santri_id = EXCLUDED.linked_santri_id,
    linked_santri_name = EXCLUDED.linked_santri_name,
    linked_santri_nis = EXCLUDED.linked_santri_nis,
    linked_santri_class = EXCLUDED.linked_santri_class,
    linked_santri_room = EXCLUDED.linked_santri_room,
    updated_by_uid = EXCLUDED.updated_by_uid,
    updated_at = EXCLUDED.updated_at;

  RETURN NEW;
END;
$$;

-- RLS role ceiling: Pegawai has no default modules and can receive only
-- explicit HRIS, cooperative, laundry, or donation module grants.
CREATE OR REPLACE FUNCTION private.has_module_access(p_module TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
  v_role_modules TEXT[];
BEGIN
  IF p_module IS NULL OR btrim(p_module) = '' THEN
    RETURN FALSE;
  END IF;

  SELECT lower(btrim(p.role::TEXT)), p.module_permissions
    INTO v_role, v_permissions
  FROM public.profiles AS p
  JOIN public.tenants AS t ON t.id = p.tenant_id
  WHERE p.user_id = auth.uid()
    AND p.status = 'active'
    AND t.status = 'active';

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  CASE v_role
    WHEN 'super_admin' THEN
      v_role_modules := ARRAY[
        'dashboard', 'master-data', 'users', 'settings', 'ppdb', 'tahfidz', 'boarding',
        'finance', 'communication', 'academic', 'healthcare', 'cooperative', 'hris',
        'document', 'library', 'donation', 'laundry', 'enterprise', 'erp', 'ga', 'alumni',
        'crm', 'lms', 'intelligence', 'marketplace', 'cbt'
      ]::TEXT[];
    WHEN 'admin' THEN
      v_role_modules := ARRAY[
        'dashboard', 'master-data', 'users', 'ppdb', 'tahfidz', 'boarding', 'finance',
        'communication', 'academic', 'healthcare', 'cooperative', 'hris', 'document',
        'library', 'donation', 'laundry', 'enterprise', 'erp', 'ga', 'alumni', 'crm',
        'lms', 'intelligence', 'marketplace', 'cbt'
      ]::TEXT[];
    WHEN 'ustadz' THEN
      v_role_modules := ARRAY[
        'dashboard', 'academic', 'tahfidz', 'boarding', 'finance', 'lms', 'communication', 'library'
      ]::TEXT[];
    WHEN 'pegawai' THEN
      v_role_modules := ARRAY['hris', 'cooperative', 'laundry', 'donation']::TEXT[];
    WHEN 'santri' THEN
      v_role_modules := ARRAY[
        'dashboard', 'academic', 'tahfidz', 'boarding', 'lms', 'cbt', 'library'
      ]::TEXT[];
    WHEN 'wali_santri' THEN
      v_role_modules := ARRAY[
        'dashboard', 'academic', 'tahfidz', 'boarding', 'finance', 'communication'
      ]::TEXT[];
    ELSE
      RETURN FALSE;
  END CASE;

  IF NOT (p_module = ANY(v_role_modules)) THEN
    RETURN FALSE;
  END IF;

  IF v_role = 'super_admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role = 'pegawai' THEN
    RETURN v_permissions ? p_module
      AND jsonb_typeof(v_permissions -> p_module) = 'boolean'
      AND (v_permissions ->> p_module) = 'true';
  END IF;

  IF v_permissions ? p_module THEN
    RETURN jsonb_typeof(v_permissions -> p_module) = 'boolean'
      AND (v_permissions ->> p_module) = 'true';
  END IF;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION private.has_module_access(TEXT) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.has_module_access(TEXT) TO authenticated;
COMMENT ON FUNCTION private.has_module_access(TEXT) IS
  'Internal RLS helper. Enforces role module ceiling, explicit-only operational module grants for Pegawai, and optional per-user deny.';

CREATE OR REPLACE FUNCTION public.hris_assert_admin(p_tenant_id UUID, p_actor_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Tenant tidak aktif' USING ERRCODE = '42501';
  END IF;
  SELECT role::TEXT, module_permissions INTO v_role, v_permissions
  FROM public.profiles
  WHERE tenant_id = p_tenant_id AND user_id = p_actor_user_id AND status = 'active'
  FOR SHARE;
  IF NOT FOUND OR v_role NOT IN ('admin', 'super_admin', 'pegawai') THEN
    RAISE EXCEPTION 'Admin tenant dengan izin HRIS diperlukan' USING ERRCODE = '42501';
  END IF;
  IF v_role = 'pegawai' AND CASE
    WHEN v_permissions ? 'hris' THEN
      CASE WHEN jsonb_typeof(v_permissions -> 'hris') = 'boolean'
        THEN (v_permissions ->> 'hris')::BOOLEAN ELSE false END
    ELSE false
  END IS NOT TRUE THEN
    RAISE EXCEPTION 'Izin SDM tenant diperlukan' USING ERRCODE = '42501';
  END IF;
  IF v_role = 'admin' AND CASE
    WHEN v_permissions ? 'hris' THEN
      CASE WHEN jsonb_typeof(v_permissions -> 'hris') = 'boolean'
        THEN (v_permissions ->> 'hris')::BOOLEAN ELSE false END
    ELSE true
  END IS NOT TRUE THEN
    RAISE EXCEPTION 'Admin tenant dengan izin HRIS diperlukan' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_cooperative_actor(p_tenant_id UUID,p_actor_user_id UUID,p_require_finance BOOLEAN DEFAULT false)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL THEN RAISE EXCEPTION 'Actor and tenant are required' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.tenants WHERE id=p_tenant_id AND status='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE='42501'; END IF;
  SELECT role,module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' FOR SHARE;
  IF NOT FOUND OR v_role NOT IN ('admin','super_admin','pegawai') THEN RAISE EXCEPTION 'Cooperative access required' USING ERRCODE='42501'; END IF;
  IF v_role='pegawai' AND NOT (
    v_permissions ? 'cooperative'
    AND jsonb_typeof(v_permissions -> 'cooperative')='boolean'
    AND (v_permissions ->> 'cooperative')='true'
  ) THEN
    RAISE EXCEPTION 'Cooperative module access required' USING ERRCODE='42501';
  END IF;
  IF v_role='admin' AND v_permissions ? 'cooperative' AND COALESCE(v_permissions->>'cooperative','false') <> 'true' THEN
    RAISE EXCEPTION 'Cooperative module access required' USING ERRCODE='42501';
  END IF;
  IF p_require_finance AND v_role <> 'super_admin' AND (
    v_role='pegawai'
    OR (v_permissions ? 'finance' AND COALESCE(v_permissions->>'finance','false') <> 'true')
  ) THEN
    RAISE EXCEPTION 'Finance module access required for wallet top-up' USING ERRCODE='42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.assert_tenant_laundry_admin(p_tenant_id UUID,p_actor_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL THEN RAISE EXCEPTION 'Tenant and actor required' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.tenants WHERE id=p_tenant_id AND status='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE='42501'; END IF;
  SELECT role,module_permissions INTO v_role,v_permissions FROM public.profiles
    WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active' AND role IN ('admin','super_admin','pegawai') FOR SHARE;
  IF NOT FOUND OR (
    v_role = 'pegawai'
    AND (
      NOT COALESCE(v_permissions ? 'laundry', FALSE)
      OR jsonb_typeof(v_permissions -> 'laundry') IS DISTINCT FROM 'boolean'
      OR v_permissions ->> 'laundry' IS DISTINCT FROM 'true'
    )
  ) OR (
    v_role <> 'pegawai'
    AND COALESCE(v_permissions ->> 'laundry', 'true') <> 'true'
  ) THEN
    RAISE EXCEPTION 'Laundry module access required' USING ERRCODE='42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.assert_donation_admin(p_tenant_id UUID,p_actor_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL THEN RAISE EXCEPTION 'Tenant and actor required' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.tenants WHERE id=p_tenant_id AND status='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE='42501'; END IF;
  SELECT p.role,p.module_permissions INTO v_role,v_permissions FROM public.profiles p
    WHERE p.tenant_id=p_tenant_id AND p.user_id=p_actor_user_id AND p.status='active' FOR SHARE;
  IF NOT FOUND OR v_role NOT IN ('admin','super_admin','pegawai') THEN
    RAISE EXCEPTION 'Donation access required' USING ERRCODE='42501';
  END IF;
  IF v_role='pegawai' AND NOT (
    v_permissions ? 'donation'
    AND jsonb_typeof(v_permissions -> 'donation')='boolean'
    AND (v_permissions ->> 'donation')='true'
  ) THEN
    RAISE EXCEPTION 'Donation module access required' USING ERRCODE='42501';
  END IF;
  IF v_role='admin' AND v_permissions ? 'donation' AND COALESCE(v_permissions->>'donation','false') <> 'true' THEN
    RAISE EXCEPTION 'Donation module access required' USING ERRCODE='42501';
  END IF;
END $$;

COMMIT;
