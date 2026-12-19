-- Serialize assessment inserts for the same student and assessment identity.
-- Online entries retain their existing behavior. Offline first entries stop for
-- review when another device has already recorded the same assessment.
BEGIN;
CREATE INDEX academic_assessment_offline_lookup_idx ON public.academic_records(tenant_id,student_id)
  WHERE kind='assessment' AND deleted_at IS NULL;
CREATE FUNCTION public.guard_offline_academic_assessment() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE subject_key text; type_key text; category_key text; subject_name text; type_name text;
BEGIN
  IF NEW.kind<>'assessment' OR NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
  subject_key:=coalesce(nullif(NEW.record_data->>'subjectReferenceId',''),lower(btrim(NEW.record_data->>'subject')));
  type_key:=coalesce(nullif(NEW.record_data->>'assessmentTypeReferenceId',''),lower(btrim(NEW.record_data->>'assessmentType')));
  category_key:=NEW.record_data->>'category';
  subject_name:=lower(btrim(NEW.record_data->>'subject'));
  type_name:=lower(btrim(NEW.record_data->>'assessmentType'));
  IF NEW.student_id IS NULL OR subject_key IS NULL OR type_key IS NULL OR category_key IS NULL THEN
    IF NEW.record_data->>'_offlineFirst'='true' THEN
      RAISE EXCEPTION 'Identitas penilaian belum lengkap' USING ERRCODE='22023';
    END IF;
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array('academic-assessment',NEW.tenant_id,NEW.student_id)::text,0));
  IF NEW.record_data->>'_offlineFirst'='true' AND EXISTS (
    SELECT 1 FROM public.academic_records e WHERE e.tenant_id=NEW.tenant_id
      AND e.student_id=NEW.student_id AND e.kind='assessment' AND e.deleted_at IS NULL
      AND (nullif(e.record_data->>'subjectReferenceId','')=subject_key OR
        (nullif(e.record_data->>'subjectReferenceId','') IS NULL AND lower(btrim(e.record_data->>'subject'))=subject_name))
      AND (nullif(e.record_data->>'assessmentTypeReferenceId','')=type_key OR
        (nullif(e.record_data->>'assessmentTypeReferenceId','') IS NULL AND lower(btrim(e.record_data->>'assessmentType'))=type_name))
      AND e.record_data->>'category'=category_key
  ) THEN
    RAISE EXCEPTION 'Penilaian sejenis sudah tercatat. Tinjau riwayat sebelum mencoba lagi.' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_offline_academic_assessment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER academic_offline_assessment_guard BEFORE INSERT ON public.academic_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_offline_academic_assessment();
COMMIT;
