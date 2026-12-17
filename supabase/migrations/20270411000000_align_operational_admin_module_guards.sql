-- Align service-role module guards with the canonical role baseline helper.
-- In particular, an explicit JSON null or non-boolean override must fail
-- closed, while SuperAdmin retains its platform-wide baseline.

BEGIN;

CREATE OR REPLACE FUNCTION public.assert_tenant_laundry_admin(p_tenant_id UUID,p_actor_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Tenant and actor required' USING ERRCODE='22023';
  END IF;

  PERFORM 1 FROM public.tenants WHERE id=p_tenant_id AND status='active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE='42501';
  END IF;

  SELECT role,module_permissions INTO v_role,v_permissions
  FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active'
    AND role IN ('admin','super_admin','pegawai')
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Laundry module access required' USING ERRCODE='42501';
  END IF;

  -- This matches private.has_module_access(): SuperAdmin is unrestricted by
  -- per-module overrides; Admin inherits the role baseline unless explicitly
  -- denied; Pegawai requires an explicit boolean grant.
  IF v_role='super_admin' THEN
    RETURN;
  ELSIF v_role='pegawai' THEN
    IF NOT COALESCE(v_permissions ? 'laundry',FALSE)
      OR jsonb_typeof(v_permissions->'laundry') IS DISTINCT FROM 'boolean'
      OR v_permissions->>'laundry' IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Laundry module access required' USING ERRCODE='42501';
    END IF;
  ELSIF COALESCE(v_permissions ? 'laundry',FALSE)
    AND (jsonb_typeof(v_permissions->'laundry') IS DISTINCT FROM 'boolean'
      OR v_permissions->>'laundry' IS DISTINCT FROM 'true') THEN
    RAISE EXCEPTION 'Laundry module access required' USING ERRCODE='42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.assert_facility_booking_admin(p_tenant_id UUID,p_actor_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE v_role TEXT; v_permissions JSONB;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Tenant and actor required' USING ERRCODE='22023';
  END IF;

  PERFORM 1 FROM public.tenants WHERE id=p_tenant_id AND status='active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant unavailable' USING ERRCODE='42501';
  END IF;

  SELECT role,module_permissions INTO v_role,v_permissions
  FROM public.profiles
  WHERE tenant_id=p_tenant_id AND user_id=p_actor_user_id AND status='active'
    AND role IN ('admin','super_admin')
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Facility booking permission required' USING ERRCODE='42501';
  END IF;

  -- Facility booking is owned by General Affairs or Boarding. For Admin, an
  -- operation is allowed while at least one owning module remains available.
  -- Malformed explicit values are denials; a missing key inherits the role.
  -- SuperAdmin bypasses tenant module overrides like the canonical helper.
  IF v_role <> 'super_admin'
    AND COALESCE(v_permissions ? 'ga',FALSE)
    AND (jsonb_typeof(v_permissions->'ga') IS DISTINCT FROM 'boolean'
      OR v_permissions->>'ga' IS DISTINCT FROM 'true')
    AND COALESCE(v_permissions ? 'boarding',FALSE)
    AND (jsonb_typeof(v_permissions->'boarding') IS DISTINCT FROM 'boolean'
      OR v_permissions->>'boarding' IS DISTINCT FROM 'true') THEN
    RAISE EXCEPTION 'Facility booking permission required' USING ERRCODE='42501';
  END IF;
END $$;

COMMIT;
