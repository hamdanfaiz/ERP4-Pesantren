, details as (
  select 'function_definition'::text as kind, format('%I.%I(%s)',f.nspname,f.proname,oidvectortypes(f.proargtypes)) as name,
    md5(replace(pg_get_functiondef(f.oid),chr(13)||chr(10),chr(10))) as fingerprint from funcs f
  union all
  select 'function_access',format('%I.%I(%s)',f.nspname,f.proname,oidvectortypes(f.proargtypes)),
    md5(jsonb_build_array(pg_get_userbyid(f.proowner),has_function_privilege('anon',f.oid,'EXECUTE'),
      has_function_privilege('authenticated',f.oid,'EXECUTE'),has_function_privilege('service_role',f.oid,'EXECUTE'))::text) from funcs f
  union all
  select 'table_column_positions',format('%I.%I',r.nspname,r.relname),
    md5(string_agg(format('%I:%s',a.attname,a.attnum),E'\n' order by a.attname collate "C"))
  from rels r join pg_attribute a on a.attrelid=r.oid
  where r.relkind in ('r','p','v','m') and a.attnum>0 and not a.attisdropped group by r.nspname,r.relname
  union all
  select 'candidate_column_position',format('%I.%I.%I',r.nspname,r.relname,a.attname),md5(a.attnum::text)
  from rels r join pg_attribute a on a.attrelid=r.oid
  where r.nspname='public' and r.relname='candidates' and a.attnum>0 and not a.attisdropped
)
select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'name',name,'fingerprint',fingerprint) order by kind collate "C",name collate "C"),'[]'::jsonb) from details
