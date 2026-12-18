-- Keep grade changes available for legacy applications without an assigned track.
BEGIN;
CREATE OR REPLACE FUNCTION public.ppdb_guard_selection_decision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.selection_track_id IS DISTINCT FROM OLD.selection_track_id OR
    NEW.grade_level_reference_id IS DISTINCT FROM OLD.grade_level_reference_id THEN
    IF ((OLD.selection_track_id IS NOT NULL OR NEW.selection_track_id IS NOT NULL) AND OLD.stage IN ('Accepted','Rejected'))
      OR EXISTS(SELECT 1 FROM public.ppdb_selection_decisions
        WHERE tenant_id=OLD.tenant_id AND candidate_id=OLD.id AND state IN ('pending','approved')) THEN
      RAISE EXCEPTION 'Jalur calon dengan keputusan aktif tidak dapat diubah' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage AND NEW.selection_track_id IS NOT NULL AND NEW.stage='Accepted' AND NOT EXISTS(
    SELECT 1 FROM public.ppdb_selection_decisions WHERE tenant_id=NEW.tenant_id AND candidate_id=NEW.id
      AND track_id=NEW.selection_track_id AND state='approved' AND outcome='accepted'
  ) THEN RAISE EXCEPTION 'Penerimaan memerlukan persetujuan seleksi' USING ERRCODE='23514'; END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage AND EXISTS(SELECT 1 FROM public.ppdb_selection_decisions
    WHERE tenant_id=NEW.tenant_id AND candidate_id=NEW.id AND state='approved'
      AND ((outcome='accepted' AND NEW.stage<>'Accepted') OR (outcome='rejected' AND NEW.stage<>'Rejected')
        OR (outcome='reserve' AND NEW.stage<>'Interview'))) THEN
    RAISE EXCEPTION 'Tahap terkait keputusan seleksi tidak dapat diubah langsung' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ppdb_guard_selection_decision() FROM PUBLIC,anon,authenticated;
COMMIT;
