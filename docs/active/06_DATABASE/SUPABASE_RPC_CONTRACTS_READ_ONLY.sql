-- Read-only PostgREST RPC contract metadata for the server-side source audit.
-- Export the single `contracts` JSON value to a local JSON file when using
-- scripts/audit-supabase-rpc-contracts.mjs. No application rows are queried.
with routines as (
  select p.*, n.nspname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
    and not exists (
      select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
        and d.objid = p.oid and d.deptype = 'e'
    )
)
select coalesce(jsonb_agg(jsonb_build_object(
  'name', p.proname,
  'signature', pg_get_function_identity_arguments(p.oid),
  'serviceExecute', has_function_privilege('service_role', p.oid, 'EXECUTE'),
  'arguments', args.input_args
) order by p.proname, pg_get_function_identity_arguments(p.oid)), '[]'::jsonb) as contracts
from routines p
cross join lateral (
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', a.argname, 'required', a.input_position <= p.pronargs - p.pronargdefaults
  ) order by a.input_position), '[]'::jsonb) as input_args
  from (
    select p.proargnames[u.ordinality::int] as argname,
      row_number() over (order by u.ordinality) as input_position
    from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[]))
      with ordinality as u(type_oid, ordinality)
    where p.proargmodes is null or p.proargmodes[u.ordinality::int] in ('i', 'b', 'v')
  ) a
) args;
