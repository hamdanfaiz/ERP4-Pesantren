-- Counseling is a first-class module alongside Boarding and Academic.
-- Keep the database role ceiling aligned with the application module map.
BEGIN;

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
        'dashboard', 'master-data', 'users', 'settings', 'ppdb', 'tahfidz', 'boarding', 'counseling',
        'finance', 'communication', 'academic', 'healthcare', 'cooperative', 'hris',
        'document', 'library', 'donation', 'laundry', 'enterprise', 'erp', 'ga', 'alumni',
        'crm', 'lms', 'intelligence', 'marketplace', 'cbt'
      ]::TEXT[];
    WHEN 'admin' THEN
      v_role_modules := ARRAY[
        'dashboard', 'master-data', 'users', 'ppdb', 'tahfidz', 'boarding', 'counseling', 'finance',
        'communication', 'academic', 'healthcare', 'cooperative', 'hris', 'document',
        'library', 'donation', 'laundry', 'enterprise', 'erp', 'ga', 'alumni', 'crm',
        'lms', 'intelligence', 'marketplace', 'cbt'
      ]::TEXT[];
    WHEN 'ustadz' THEN
      v_role_modules := ARRAY[
        'dashboard', 'academic', 'tahfidz', 'boarding', 'counseling', 'finance', 'lms', 'communication', 'library'
      ]::TEXT[];
    WHEN 'pegawai' THEN
      -- Preserve the existing explicit-only operational module grants.
      -- Pegawai still receives no default access; each listed module must be
      -- explicitly set to true in module_permissions below.
      v_role_modules := ARRAY['hris', 'cooperative', 'laundry', 'donation', 'communication']::TEXT[];
    WHEN 'santri' THEN
      v_role_modules := ARRAY[
        'dashboard', 'academic', 'tahfidz', 'boarding', 'counseling', 'lms', 'cbt', 'library'
      ]::TEXT[];
    WHEN 'wali_santri' THEN
      v_role_modules := ARRAY[
        'dashboard', 'academic', 'tahfidz', 'boarding', 'counseling', 'finance', 'communication'
      ]::TEXT[];
    ELSE
      RETURN FALSE;
  END CASE;

  -- Role permissions are a hard upper bound. A stale or manually edited
  -- module_permissions entry cannot add a module to another role.
  IF NOT (p_module = ANY(v_role_modules)) THEN
    RETURN FALSE;
  END IF;

  -- SuperAdmin is platform-wide and cannot be reduced by tenant-level flags,
  -- but is still limited to known modules above.
  IF v_role = 'super_admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role = 'pegawai' THEN
    RETURN v_permissions ? p_module
      AND jsonb_typeof(v_permissions -> p_module) = 'boolean'
      AND (v_permissions ->> p_module) = 'true';
  END IF;

  -- Inside the role boundary, a per-user explicit deny is honored. Malformed
  -- values fail closed. Missing keys inherit the role's default access.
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
  'Internal RLS helper. Enforces role module ceiling first, then optional per-user deny. Counseling is a separate module. Unknown roles and malformed permissions fail closed.';

COMMIT;
