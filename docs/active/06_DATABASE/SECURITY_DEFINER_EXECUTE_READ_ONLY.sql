-- Metadata saja. Tidak menjalankan fungsi aplikasi atau membaca baris aplikasi.
begin read only;
set local statement_timeout = '15s';

select format('%I.%I(%s)', n.nspname, p.proname, oidvectortypes(p.proargtypes)) as function_signature,
  has_schema_privilege('authenticated', n.oid, 'USAGE')
    and has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  has_schema_privilege('anon', n.oid, 'USAGE')
    and has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  coalesce((select setting from unnest(p.proconfig) setting
    where setting like 'search_path=%' limit 1), 'unset') as search_path
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private') and p.prokind in ('f', 'p') and p.prosecdef
  and not exists (select 1 from pg_depend d
    where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  and ((has_schema_privilege('authenticated', n.oid, 'USAGE')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE'))
    or (has_schema_privilege('anon', n.oid, 'USAGE')
      and has_function_privilege('anon', p.oid, 'EXECUTE')))
order by function_signature;

rollback;
