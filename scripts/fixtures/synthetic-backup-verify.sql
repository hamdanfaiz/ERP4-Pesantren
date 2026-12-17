-- Compare only synthetic fixture relationships and catalog metadata.
\if :{?erp4_synthetic_guard}
\else
  \echo 'Synthetic CI guard required.'
  \set ON_ERROR_STOP on
  SELECT 1 / 0;
\endif
DO $$
BEGIN
  IF (SELECT count(*) FROM public.tenant_reference_items r
      JOIN public.organization_units o ON (o.tenant_id, o.id) = (r.tenant_id, r.organization_unit_id)
      JOIN public.profiles p ON (p.tenant_id, p.user_id) = (r.tenant_id, r.created_by_user_id)
      JOIN auth.users u ON u.id = p.user_id
      JOIN public.tenants t ON t.id = r.tenant_id
      WHERE r.id IN ('40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002')
        AND r.domain = 'finance_fee_type' AND p.role = 'admin' AND t.status = 'active') <> 2 THEN
    RAISE EXCEPTION 'Synthetic tenant relationships were not restored.';
  END IF;
END $$;
SELECT jsonb_build_object(
  'fixture', (SELECT jsonb_agg(jsonb_build_array(t.id, t.slug, t.status, p.user_id, p.role, u.id, o.id, o.code, r.id, r.domain, r.code) ORDER BY t.id)
    FROM public.tenant_reference_items r
    JOIN public.organization_units o ON (o.tenant_id, o.id) = (r.tenant_id, r.organization_unit_id)
    JOIN public.profiles p ON (p.tenant_id, p.user_id) = (r.tenant_id, r.created_by_user_id)
    JOIN auth.users u ON u.id = p.user_id
    JOIN public.tenants t ON t.id = r.tenant_id
    WHERE r.id IN ('40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002')),
  'ledger', (SELECT md5(string_agg(version, ',' ORDER BY version)) FROM supabase_migrations.schema_migrations),
  'rls', (SELECT md5(string_agg(c.relname || ':' || c.relrowsecurity::text || ':' || c.relforcerowsecurity::text, ',' ORDER BY c.relname))
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','p')),
  'owners', (SELECT md5(string_agg(c.relname || ':' || pg_get_userbyid(c.relowner), ',' ORDER BY c.relname))
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','p')),
  'grants', (SELECT md5(string_agg(c.relname || ':' || a.grantor::text || ':' || a.grantee::text || ':' || a.privilege_type || ':' || a.is_grantable::text, ',' ORDER BY c.relname, a.grantor, a.grantee, a.privilege_type))
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r',c.relowner))) a WHERE n.nspname = 'public' AND c.relkind IN ('r','p')),
  'application_default_acls', (SELECT md5(string_agg(n.nspname || ':' || d.defaclobjtype::text || ':' || d.defaclacl::text, ',' ORDER BY n.nspname, d.defaclobjtype))
    FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace
    WHERE n.nspname IN ('public','private') AND d.defaclrole = 'postgres'::regrole),
  'functions', (SELECT md5(string_agg(n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
      pg_get_userbyid(p.proowner) || ':' || pg_get_functiondef(p.oid), ',' ORDER BY n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)))
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public','private') AND p.prokind = 'f'),
  'function_grants', (SELECT md5(string_agg(n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
      a.grantor::text || ':' || a.grantee::text || ':' || a.privilege_type || ':' || a.is_grantable::text, ','
      ORDER BY n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), a.grantor, a.grantee, a.privilege_type))
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a
    WHERE n.nspname IN ('public','private') AND p.prokind = 'f'),
  'policies', (SELECT md5(string_agg(schemaname || ':' || tablename || ':' || policyname || ':' || permissive || ':' || roles::text || ':' || cmd || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), ',' ORDER BY schemaname, tablename, policyname))
    FROM pg_policies WHERE schemaname = 'public')
)::text;
