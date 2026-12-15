-- Assertions use only synthetic fixtures in a disposable database.
DO $test$
BEGIN
  IF (SELECT count(*) FROM public.student_room_assignment_history WHERE event_type='baseline_snapshot') <> 3
    OR (SELECT count(*) FROM public.student_room_assignment_history WHERE event_type='assigned') <> 1
    OR NOT EXISTS (SELECT 1 FROM public.student_room_assignment_history
      WHERE student_id='00000000-0000-0000-0000-000000000102' AND room_name='Kamar B' AND building_name='Gedung B'
        AND event_type='baseline_snapshot' AND change_source='migration_baseline')
    OR NOT EXISTS (SELECT 1 FROM public.student_room_assignment_history
      WHERE student_id='00000000-0000-0000-0000-000000000103' AND room_id IS NULL AND building_name='Gedung A')
    OR EXISTS (SELECT 1 FROM public.student_room_assignment_history
      WHERE student_id='00000000-0000-0000-0000-000000000104') THEN
    RAISE EXCEPTION 'Room baseline or tenant isolation failed';
  END IF;
  IF public.backfill_student_room_assignment_history_baseline() <> 0 THEN
    RAISE EXCEPTION 'Room baseline is not idempotent';
  END IF;
  IF (SELECT count(*) FROM public.quran_surahs) <> 114
    OR (SELECT sum(ayah_count) FROM public.quran_surahs) <> 6236
    OR (SELECT surah_number FROM public.tahfidz_records WHERE id=1) IS DISTINCT FROM 2
    OR (SELECT surah_number FROM public.tahfidz_records WHERE id=2) IS NOT NULL
    OR (SELECT surah_number FROM public.tahfidz_records WHERE id=3) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Quran catalog or legacy mapping failed';
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='public.quran_surahs'::regclass)
    OR has_table_privilege('anon','public.quran_surahs','SELECT')
    OR has_table_privilege('authenticated','public.quran_surahs','SELECT')
    OR NOT has_table_privilege('service_role','public.quran_surahs','SELECT') THEN
    RAISE EXCEPTION 'Quran catalog access boundary failed';
  END IF;
  INSERT INTO public.tahfidz_records(id,surah_name,ayah_start,ayah_end) VALUES (4,'  AL-FATIHAH ',1,7);
  IF NOT EXISTS (SELECT 1 FROM public.tahfidz_records WHERE id=4 AND surah_number=1 AND surah_name='Al-Fatihah') THEN
    RAISE EXCEPTION 'New Quran reference was not normalized';
  END IF;
  BEGIN
    INSERT INTO public.tahfidz_records(id,surah_name,ayah_start,ayah_end) VALUES (5,'Al-Fatihah',1,8);
    RAISE EXCEPTION 'Out-of-range ayah accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.tahfidz_records(id,surah_name,surah_number,ayah_start,ayah_end) VALUES (6,'Al-Fatihah',2,1,2);
    RAISE EXCEPTION 'Mismatched Surah number accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.tahfidz_records SET surah_name='Unknown' WHERE id=4;
    RAISE EXCEPTION 'Unknown Surah accepted on update';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$test$;
