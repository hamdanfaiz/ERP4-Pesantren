-- Read-only catalog fingerprints for schema rehearsal comparison.
-- Includes physical column positions and enum order. Function line endings are normalized.
-- Run with search_path = pg_catalog, public, extensions in a read-only transaction.
with
rels as (
  select c.*, n.nspname
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private')
    and c.relkind in ('r', 'p', 'v', 'm', 'S')
    and not exists (
      select 1 from pg_depend d
      where d.classid = 'pg_class'::regclass and d.objid = c.oid
        and d.deptype = 'e'
    )
),
funcs as (
  select p.*, n.nspname
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')
    and not exists (
      select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid
        and d.deptype = 'e'
    )
),
objects as (
  select 'schema'::text as kind, n.nspname::text as object_name,
    md5(jsonb_build_array(pg_get_userbyid(n.nspowner),
      has_schema_privilege('anon', n.oid, 'USAGE'),
      has_schema_privilege('authenticated', n.oid, 'USAGE'),
      has_schema_privilege('service_role', n.oid, 'USAGE'))::text) as fingerprint
  from pg_namespace n where n.nspname in ('public', 'private')
  union all
  select 'relation', format('%I.%I', r.nspname, r.relname),
    md5(jsonb_build_array(r.relkind::text, pg_get_userbyid(r.relowner),
      r.relrowsecurity, r.relforcerowsecurity, r.reloptions)::text)
  from rels r
  union all
  select 'column', format('%I.%I.%I', r.nspname, r.relname, a.attname),
    md5(jsonb_build_array(format_type(a.atttypid, a.atttypmod), a.attnotnull,
      a.attidentity::text, a.attgenerated::text,
      case when d.oid is not null then pg_get_expr(d.adbin, d.adrelid) end,
      case when a.attcollation <> 0 then a.attcollation::regcollation::text end)::text)
  from rels r join pg_attribute a on a.attrelid = r.oid
  left join pg_attrdef d on d.adrelid = r.oid and d.adnum = a.attnum
  where r.relkind in ('r', 'p', 'v', 'm') and a.attnum > 0 and not a.attisdropped
  union all
  select 'column_position', format('%I.%I.%I', r.nspname, r.relname, a.attname),
    md5(a.attnum::text)
  from rels r join pg_attribute a on a.attrelid = r.oid
  where r.relkind in ('r', 'p', 'v', 'm') and a.attnum > 0 and not a.attisdropped
  union all
  select 'enum', format('%I.%I', n.nspname, t.typname),
    md5(jsonb_agg(e.enumlabel order by e.enumsortorder)::text)
  from pg_type t join pg_namespace n on n.oid = t.typnamespace
  join pg_enum e on e.enumtypid = t.oid
  where n.nspname in ('public', 'private')
    and not exists (select 1 from pg_depend d where d.classid = 'pg_type'::regclass
      and d.objid = t.oid and d.deptype = 'e')
  group by n.nspname, t.typname
  union all
  select 'constraint', format('%I.%I.%I', r.nspname, r.relname, c.conname),
    md5(jsonb_build_array(pg_get_constraintdef(c.oid, true), c.convalidated,
      c.condeferrable, c.condeferred)::text)
  from rels r join pg_constraint c on c.conrelid = r.oid
  union all
  select 'index', format('%I.%I', r.nspname, i.relname),
    md5(jsonb_build_array(pg_get_indexdef(i.oid), x.indisvalid, x.indisready)::text)
  from rels r join pg_index x on x.indrelid = r.oid join pg_class i on i.oid = x.indexrelid
  union all
  select 'policy', format('%I.%I.%I', p.schemaname, p.tablename, p.policyname),
    md5(jsonb_build_array(p.permissive, p.roles, p.cmd, p.qual, p.with_check)::text)
  from pg_policies p where p.schemaname in ('public', 'private')
  union all
  select 'trigger', format('%I.%I.%I', r.nspname, r.relname, t.tgname),
    md5(jsonb_build_array(pg_get_triggerdef(t.oid, true), t.tgenabled::text)::text)
  from rels r join pg_trigger t on t.tgrelid = r.oid where not t.tgisinternal
  union all
  select 'function', format('%I.%I(%s)', f.nspname, f.proname, oidvectortypes(f.proargtypes)),
    md5(jsonb_build_array(replace(pg_get_functiondef(f.oid), chr(13) || chr(10), chr(10)), pg_get_userbyid(f.proowner),
      has_function_privilege('anon', f.oid, 'EXECUTE'),
      has_function_privilege('authenticated', f.oid, 'EXECUTE'),
      has_function_privilege('service_role', f.oid, 'EXECUTE'))::text)
  from funcs f
  union all
  select 'view', format('%I.%I', r.nspname, r.relname),
    md5(pg_get_viewdef(r.oid, true))
  from rels r where r.relkind in ('v', 'm')
  union all
  select 'sequence', format('%I.%I', r.nspname, r.relname),
    md5(jsonb_build_array(s.seqtypid::regtype::text, s.seqstart, s.seqincrement,
      s.seqmax, s.seqmin, s.seqcache, s.seqcycle)::text)
  from rels r join pg_sequence s on s.seqrelid = r.oid
  union all
  select 'relation_privileges', format('%I.%I', r.nspname, r.relname),
    md5(jsonb_build_array(
      array(select v from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) v
        where has_table_privilege('anon', r.oid, v) order by v),
      array(select v from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) v
        where has_table_privilege('authenticated', r.oid, v) order by v),
      array(select v from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) v
        where has_table_privilege('service_role', r.oid, v) order by v))::text)
  from rels r where r.relkind in ('r', 'p', 'v', 'm')
)
select jsonb_object_agg(kind, fingerprints order by kind)
from (
  select kind, jsonb_object_agg(object_name, fingerprint order by object_name) as fingerprints
  from objects group by kind
) as grouped;
