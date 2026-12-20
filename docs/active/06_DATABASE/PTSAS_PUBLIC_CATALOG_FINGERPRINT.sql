-- Read-only fingerprints of selected public catalog definitions.
-- Run against Production and the isolated restored snapshot with the same PostgreSQL version.
-- This excludes application rows, privileges, view definitions, Auth, Storage and other schemas.
BEGIN TRANSACTION READ ONLY;
SET LOCAL search_path TO public, extensions;
WITH objects AS (
  SELECT 'table' AS kind,c.relname::text AS identity,
    concat_ws('|',c.relkind,c.relrowsecurity,c.relforcerowsecurity,c.relpersistence) AS definition
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')
  UNION ALL
  SELECT 'column',c.relname||'.'||a.attname,
    concat_ws('|',format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,
      coalesce(pg_get_expr(d.adbin,d.adrelid),''))
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped
  UNION ALL
  SELECT 'constraint',c.relname||'.'||k.conname,pg_get_constraintdef(k.oid,true)
  FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public'
  UNION ALL
  SELECT 'index',c.relname,pg_get_indexdef(c.oid)
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('i','I')
  UNION ALL
  SELECT 'policy',c.relname||'.'||p.polname,
    concat_ws('|',p.polcmd,p.polpermissive,ARRAY(SELECT rolname FROM pg_roles WHERE oid=ANY(p.polroles) ORDER BY rolname)::text,
      coalesce(pg_get_expr(p.polqual,p.polrelid),''),coalesce(pg_get_expr(p.polwithcheck,p.polrelid),''))
  FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
  UNION ALL
  SELECT 'function',p.oid::regprocedure::text,pg_get_functiondef(p.oid)
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p')
  UNION ALL
  SELECT 'trigger',c.relname||'.'||t.tgname,pg_get_triggerdef(t.oid,true)
  FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND NOT t.tgisinternal
)
SELECT kind,count(*) AS count,md5(string_agg(md5(identity||':'||coalesce(definition,'')),'' ORDER BY identity)) AS fingerprint
FROM objects GROUP BY kind ORDER BY kind;
COMMIT;
