-- Monthly analytics for active halaqah. No student identifiers leave this function.
BEGIN;
CREATE OR REPLACE FUNCTION public.analyze_tahfidz_halaqah_months(
  p_tenant_id uuid, p_actor_user_id uuid, p_expected_role text, p_business_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_zone text;
  v_end date;
  v_start date;
  v_result jsonb;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_business_date IS NULL
    OR p_expected_role IS NULL OR p_expected_role NOT IN ('admin','super_admin','ustadz') THEN
    RAISE EXCEPTION 'Akses analisis Tahfidz ditolak' USING ERRCODE = '42501';
  END IF;
  SELECT time_zone INTO v_zone FROM public.tenants WHERE id = p_tenant_id AND status = 'active';
  IF NOT FOUND OR v_zone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = v_zone) THEN
    RAISE EXCEPTION 'Pesantren tidak aktif atau zona waktu tidak valid' USING ERRCODE = '42501';
  END IF;
  -- Reuse the roster authorization check, including active profile and role.
  PERFORM public.list_tahfidz_roster_page(p_tenant_id,p_actor_user_id,p_expected_role,p_business_date,NULL,NULL,1,FALSE);
  PERFORM pg_catalog.set_config('app.tahfidz_progress_tenant_id', p_tenant_id::text, true);
  v_end := date_trunc('month', p_business_date::timestamp)::date;
  v_start := (v_end - interval '6 months')::date;
  WITH groups AS (
    SELECT id, name FROM public.tahfidz_halaqahs
    WHERE tenant_id = p_tenant_id AND status = 'active'
      AND (p_expected_role <> 'ustadz' OR ustadz_user_id = p_actor_user_id)
    ORDER BY name, id LIMIT 501
  ), counts AS (
    SELECT p.halaqah_id, date_trunc('month', p.first_performed_at AT TIME ZONE v_zone)::date AS month,
      count(*) AS ayahs, count(DISTINCT p.student_id) AS students
    FROM public.tahfidz_student_ayah_progress p JOIN groups g ON g.id = p.halaqah_id
    WHERE p.tenant_id = p_tenant_id
      AND p.first_performed_at >= (v_start::timestamp AT TIME ZONE v_zone)
      AND p.first_performed_at < (v_end::timestamp AT TIME ZONE v_zone)
    GROUP BY p.halaqah_id, date_trunc('month', p.first_performed_at AT TIME ZONE v_zone)::date
  ), months AS (
    SELECT (v_start + make_interval(months => n))::date AS month FROM generate_series(0,5) n
  ), per_group AS (
    SELECT g.id, g.name, jsonb_agg(jsonb_build_object(
      'month', to_char(m.month, 'YYYY-MM'), 'ayahs', coalesce(c.ayahs,0), 'students', coalesce(c.students,0)
    ) ORDER BY m.month) AS months
    FROM groups g CROSS JOIN months m LEFT JOIN counts c ON c.halaqah_id = g.id AND c.month = m.month
    GROUP BY g.id, g.name
  )
  SELECT jsonb_build_object('startMonth',to_char(v_start,'YYYY-MM'), 'endMonth',to_char(v_end,'YYYY-MM'),
    'tooManyGroups',(SELECT count(*) > 500 FROM groups),
    'groups',coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'months',months) ORDER BY name,id)
      FILTER (WHERE (SELECT count(*) FROM groups) <= 500), '[]'::jsonb))
  INTO v_result FROM per_group;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.analyze_tahfidz_halaqah_months(uuid,uuid,text,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.analyze_tahfidz_halaqah_months(uuid,uuid,text,date) TO service_role;
COMMIT;
