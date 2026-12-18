-- Read-only annual summary of approved payroll. Existing runs and journals remain unchanged.
BEGIN;
CREATE FUNCTION public.payroll_annual_register(t uuid,a uuid,r text,e uuid,u uuid,y integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result jsonb; starts date; ends date; n bigint;
BEGIN
  PERFORM public.accounting_check_actor(t,a,r);
  IF y IS NULL OR y NOT BETWEEN 2000 AND 9998 OR u IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.accounting_entity_units WHERE tenant_id=t AND entity_id=e AND unit_id=u
  ) THEN RAISE EXCEPTION 'Tahun, badan hukum atau unit tidak valid' USING ERRCODE='22023'; END IF;
  starts:=make_date(y,1,1); ends:=make_date(y+1,1,1);
  SELECT count(DISTINCT l.employee_id) INTO n FROM public.payroll_runs z
    JOIN public.payroll_lines l ON (l.tenant_id,l.run_id)=(z.tenant_id,z.id)
    WHERE z.tenant_id=t AND z.entity_id=e AND z.unit_id=u AND z.status='approved'
      AND z.month>=starts AND z.month<ends;
  IF n>5000 THEN RAISE EXCEPTION 'Jumlah pegawai melebihi batas laporan' USING ERRCODE='55000'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY v.name,v."employeeId"),'[]'::jsonb) INTO result FROM (
    SELECT h.id AS "employeeId",h.employee_number AS number,h.full_name AS name,
      count(DISTINCT z.month) AS months, sum(l.basic)::text AS basic,
      sum(l.allowance)::text AS allowance,sum(l.bonus)::text AS bonus,sum(l.tax)::text AS tax,
      sum(l.deduction)::text AS deduction,sum(l.basic+l.allowance+l.bonus-l.tax-l.deduction)::text AS net
    FROM public.payroll_runs z JOIN public.payroll_lines l ON (l.tenant_id,l.run_id)=(z.tenant_id,z.id)
    JOIN public.hris_employees h ON (h.tenant_id,h.id)=(l.tenant_id,l.employee_id)
    WHERE z.tenant_id=t AND z.entity_id=e AND z.unit_id=u AND z.status='approved'
      AND z.month>=starts AND z.month<ends
    GROUP BY h.id,h.employee_number,h.full_name
  ) v;
  RETURN jsonb_build_object('year',y,'unitId',u,'items',result);
END $$;
REVOKE ALL ON FUNCTION public.payroll_annual_register(uuid,uuid,text,uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.payroll_annual_register(uuid,uuid,text,uuid,uuid,integer) TO service_role;
COMMIT;
