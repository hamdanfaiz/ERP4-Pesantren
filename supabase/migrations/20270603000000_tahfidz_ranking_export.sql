-- Full ranked export, bounded to 5,000 participants. Existing dashboard limits are unchanged.
BEGIN;
CREATE OR REPLACE FUNCTION public.export_tahfidz_leaderboard(
  p_tenant_id UUID, p_actor_user_id UUID, p_expected_role TEXT,
  p_business_date DATE, p_limit INTEGER DEFAULT 5000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_time_zone TEXT;
  v_business_cutoff TIMESTAMPTZ;
  v_scope_check JSONB;
  v_students JSONB := '[]'::JSONB;
  v_has_more BOOLEAN := FALSE;
  v_participants BIGINT := 0;
BEGIN
  IF p_tenant_id IS NULL OR p_actor_user_id IS NULL OR p_business_date IS NULL
    OR p_limit IS NULL OR p_limit < 1 OR p_limit > 5000 THEN
    RAISE EXCEPTION 'Parameter leaderboard Tahfidz tidak valid' USING ERRCODE = '22023';
  END IF;
  IF p_expected_role IS NULL OR p_expected_role NOT IN ('admin', 'super_admin', 'ustadz') THEN
    RAISE EXCEPTION 'Role tidak dapat membaca leaderboard Tahfidz' USING ERRCODE = '42501';
  END IF;

  SELECT t.time_zone INTO v_time_zone FROM public.tenants AS t
  WHERE t.id = p_tenant_id AND t.status = 'active';
  IF NOT FOUND OR v_time_zone IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names AS z WHERE z.name = v_time_zone) THEN
    RAISE EXCEPTION 'Tenant Tahfidz tidak aktif atau zona waktunya tidak valid' USING ERRCODE = '42501';
  END IF;

  v_scope_check := public.list_tahfidz_roster_page(
    p_tenant_id, p_actor_user_id, p_expected_role, p_business_date, NULL, NULL, 1, FALSE
  );
  PERFORM pg_catalog.set_config('app.tahfidz_progress_tenant_id', p_tenant_id::TEXT, TRUE);
  v_business_cutoff := ((p_business_date + 1)::TIMESTAMP AT TIME ZONE v_time_zone);

  WITH eligible_students AS (
    SELECT student.id, COALESCE(student.name, '') AS student_name,
      COALESCE(student.grade, '') AS student_grade, membership.halaqah_id, membership.halaqah_name
    FROM public.students AS student
    LEFT JOIN LATERAL (
      SELECT halaqah.name AS halaqah_name, halaqah.id AS halaqah_id
      FROM public.tahfidz_memberships AS membership
      JOIN public.tahfidz_halaqahs AS halaqah
        ON halaqah.tenant_id = membership.tenant_id AND halaqah.id = membership.halaqah_id
      WHERE membership.tenant_id = p_tenant_id
        AND membership.student_id = student.id
        AND membership.status = 'active'
        AND membership.starts_on <= p_business_date
        AND (membership.ends_on IS NULL OR membership.ends_on >= p_business_date)
        AND halaqah.status = 'active'
        AND (p_expected_role <> 'ustadz' OR halaqah.ustadz_user_id = p_actor_user_id)
      ORDER BY membership.starts_on DESC, membership.id
      LIMIT 1
    ) AS membership ON TRUE
    WHERE student.tenant_id = p_tenant_id
      AND lower(btrim(student.status)) <> 'archived'
      AND (p_expected_role <> 'ustadz' OR membership.halaqah_id IS NOT NULL)
  ), record_scores AS (
    SELECT student.id, count(record.id)::INTEGER AS ziyadah_records,
      count(DISTINCT (record.performed_at AT TIME ZONE v_time_zone)::DATE)::INTEGER AS ziyadah_active_days
    FROM eligible_students AS student
    JOIN public.tahfidz_records AS record
      ON record.tenant_id = p_tenant_id AND record.student_id = student.id
      AND record.activity_type = 'Ziyadah' AND record.performed_at < v_business_cutoff
      AND (p_expected_role <> 'ustadz' OR record.halaqah_id = student.halaqah_id)
    GROUP BY student.id
  ), ayah_scores AS (
    SELECT student.id,
      count(DISTINCT (progress.surah_number, progress.ayah_number))::INTEGER AS unique_memorized_ayahs
    FROM eligible_students AS student
    JOIN public.tahfidz_student_ayah_progress AS progress
      ON progress.tenant_id = p_tenant_id AND progress.student_id = student.id
      AND progress.first_performed_at < v_business_cutoff
      AND (p_expected_role <> 'ustadz' OR progress.halaqah_id = student.halaqah_id)
    GROUP BY student.id
  ), lifetime_scores AS (
    SELECT student.id, student.student_name, student.student_grade,
      COALESCE(student.halaqah_name, '') AS halaqah_name, record.ziyadah_records,
      COALESCE(ayah.unique_memorized_ayahs, 0)::INTEGER AS unique_memorized_ayahs,
      record.ziyadah_active_days
    FROM eligible_students AS student
    JOIN record_scores AS record ON record.id = student.id
    LEFT JOIN ayah_scores AS ayah ON ayah.id = student.id
  ), ranked AS (
    SELECT lifetime_scores.*,
      row_number() OVER (ORDER BY unique_memorized_ayahs DESC, ziyadah_records DESC,
        ziyadah_active_days DESC, student_name, id)::INTEGER AS position,
      count(*) OVER () AS participant_count
    FROM lifetime_scores
  ), limited AS (
    SELECT * FROM ranked ORDER BY position LIMIT p_limit + 1
  )
  SELECT
    COALESCE(jsonb_agg(jsonb_build_object(
      'rank', limited.position, 'id', limited.id, 'name', limited.student_name,
      'grade', limited.student_grade, 'halaqah', limited.halaqah_name,
      'uniqueMemorizedAyahs', limited.unique_memorized_ayahs,
      'ziyadahRecords', limited.ziyadah_records, 'ziyadahActiveDays', limited.ziyadah_active_days
    ) ORDER BY limited.position) FILTER (WHERE limited.position <= p_limit), '[]'::JSONB),
    COALESCE(bool_or(limited.position > p_limit), FALSE),
    COALESCE(max(limited.participant_count), 0)
  INTO v_students, v_has_more, v_participants
  FROM limited;

  RETURN jsonb_build_object(
    'businessDate', p_business_date, 'students', v_students,
    'hasMore', v_has_more, 'participants', v_participants
  );
END;
$$;
REVOKE ALL ON FUNCTION public.export_tahfidz_leaderboard(uuid,uuid,text,date,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.export_tahfidz_leaderboard(uuid,uuid,text,date,integer) TO service_role;
COMMIT;
