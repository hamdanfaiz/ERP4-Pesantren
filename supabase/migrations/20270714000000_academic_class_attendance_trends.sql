-- Counts use recorded marks only. Missing days are not absences.
BEGIN;
CREATE FUNCTION public.academic_class_attendance_trend(t uuid,a uuid,r text,c text,starts date,ends date)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d date; result jsonb; unit_id uuid;
BEGIN
  IF starts IS NULL OR ends IS NULL OR ends<starts OR ends-starts>30 THEN
    RAISE EXCEPTION 'Rentang maksimal 31 hari' USING ERRCODE='22023'; END IF;
  -- Recheck every date against the current assignment and permissions.
  FOR d IN SELECT generate_series(starts,ends,interval '1 day')::date LOOP
    PERFORM public.check_academic_class_attendance_scope(t,a,r,c,d);
  END LOOP;
  SELECT organization_unit_id INTO unit_id FROM public.profiles WHERE tenant_id=t AND user_id=a;
  WITH days AS (SELECT generate_series(starts,ends,interval '1 day')::date AS report_day),
  counts AS (
    SELECT s.attendance_date AS report_day,s.locked,
      count(m.student_id) FILTER (WHERE m.status='Hadir') hadir,
      count(m.student_id) FILTER (WHERE m.status='Terlambat') terlambat,
      count(m.student_id) FILTER (WHERE m.status='Sakit') sakit,
      count(m.student_id) FILTER (WHERE m.status='Izin') izin,
      count(m.student_id) FILTER (WHERE m.status='Alfa') alfa
    FROM public.academic_class_attendance s
    LEFT JOIN public.academic_class_attendance_marks m ON (m.tenant_id,m.session_id)=(t,s.id)
      AND (r<>'ustadz' OR EXISTS (SELECT 1 FROM public.students st
        WHERE st.tenant_id=t AND st.id=m.student_id AND st.organization_unit_id IS NOT DISTINCT FROM unit_id))
    WHERE s.tenant_id=t AND s.class_id=c AND s.attendance_date BETWEEN starts AND ends
    GROUP BY s.attendance_date,s.locked
  )
  SELECT jsonb_agg(jsonb_build_object('date',days.report_day,'recorded',counts.report_day IS NOT NULL,
    'locked',coalesce(counts.locked,false),'hadir',coalesce(hadir,0),'terlambat',coalesce(terlambat,0),
    'sakit',coalesce(sakit,0),'izin',coalesce(izin,0),'alfa',coalesce(alfa,0)) ORDER BY days.report_day)
  INTO result FROM days LEFT JOIN counts USING(report_day);
  RETURN jsonb_build_object('rows',result);
END $$;
REVOKE ALL ON FUNCTION public.academic_class_attendance_trend(uuid,uuid,text,text,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.academic_class_attendance_trend(uuid,uuid,text,text,date,date) TO service_role;
COMMIT;
