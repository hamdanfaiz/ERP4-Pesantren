-- Catalog metadata only. No application rows are read.
WITH objects(kind, object_key, definition) AS (
  SELECT 'relation', format('%I.%I', n.nspname, c.relname),
    jsonb_build_array(c.relkind, c.relrowsecurity, c.relforcerowsecurity)::text
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S')
  UNION ALL
  SELECT 'column', format('%I.%I.%I', n.nspname, c.relname, a.attname),
    jsonb_build_array(format_type(a.atttypid,a.atttypmod), a.attnotnull,
      a.attidentity, a.attgenerated, pg_get_expr(d.adbin,d.adrelid))::text
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m')
    AND a.attnum > 0 AND NOT a.attisdropped
  UNION ALL
  SELECT 'column_position', format('%I.%I.%I', n.nspname, c.relname, a.attname), a.attnum::text
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') AND a.attnum>0 AND NOT a.attisdropped
  UNION ALL
  SELECT 'constraint', format('%I.%I.%I', n.nspname, c.relname, con.conname),
    pg_get_constraintdef(con.oid, true)
  FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'
  UNION ALL
  SELECT 'index', format('%I.%I', n.nspname, c.relname), pg_get_indexdef(c.oid)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'i'
  UNION ALL
  SELECT 'function', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
    pg_get_functiondef(p.oid)
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
  UNION ALL
  SELECT 'function_body', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
    p.prosrc
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
  UNION ALL
  SELECT 'function_properties', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
    jsonb_build_array(p.proconfig, p.prosecdef, p.proleakproof, p.proisstrict,
      p.proretset, p.provolatile, p.proparallel, p.prokind, p.procost, p.prorows, l.lanname)::text
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_language l ON l.oid = p.prolang
  WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
  UNION ALL
  SELECT 'function_acl', format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
    jsonb_build_array(pg_get_userbyid(p.proowner), COALESCE((SELECT string_agg(format('%s:%s:%s', CASE WHEN a.grantee=0 THEN 'PUBLIC'
      ELSE pg_get_userbyid(a.grantee) END, a.privilege_type, a.is_grantable), ',' ORDER BY
      CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END, a.privilege_type, a.is_grantable)
      FROM aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a), ''))::text
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind IN ('f','p')
  UNION ALL
  SELECT 'relation_acl', format('%I.%I', n.nspname, c.relname),
    jsonb_build_array(pg_get_userbyid(c.relowner), COALESCE((SELECT
      string_agg(format('%s:%s:%s', CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
        a.privilege_type, a.is_grantable), ',' ORDER BY
        CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END, a.privilege_type, a.is_grantable)
      FROM aclexplode(COALESCE(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 'S'::"char" ELSE 'r'::"char" END,c.relowner))) a), ''))::text
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')
  UNION ALL
  SELECT 'policy', format('%I.%I.%I', schemaname, tablename, policyname),
    jsonb_build_array(permissive, roles, cmd, qual, with_check)::text
  FROM pg_policies WHERE schemaname = 'public'
  UNION ALL
  SELECT 'trigger', format('%I.%I.%I', n.nspname, c.relname, t.tgname), pg_get_triggerdef(t.oid, true)
  FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname = 'public' AND NOT t.tgisinternal
  UNION ALL
  SELECT 'view', format('%I.%I', n.nspname, c.relname), pg_get_viewdef(c.oid, true)
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('v','m')
  UNION ALL
  SELECT 'enum', format('%I.%I', n.nspname, t.typname), string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
  FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid
  WHERE n.nspname='public' GROUP BY n.nspname,t.typname
)
SELECT jsonb_build_object('kind',kind,'key',object_key,'hash',md5(definition))::text
FROM objects ORDER BY kind, object_key;
