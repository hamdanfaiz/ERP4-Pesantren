-- Assert the real migration's backfill, trigger and ranking on synthetic rows.
DO $test$
DECLARE
  result jsonb;
  restricted jsonb;
BEGIN
  IF (SELECT count(*) FROM public.tahfidz_student_ayah_progress) <> 24
    OR (SELECT count(*) FROM public.tahfidz_student_ayah_progress
      WHERE tenant_id='00000000-0000-0000-0000-000000000001'
        AND student_id='00000000-0000-0000-0000-000000000101'
        AND halaqah_id='00000000-0000-0000-0000-000000000201') <> 7 THEN
    RAISE EXCEPTION 'Tahfidz backfill or deduplication failed';
  END IF;
  result := public.list_tahfidz_leaderboard(
    '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000901','admin','2026-01-02',1);
  IF (result->>'participants')::int IS DISTINCT FROM 2 OR (result->>'hasMore')::boolean IS DISTINCT FROM true
    OR result->'students'->0->>'id' IS DISTINCT FROM '00000000-0000-0000-0000-000000000101'
    OR (result->'students'->0->>'uniqueMemorizedAyahs')::int IS DISTINCT FROM 7 THEN
    RAISE EXCEPTION 'Tahfidz ranking or pagination failed: %', result;
  END IF;
  restricted := public.list_tahfidz_leaderboard(
    '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000902','ustadz','2026-01-02',20);
  IF (restricted->>'participants')::int IS DISTINCT FROM 1
    OR (restricted->'students'->0->>'uniqueMemorizedAyahs')::int IS DISTINCT FROM 7
    OR (restricted->'students'->0->>'ziyadahRecords')::int IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Tahfidz halaqah restriction failed: %', restricted;
  END IF;
  BEGIN
    PERFORM public.list_tahfidz_leaderboard(
      '00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000902','ustadz','2026-01-02',5);
    RAISE EXCEPTION 'Cross-tenant actor accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.list_tahfidz_leaderboard(
      '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000901','wali_santri','2026-01-02',5);
    RAISE EXCEPTION 'Unsupported role accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  INSERT INTO public.tahfidz_records
    (id,surah_name,ayah_start,ayah_end,tenant_id,student_id,halaqah_id,activity_type,performed_at)
    VALUES (16,'Al-Fatihah',1,2,'00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000201',
      'Ziyadah','2025-12-31 12:00:00+07');
  IF (SELECT count(*) FROM public.tahfidz_student_ayah_progress) <> 24
    OR (SELECT first_performed_at FROM public.tahfidz_student_ayah_progress
      WHERE tenant_id='00000000-0000-0000-0000-000000000001'
        AND student_id='00000000-0000-0000-0000-000000000101'
        AND halaqah_id='00000000-0000-0000-0000-000000000201' AND ayah_number=1)
      IS DISTINCT FROM '2025-12-31 12:00:00+07'::timestamptz THEN
    RAISE EXCEPTION 'Tahfidz incremental projection or earliest date failed';
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
      WHERE oid='public.tahfidz_student_ayah_progress'::regclass)
    OR has_table_privilege('anon','public.tahfidz_student_ayah_progress','SELECT')
    OR has_table_privilege('authenticated','public.tahfidz_student_ayah_progress','SELECT') THEN
    RAISE EXCEPTION 'Tahfidz projection access boundary failed';
  END IF;
END;
$test$;