-- Optional reviewed allocation of an existing employer-cost total to payroll lines.
-- Historical runs remain NULL when no allocation was supplied.
BEGIN;
ALTER TABLE public.payroll_lines ADD COLUMN employer_allocation numeric(14,0)
  CHECK (employer_allocation IS NULL OR employer_allocation>=0);

ALTER FUNCTION public.payroll_mutate(uuid,uuid,text,uuid,jsonb) RENAME TO payroll_mutate_before_allocations;
REVOKE ALL ON FUNCTION public.payroll_mutate_before_allocations(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.payroll_mutate(t uuid,a uuid,r text,req uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; run uuid; item jsonb; total numeric:=0; affected integer;
BEGIN
  -- The original function authenticates the actor, locks the tenant and checks idempotency.
  -- Any validation error below rolls its changes back in the same transaction.
  result:=public.payroll_mutate_before_allocations(t,a,r,req,p);
  IF result->>'alreadyApplied'='true' OR NOT (p ? 'employerAllocations') THEN RETURN result; END IF;
  IF p->>'action'<>'submit' OR jsonb_typeof(p->'employerAllocations') IS DISTINCT FROM 'array' OR
    jsonb_array_length(p->'employerAllocations')<>jsonb_array_length(p->'items') THEN
    RAISE EXCEPTION 'Alokasi iuran tidak valid' USING ERRCODE='22023'; END IF;
  run:=(result->>'id')::uuid;
  FOR item IN SELECT value FROM jsonb_array_elements(p->'employerAllocations') LOOP
    IF coalesce(item->>'amount','') !~ '^[0-9]{1,14}$' OR coalesce(item->>'employeeId','')='' THEN
      RAISE EXCEPTION 'Nominal alokasi tidak valid' USING ERRCODE='22023'; END IF;
    UPDATE public.payroll_lines SET employer_allocation=(item->>'amount')::numeric
      WHERE tenant_id=t AND run_id=run AND employee_id::text=item->>'employeeId' AND employer_allocation IS NULL;
    GET DIAGNOSTICS affected=ROW_COUNT;
    IF affected<>1 THEN RAISE EXCEPTION 'Pegawai alokasi tidak sesuai penggajian' USING ERRCODE='23514'; END IF;
    total:=total+(item->>'amount')::numeric;
  END LOOP;
  IF total IS DISTINCT FROM (p->>'employerAmount')::numeric THEN
    RAISE EXCEPTION 'Jumlah alokasi tidak sama dengan total iuran' USING ERRCODE='23514'; END IF;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.payroll_run_detail(t uuid,a uuid,r text,e uuid,run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF NOT EXISTS(SELECT 1 FROM public.payroll_runs WHERE tenant_id=t AND entity_id=e AND id=run) THEN
    RAISE EXCEPTION 'Penggajian tidak ditemukan' USING ERRCODE='P0002'; END IF;
  RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(jsonb_build_object('employeeId',h.id,'name',h.full_name,
    'number',h.employee_number,'basic',l.basic::text,'allowance',l.allowance::text,'bonus',l.bonus::text,
    'tax',l.tax::text,'deduction',l.deduction::text,'net',(l.basic+l.allowance+l.bonus-l.tax-l.deduction)::text,
    'employerAllocation',l.employer_allocation::text) ORDER BY h.full_name,h.id)
    FROM public.payroll_lines l JOIN public.hris_employees h ON (h.tenant_id,h.id)=(l.tenant_id,l.employee_id)
    WHERE l.tenant_id=t AND l.run_id=run),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.payroll_mutate(uuid,uuid,text,uuid,jsonb),public.payroll_run_detail(uuid,uuid,text,uuid,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.payroll_mutate(uuid,uuid,text,uuid,jsonb),public.payroll_run_detail(uuid,uuid,text,uuid,uuid)
  TO service_role;
COMMIT;
